'use strict';
const {app}=require('electron');

// Per-session enforcement. Keep this in the trusted main process so a busy
// renderer cannot cancel its own deadline. Stop the helper on process-wide
// memory pressure. Each new playback gets a fresh renderer and CPU budget.
const limits=Object.freeze({memoryKiB:768*1024,cpuSeconds:300,wallMs:1800000,stallMs:4000});
// Connected playback also carries separate site-isolated frame renderers,
// media utilities and video decoder buffers. Keep a fixed aggregate ceiling.
const connectedLimits=Object.freeze({...limits,memoryKiB:1280*1024});
function exceeded({memoryKiB,cpuSeconds,elapsed,stall},budget=limits) {
  if(memoryKiB>budget.memoryKiB) return 'memory';
  if(cpuSeconds>budget.cpuSeconds) return 'cpu';
  if(elapsed>budget.wallMs) return 'duration';
  if(stall>budget.stallMs) return 'unresponsive';
}
function supervise(contents,fail,budget=limits,waitingForAccess=()=>false) {
  const started=performance.now(), baseline=new Map();
  let last=started, lastCheck=started, waiting=false, stopped=false, cpu=0;
  function cancel(){ stopped=true;clearInterval(timer); }
  const timer=setInterval(()=>{
    if(contents.isDestroyed()) return cancel();
    const now=performance.now(), metrics=app.getAppMetrics();
    const pid=contents.getOSProcessId();
    for(const p of metrics){
      if(p.pid!==pid) continue;
      const used=p.cpu.cumulativeCPUUsage;
      if(Number.isFinite(used)){
        cpu+=Math.max(0,used-(baseline.get(pid)??0));
        baseline.set(pid,used);
      }else cpu+=p.cpu.percentCPUUsage*(now-lastCheck)/100000;
    }
    lastCheck=now;
    // A parser-blocking resource may be awaiting a native decision. The
    // isolated heartbeat also waits for load. Keep CPU, memory and wall limits.
    if(waitingForAccess())last=now;
    const reason=exceeded({cpuSeconds:cpu,elapsed:now-started,stall:now-last,
      memoryKiB:metrics.reduce((sum,p)=>sum+p.memory.workingSetSize,0)},budget);
    if(reason){ cancel(); fail(reason); return; }
    if(!waiting && now-last>500){
      waiting=true;
      contents.executeJavaScriptInIsolatedWorld(999,[{code:'1'}]).then(()=>{
        if(!stopped) last=performance.now();
      },()=>{}).finally(()=>{ waiting=false; });
    }
  },100);
  contents.once('destroyed',cancel);
  return cancel;
}
module.exports={supervise,limits,connectedLimits,exceeded};
