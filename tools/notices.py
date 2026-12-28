"""Collect dependency license texts from the locked, locally built Cargo tree."""
import json
from pathlib import Path
import subprocess as sp
import sys

def collect(target, packages):
    data=json.loads(sp.check_output(['cargo','metadata','--locked','--offline','--format-version','1',
                                     '--filter-platform',target]))
    items={item['id']:item for item in data['packages']}
    edges={n['id']:n['dependencies'] for n in data['resolve']['nodes']}
    pending=[key for key,item in items.items() if not item['source'] and item['name'] in packages]
    if len(pending)!=len(packages):raise RuntimeError('Missing workspace package')
    seen=set()
    while pending:
        key=pending.pop()
        if key not in seen:
            seen.add(key)
            pending.extend(edges[key])
    result=['Rust dependency notices including build dependencies. See Cargo.lock for versions and checksums.']
    for key in sorted(seen):
        item=items[key]
        if not item['source']:continue
        folder=Path(item['manifest_path']).parent
        files=sorted(p for p in folder.glob('LICENSE*') if p.is_file())
        if not files and item['name'] in ('rquickjs-core','rquickjs-sys'):
            files=[Path('runtime/rquickjs-LICENSE')]
        if not files:raise RuntimeError('Missing license for '+item['name'])
        result.append(f"\n{item['name']} {item['version']} · {item['license']}\n")
        result.extend(p.read_text(encoding='utf-8') for p in files)
    return '\n'.join(result)

if __name__=='__main__':
    target=next(line.split()[1] for line in sp.check_output(['rustc','-vV'],text=True).splitlines() if line.startswith('host:'))
    packages=['iactl'] if '--cli-only' in sys.argv else ['iactl','ia-runtime']
    Path(sys.argv[1]).write_text(collect(target,packages),encoding='utf-8')
