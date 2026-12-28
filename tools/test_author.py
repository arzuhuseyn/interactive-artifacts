import json
from pathlib import Path
import subprocess as sp
import tempfile
import time

cli = Path('target/debug/iactl').resolve()
with tempfile.TemporaryDirectory() as work:
    for kind in ('react', 'vue', 'vanilla'):
        project = Path(work)/kind
        sp.check_call([cli,'init','--template',kind,project])
        command = [cli,'build','--static',project]
        output = json.loads(sp.check_output(command))
        assert json.loads(sp.check_output(command)) == output
        assert '<svg' in Path(output['preview']).read_text()
        sp.check_call([cli,'validate',output['path']])
        sp.check_call([cli,'pack',project])
        assert Path(output['path']).read_bytes() == project.with_suffix('.ia').read_bytes()
    with sp.Popen([cli,'dev','--no-open',project],stdout=sp.PIPE) as dev:
        try:
            assert json.loads(dev.stdout.readline())['path']
            before = len(list((project/'.ia-build').glob('*.ia')))
            with (project/'main.js').open('a') as source:
                source.write('\n// changed\n')
            for _ in range(180):
                if len(list((project/'.ia-build').glob('*.ia'))) > before:
                    break
                time.sleep(.1)
            else:
                raise RuntimeError('watch did not rebuild')
        finally:
            dev.terminate()
print('PASS author templates, previews, reproducible builds and watch')
