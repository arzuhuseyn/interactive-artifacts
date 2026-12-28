"""Check an app locally. Only an explicit --submit sends a Developer ID build to Apple."""
import argparse
from pathlib import Path
import subprocess as sp
import tempfile

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('bundle',type=Path)
    parser.add_argument('--submit',action='store_true')
    parser.add_argument('--profile')
    args=parser.parse_args()
    app=args.bundle.resolve(strict=True)
    sp.run(['codesign','--verify','--deep','--strict',app],check=True)
    details=sp.check_output(['codesign','-dv','--verbose=4',app],stderr=sp.STDOUT,text=True)
    if 'Identifier=local.ia.player.finder\n' not in details:
        parser.error('Expected IA Player Finder build')
    if 'Authority=Developer ID Application:' not in details or '(runtime)' not in details or 'Timestamp=' not in details:
        if args.submit:
            parser.error('Submission requires a timestamped Developer ID Application build with hardened runtime')
        print('Local signature verified. Developer ID signing required before submission.')
        return
    if not args.submit:
        print('Production signature present. No submission requested.')
        return
    if not args.profile:
        parser.error('Specify a Keychain profile with --profile')
    with tempfile.TemporaryDirectory() as work:
        archive=Path(work)/'IA-Player.zip'
        sp.run(['ditto','-c','-k','--keepParent',app,archive],check=True)
        sp.run(['xcrun','notarytool','submit',archive,'--keychain-profile',args.profile,'--wait'],check=True)
    sp.run(['xcrun','stapler','staple',app],check=True)
    sp.run(['xcrun','stapler','validate',app],check=True)
    sp.run(['spctl','--assess','--type','execute',app],check=True)

if __name__=='__main__':
    main()
