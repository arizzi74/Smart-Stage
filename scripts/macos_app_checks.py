"""Native checks shared by Finder-bundle and published-installer verification."""
import base64
import hashlib
import json
import os
from pathlib import Path
import plistlib
import signal
import socket
import subprocess
import tempfile
import time


LOG_PATH = Path.home() / "Library/Logs/Smart Stage/smartstage.log"
BUNDLE_ID = "com.github.arizzi74.smartstage"


def icon_difference(first, second):
    return sum(abs(a - b) for a, b in zip(first, second)) / len(first)


def terminal_pids():
    result = subprocess.run(["/usr/bin/pgrep", "-x", "Terminal"],
                            text=True, capture_output=True, timeout=10)
    if result.returncode not in (0, 1):
        raise RuntimeError(f"Cannot inspect Terminal processes: {result.stderr}")
    return set(result.stdout.split())


def launch_snapshot():
    return {"terminalPIDs": terminal_pids(),
            "logOffset": LOG_PATH.stat().st_size if LOG_PATH.exists() else 0}


def appended_log(snapshot):
    with LOG_PATH.open("rb") as stream:
        offset = snapshot["logOffset"]
        if LOG_PATH.stat().st_size >= offset:
            stream.seek(offset)
        return stream.read().decode("utf-8", errors="replace")


def dock_app_checks(bundle, pid):
    """Observe Dock eligibility and icon art on the actual running process."""
    contents = bundle / "Contents"
    info = plistlib.loads((contents / "Info.plist").read_bytes())
    assert info.get("LSUIElement", False) is False, "Finder app must not hide itself as a UI agent"
    assert info.get("LSBackgroundOnly", False) is False, "Finder app must not hide itself as a background app"
    source = Path(__file__).with_name("inspect-macos-app.m")
    with tempfile.TemporaryDirectory(prefix="smartstage-running-app-") as temporary:
        helper = Path(temporary) / "inspect-macos-app"
        subprocess.run(["/usr/bin/clang", "-fobjc-arc", "-Wall", "-Wextra", "-Werror",
                        "-mmacosx-version-min=12.0", "-framework", "AppKit",
                        "-framework", "CoreGraphics", "-framework", "UniformTypeIdentifiers", str(source),
                        "-o", str(helper)], check=True, capture_output=True, text=True, timeout=90)
        deadline = time.monotonic() + 15
        observation = None
        while time.monotonic() < deadline:
            result = subprocess.run([str(helper), str(pid), str(contents / "Resources/smartstage.icns")],
                                    capture_output=True, text=True, timeout=10)
            if result.returncode == 0:
                observation = json.loads(result.stdout)
                if observation["finishedLaunching"] and observation["activationPolicy"] == 0:
                    break
            time.sleep(0.25)
        else:
            diagnostic = {key: value for key, value in (observation or {}).items()
                          if not key.endswith("RGBA")}
            raise AssertionError(f"Running app did not become a regular Dock application: {diagnostic}; {result.stderr}")

    assert observation["processIdentifier"] == pid, observation
    assert observation["bundleIdentifier"] == BUNDLE_ID, "Running app lost its bundle identity"
    # AppKit and Python can spell the same APFS path with different Unicode
    # normalization (or /var versus /private/var). Compare filesystem identity.
    assert Path(observation["bundlePath"]).samefile(bundle), (
        f"Running app points to another bundle: observed={observation['bundlePath']!r}, expected={str(bundle)!r}")
    actual = base64.b64decode(observation.pop("runtimeIconRGBA"), validate=True)
    expected = base64.b64decode(observation.pop("sourceIconRGBA"), validate=True)
    styled = base64.b64decode(observation.pop("bundleIconRGBA"), validate=True)
    generic = base64.b64decode(observation.pop("genericIconRGBA"), validate=True)
    assert len(actual) == len(expected) == len(styled) == len(generic) == 128 * 128 * 4, (
        "Icons must render as 128-pixel RGBA")
    assert sum(alpha > 127 for alpha in expected[3::4]) > 128 * 128 // 4, "Source icon is unexpectedly empty"
    assert sum(alpha > 127 for alpha in actual[3::4]) > 128 * 128 // 4, "Runtime icon is unexpectedly empty"
    difference = icon_difference(actual, expected)
    styled_difference = icon_difference(actual, styled)
    generic_difference = icon_difference(actual, generic)
    # macOS can style the running icon. Compare against both the bundled
    # artwork and the system-rendered bundle icon, and reject the generic one.
    assert generic_difference > 5.0 and min(difference, styled_difference) <= 5.0, (
        f"Runtime Dock icon does not match Smart Stage artwork "
        f"(source {difference:.3f}, system {styled_difference:.3f}, generic {generic_difference:.3f}/255)")
    return {"runtimeAppObservedByNSRunningApplication": True,
            "runtimeActivationPolicyRegular": True, "runtimeAppEligibleForDock": True,
            "runtimeBundleIdentityMatched": True, "runtimeBundleFilesystemIdentityMatched": True,
            "runtimeIconMatchesBundledArtwork": True,
            "runtimeIconMeanAbsoluteChannelDifference": round(difference, 6),
            "runtimeIconMeanDifferenceFromStyledBundle": round(styled_difference, 6),
            "runtimeIconMeanDifferenceFromGenericApp": round(generic_difference, 6),
            "runtimeIconRenderedRGBA128SHA256": hashlib.sha256(actual).hexdigest(),
            "sourceIconRenderedRGBA128SHA256": hashlib.sha256(expected).hexdigest(),
            "runningApplication": observation}


def dedicated_admin_checks(bundle, pid, snapshot, find_core_pid, request_open=False):
    """Observe the packaged app's real window and a same-window Dock reopen."""
    if request_open:
        subprocess.run(["/usr/bin/open", str(bundle)], check=True, timeout=15)
    deadline = time.monotonic() + 30
    initial = None
    while time.monotonic() < deadline:
        assert find_core_pid(bundle) == pid, "Native Admin replaced its running core"
        if "Loaded native Admin page" in appended_log(snapshot):
            initial = dock_app_checks(bundle, pid)
            windows = initial["runningApplication"]["visibleNormalWindows"]
            if len(windows) == 1:
                break
        time.sleep(0.25)
    else:
        raise AssertionError(f"The dedicated Admin window did not load: {appended_log(snapshot)}")
    window_id = windows[0]["windowID"]
    reopen_snapshot = {"logOffset": LOG_PATH.stat().st_size}
    subprocess.run(["/usr/bin/open", str(bundle)], check=True, timeout=15)
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        assert find_core_pid(bundle) == pid, "Dock reopen replaced its running core"
        if "Showed native Admin window" in appended_log(reopen_snapshot):
            reopened = dock_app_checks(bundle, pid)
            current = reopened["runningApplication"]["visibleNormalWindows"]
            if len(current) == 1 and current[0]["windowID"] == window_id:
                break
        time.sleep(0.25)
    else:
        raise AssertionError("Dock reopen did not retain the one dedicated Admin window")
    log = appended_log(snapshot)
    assert log.count("Created native Admin window") == 1, "Reopen created another Admin window"
    assert not any(message in log for message in (
        "Opened Admin in the system browser", "Reopened Admin in the system browser",
        "Requested Admin in the system browser")), "Bundled app dispatched Admin to an external browser"
    return {**reopened, "nativeAdminPageLoaded": True, "nativeAdminWindowVisible": True,
            "nativeAdminSingleWindow": True, "nativeAdminWindowID": window_id,
            "dockReopenPreservedNativeAdminWindowID": True,
            "nativeAdminDidNotDispatchExternalBrowser": True,
            "reopenKeptSameCorePID": True}


def background_launch_checks(bundle, pid, snapshot, find_core_pid):
    """Inspect the actual running core, then exercise LaunchServices reopen."""
    info = plistlib.loads((bundle / "Contents/Info.plist").read_bytes())
    dock = bool(info.get("SmartStageDockIcon"))
    assert not (terminal_pids() - snapshot["terminalPIDs"]), "Finder launch started Terminal"
    tty = subprocess.check_output(["/bin/ps", "-p", str(pid), "-o", "tty="],
                                  text=True, timeout=10).strip()
    assert tty == "??", f"The app has a controlling terminal: {tty}"
    descriptors = subprocess.check_output(
        ["/usr/sbin/lsof", "-a", "-p", str(pid), "-d", "0,1,2", "-Ffn"],
        text=True, timeout=15)
    paths = {}
    descriptor = None
    for line in descriptors.splitlines():
        if line.startswith("f"):
            descriptor = line[1:]
        elif line.startswith("n") and descriptor is not None:
            paths[descriptor] = line[1:]
    assert paths.get("0") == "/dev/null", paths
    assert all(paths.get(fd) == str(LOG_PATH) for fd in ("1", "2")), paths
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        log = appended_log(snapshot)
        readiness = "Smart Stage Dock icon and application menu ready" if dock else "Smart Stage menu bar ready"
        if "Admin: http://127.0.0.1:8787/admin" in log and readiness in log:
            break
        time.sleep(0.25)
    else:
        raise AssertionError("Startup URL and menu readiness were not written to the app log")

    if info.get("SmartStageNativeAdminWindow"):
        native = dedicated_admin_checks(bundle, pid, snapshot, find_core_pid)
        assert not (terminal_pids() - snapshot["terminalPIDs"]), "Reopening the app started Terminal"
        return {**native, "finderDidNotStartTerminal": True, "coreHasNoControllingTerminal": True,
                "standardInputIsDevNull": True, "stdoutAndStderrUseAppLog": True,
                "startupURLWrittenToAppLog": True, "appLogPath": str(LOG_PATH)}

    reopen_snapshot = {"logOffset": LOG_PATH.stat().st_size}
    subprocess.run(["/usr/bin/open", str(bundle)], check=True, timeout=15)
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        assert find_core_pid(bundle) == pid, "Reopening the app replaced its running core"
        reopen_log = appended_log(reopen_snapshot)
        if ("Opened Admin in the system browser" in reopen_log
                or "Reopened Admin in the system browser" in reopen_log
                or "Reusing the existing Admin browser page" in reopen_log):
            break
        time.sleep(0.25)
    else:
        raise AssertionError("Reopening the app did not open or reuse Admin in the system browser")
    assert not (terminal_pids() - snapshot["terminalPIDs"]), "Reopening the app started Terminal"
    result = {"finderDidNotStartTerminal": True, "coreHasNoControllingTerminal": True,
              "standardInputIsDevNull": True, "stdoutAndStderrUseAppLog": True,
              "startupURLWrittenToAppLog": True, "appLogPath": str(LOG_PATH),
              "reopenKeptSameCorePID": True, "reopenOpenedOrReusedAdminBrowser": True,
              "reopenDispatchedAdminBrowser": ("Opened Admin in the system browser" in reopen_log
                                               or "Reopened Admin in the system browser" in reopen_log),
              "reopenReusedAdminBrowser": "Reusing the existing Admin browser page" in reopen_log}
    if dock:
        result.update(dock_app_checks(bundle, pid))
    return result


def quit_background_app(pid):
    # The standard Quit AppleEvent reaches NSApplication's real termination
    # handler without Accessibility or synthetic clicks on a menu item.
    snapshot = {"logOffset": LOG_PATH.stat().st_size}
    quit_result = subprocess.run(["/usr/bin/osascript", "-e",
                                  f'tell application id "{BUNDLE_ID}" to quit'],
                                 text=True, capture_output=True, timeout=20)
    # AppKit receives an affirmative delayed reply after Go and the native
    # backend finish cleanup. A cancelled Quit is a failure, including -128.
    if quit_result.returncode != 0:
        raise AssertionError(f"The standard Quit event failed: {quit_result.stderr}")
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            break
        time.sleep(0.25)
    else:
        raise AssertionError("The standard Quit event did not stop the app core")
    assert "Quitting Smart Stage from the app menu" in appended_log(snapshot), "Quit did not reach the app termination handler"
    for port in (8787, 8788):
        with socket.socket() as probe:
            probe.settimeout(2)
            assert probe.connect_ex(("127.0.0.1", port)) != 0, f"Port {port} remained open after Quit"
    return {"quitEventReachedAppHandler": True, "quitAppleEventStoppedCore": True,
            "defaultPortsClosedAfterQuit": True,
            "quitAppleEventExitCode": quit_result.returncode}


def stop_core(pid):
    """Best-effort cleanup, including failures before normal Quit can be tested."""
    if not pid:
        return
    try:
        os.kill(pid, signal.SIGTERM)
    except ProcessLookupError:
        return
    for _ in range(60):
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            return
        time.sleep(0.25)
    try:
        os.kill(pid, signal.SIGKILL)
    except ProcessLookupError:
        pass
