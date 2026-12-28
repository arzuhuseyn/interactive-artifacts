"""Supervise the ad hoc signed macOS Chromium lab from outside its process group."""
import argparse
import hashlib
import json
import os
import platform
import queue
import signal
import socket
import subprocess as sp
import threading
import time
from build import APP, BUILD, enforce

BINARY = APP / 'Contents/MacOS/Electron'
LIMIT_KIB = 768 * 1024
INTERVAL = 0.075

def cpu_seconds(value):
    parts = value.split(':')
    return sum(float(part) * 60**i for i, part in enumerate(reversed(parts)))

def inventory(group, seen):
    table = {}
    listing = sp.check_output(['/bin/ps','-axo','pid=,ppid=,pgid=,rss=,time=,state='],text=True)
    for line in listing.splitlines():
        pid, parent, pgid, rss, cpu, state = line.split()
        if 'Z' not in state:
            table[int(pid)] = (int(parent), int(pgid), int(rss), cpu)
    family = {pid for pid,row in table.items() if row[1] == group or pid in seen}
    while True:
        more = {pid for pid,row in table.items() if row[0] in family} - family
        if not more:
            break
        family.update(more)
    seen.update(family)
    return {pid:table[pid] for pid in family}

def stop(process, seen):
    start = time.monotonic()
    for sig, duration in [(signal.SIGTERM,0.5),(signal.SIGKILL,1.3)]:
        try:
            os.killpg(process.pid,sig)
        except ProcessLookupError:
            pass
        until = time.monotonic() + duration
        while time.monotonic() < until:
            process.poll()
            if not inventory(process.pid,seen):
                process.wait(timeout=1)
                return round((time.monotonic()-start)*1000)
            time.sleep(.025)
    raise RuntimeError('Chromium processes survived group shutdown')

def supervise(mode, port=None):
    command = [BINARY]
    if mode != 'preview':
        command += ['--self-test', '--lab-probe='+str(port)]
    if mode in ('busy','memory'):
        command += ['--lab-'+mode]
    process = sp.Popen(command, start_new_session=True, cwd=BUILD, text=True, stdout=sp.PIPE, stdin=sp.PIPE,
                       env={'PATH':'/usr/bin:/bin','LANG':'en_US.UTF-8'})
    messages = queue.Queue()
    def read():
        for line in process.stdout:
            messages.put(line.rstrip())
    reader = threading.Thread(target=read,daemon=True)
    reader.start()
    start = time.monotonic()
    seen, lines = set(), []
    report = dict(mode=mode, peak_kib=0, limit_kib=LIMIT_KIB)
    worker = baseline = None
    reason = None
    requested_stop = False
    try:
        while True:
            tree = inventory(process.pid,seen)
            if any(row[1]!=process.pid for row in tree.values()):
                raise RuntimeError('Child escaped supervised process group')
            rss = sum(row[2] for row in tree.values())
            report['peak_kib'] = max(report['peak_kib'],rss)
            exited = process.poll() is not None
            if exited:
                reader.join(timeout=1)
            while not messages.empty():
                line = messages.get_nowait()
                print(line,flush=True)
                lines.append(line)
                if line=='STOP' and mode=='preview':
                    requested_stop = True
                if line.startswith('PASS package isolation'):
                    report['isolation'] = True
                if line.startswith('PASS gallery'):
                    report['gallery'] = True
                if line.startswith('PASS Chromium'):
                    report['browser'] = line.split(' pin,')[0].removeprefix('PASS ')
                if line.startswith('BUSY ') and mode=='busy':
                    worker = int(line.split()[1])
                if line.startswith('MEMORY ') and mode=='memory':
                    report['baseline_kib'] = rss
                    report['limit_kib'] = min(LIMIT_KIB, rss + 32*1024)
                    process.stdin.write('allocate\n')
                    process.stdin.flush()
            if requested_stop:
                reason = 'stop'
                break
            if rss > report['limit_kib']:
                reason = 'memory'
                break
            if worker in tree:
                cpu = cpu_seconds(tree[worker][3])
                if baseline is None:
                    baseline = cpu
                if cpu-baseline >= .10:
                    report['renderer_cpu_ms'] = round((cpu-baseline)*1000)
                    reason = 'busy'
                    break
            if exited:
                reason = 'exit'
                break
            elapsed = time.monotonic()-start
            if (mode!='preview' and elapsed>40) or (mode=='preview' and elapsed>20 and
                    not any(s.startswith('Wave Studio ready') for s in lines)):
                raise TimeoutError('Chromium startup or test deadline exceeded')
            time.sleep(INTERVAL)
    finally:
        report['stop_ms'] = stop(process,seen)
        process.stdin.close()
        reader.join(timeout=1)
        process.stdout.close()
    report.update(processes=len(seen),reason=reason)
    if mode=='preview' and reason=='stop':
        return report
    if mode=='memory' and ('baseline_kib' not in report or
            report['peak_kib']-report['baseline_kib'] < 32*1024):
        raise RuntimeError('No verified memory increase')
    if reason != (mode if mode in ('memory','busy') else 'exit'):
        raise RuntimeError(f'Unexpected shutdown: {report}')
    if reason=='exit' and process.returncode:
        raise RuntimeError(f'Chromium exit {process.returncode}')
    if mode!='preview':
        if ('PASS OS TCP UDP file-read file-write private-storage' not in lines or
            not any(line.startswith('PASS Chromium') for line in lines)
            or (mode=='normal' and not (report.get('isolation') and report.get('gallery')))
            or len(seen)<2 or report['stop_ms']>=2000):
            raise RuntimeError(f'Incomplete qualification: {report}')
    return report

def qualify():
    with socket.socket() as tcp, socket.socket(type=socket.SOCK_DGRAM) as udp:
        tcp.bind(('127.0.0.1',0))
        endpoint = tcp.getsockname()
        tcp.listen()
        udp.bind(endpoint)
        for sock in (tcp,udp):
            sock.settimeout(.35)
        with socket.create_connection(endpoint,timeout=1), tcp.accept()[0]:
            pass
        with socket.socket(type=socket.SOCK_DGRAM) as control:
            control.sendto(b'control',endpoint)
            if udp.recv(32)!=b'control':
                raise RuntimeError('Missing UDP control')
        canary = BUILD / f'ia-lab-canary-{endpoint[1]}'
        with canary.open('x') as out:
            out.write('lab control')
        try:
            with canary.open('r+') as handle:
                if handle.read()!='lab control':
                    raise RuntimeError('File control failed')
            results = [supervise(mode, endpoint[1]) for mode in ('normal','busy','memory','normal')]
            if canary.read_text()!='lab control':
                raise RuntimeError('File control changed')
        finally:
            canary.unlink()
        for attempt in (tcp.accept,lambda:udp.recv(32)):
            try:
                attempt()
            except TimeoutError:
                continue
            raise RuntimeError('Unexpected loopback activity')
    digest = {file.stem:hashlib.sha256(file.read_bytes()).hexdigest() for file in sorted((APP/'Contents/Resources').glob('*.ia'))}
    report = dict(package_sha256=digest,macos=platform.mac_ver()[0],arch=platform.machine(),runs=results,
                  sample_interval_ms=round(INTERVAL*1000),controls=['TCP','UDP','file'],
                  observed_loopback_connections=0,observed_datagrams=0,
                  test_allocation_mib=64, test_headroom_mib=32)
    print(json.dumps(report,indent=2))
    (BUILD/'chromium-report.json').write_text(json.dumps(report,indent=2)+'\n')

if __name__=='__main__':
    options = argparse.ArgumentParser()
    options.add_argument('--qualify',action='store_true')
    args = options.parse_args()
    def terminate(_signal, _frame):
        raise SystemExit(1)
    signal.signal(signal.SIGTERM,terminate)
    signal.signal(signal.SIGHUP,terminate)
    enforce(APP)
    if args.qualify:
        qualify()
    else:
        supervise('preview')
