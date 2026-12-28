import plistlib
import subprocess as sp


def verify(bundle):
    sp.run(["codesign", "--verify", "--deep", "--strict", bundle], check=True)
    services = bundle / "Contents/XPCServices"
    launcher = services / "local.ia.player.launcher.xpc"
    targets = [bundle, *sorted((bundle / "Contents/Helpers").iterdir()), *sorted(services.glob("*.xpc"))]
    if bundle.name != "IAWorkerTest.app":
        targets.extend([services / "local.ia.player.connected.xpc/Contents/Helpers/IA Playback.app", launcher, services / "local.ia.player.connected.xpc", services / "local.ia.player.access.xpc", launcher / "Contents/Helpers/IA Playback.app"])
    for path in set(targets):
        data = sp.check_output(["codesign", "-d", "--entitlements", ":-", path], stderr=sp.PIPE)
        expected = {"com.apple.security.app-sandbox": True}
        if path == bundle:
            expected["com.apple.security.files.user-selected.read-write"] = True
        elif path.name == "local.ia.player.access.xpc":
            for key in ["network.client","device.camera","device.audio-input"]:
                expected["com.apple.security."+key] = True
        elif path.name == "IA Video.app":
            expected["com.apple.security.network.client"] = True
        elif path == launcher or path.name == "local.ia.player.connected.xpc":
            if path != launcher:
                expected["com.apple.security.network.client"] = True
                expected["com.apple.security.network.server"] = True
            expected["com.apple.security.application-groups"] = ["local.ia.player.engine"]
        else:
            expected["com.apple.security.inherit"] = True
        if plistlib.loads(data) != expected:
            raise SystemExit("Incorrect sandbox entitlements")
