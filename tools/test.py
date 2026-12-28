from build import *
import tempfile
with tempfile.TemporaryDirectory() as d:
    p=Path(d)/'fixture.ia'
    with zipfile.ZipFile(R/'fixtures/gravity.ia') as z:
        m=json.loads(z.read('manifest.json'))
        data={n:z.read(n) for n in m['files']}
    for code,fields,files in [
        ('DIGEST',{},dict(data,**{'main.js':b'changed'})),
        ('INVENTORY',{},dict(data,**{'extra.js':b''})),
        ('BAD_MANIFEST',{'permissions':{'network':True,'storage':False}},data),
        ('UNSUPPORTED_PROFILE',{'profile':'unknown'},data),
        ('BAD_MANIFEST',{'extension':1},data),
        ('INVENTORY',{'entry':'other.html'},data),
        ('BAD_PATH',{},dict(data,**{'a b.js':b''}))]:
        write(p,dict(m,**fields),files)
        try: check(p)
        except ValueError as ex:
            if str(ex)!=code: raise
            print('Rejected as expected',code)
        else: raise RuntimeError('Expected '+code)
