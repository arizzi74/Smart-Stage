# Release verification

Release channel: **v2.1.10 stable**. Physical/clean-machine acceptance is still
incomplete. CI executes real native APIs but cannot verify what a human sees or
hears on event hardware. Stable publication does not mark these open checks passed.

## Distribution and control access by release

Preview 6 changes the primary downloads to four ZIPs, each containing exactly
one executable. Launch opens local Admin in the system browser. Admin binds
only to `127.0.0.1:8787`; the separate remote-control listener uses port `8788`.
Admin displays remote URLs and a QR code containing the per-launch numeric token.
The original standalone-binary installers were retired in preview 6. A later
Mac-only installer uses the existing preview 6 `.app.zip` assets, installs the
app with its icon under `~/Applications`, and removes quarantine only from that
app before launch. Preview 7 adds a Mac app that runs without Terminal, with
menu bar controls for Admin, logs and Quit. The Mac installer now also requests
administrator authorization to allow the installed executable through the app
firewall, and repairs an existing blocked bundle rule. Global firewall settings
and other applications' rules are preserved. Historical release and installer
results below remain evidence for their named older versions.

Preview 8 changes the Finder app to a regular Mac application with a Dock icon
and standard application menu, including Quit Smart Stage (Command-Q). The
status menu remains available, and clicking the Dock icon reopens local Admin.
Launch still uses one core process without Terminal and sends output to
`~/Library/Logs/Smart Stage/smartstage.log`. Direct command-line execution keeps
its existing lifecycle.

Preview 10 adds automatic startup updates, verified downloads and native
replacement/restart with rollback on failed startup. Playback is reserved during
installation. Checks during an existing session leave installation for the next
launch, and saved shows remain outside the replaced application. Restart begins
stopped with stage output disabled. Admin shows update status and an optional
update action; existing releases need one manual upgrade to acquire the updater.

Preview 11 adds compact hidden-file browsing, original-path Finder/Dock imports,
per-cue colors, compact remote Stage/Disconnect controls and Escape stage-off.
Mac media-root checks compare filesystem identity when actual Unicode/case aliases
use different spellings. Wake Lock reports its real state when supported; the
ordinary HTTP LAN page reports Needs HTTPS and does not promise to prevent sleep.

Preview 12 removes the remote heading/ordinary acknowledgement block and adds
Admin Quit, authenticated page presence and native Mac file selection from Admin.
Quit flushes its acknowledgement before graceful cleanup. Existing Admin tabs
reconnect and refresh their assets after a new host instance; startup waits up to
six seconds before dispatching a browser URL. Native Dock/menu/import actions use
the same policy. A fully suspended browser tab may not be detected, and exact-tab
selection is not guaranteed. Older already-open pages need one manual refresh.

Preview 13 gives the Mac app one retained AppKit Admin window containing the
system WKWebView. Dock/menu actions restore that window; closing it hides the
interface while playback continues. Native Finder drops use the specific drag
session's file URLs and the existing original-path validation/save flow. The
web view loads real loopback Admin assets and keeps session/Origin/CSRF checks,
with no privileged JavaScript filesystem bridge. Standalone Mac and Windows
executables retain the external-browser interface.

Preview 14 separates foreground sound, image presentation and stage visibility.
Admin saves a default image/looping-video background; background cue buttons change
it for the session. Background audio is optional, music can remain selected under
an image, and a selected-music toggle stops only music. Optional configurable fades
crossfade outgoing sound or fade it to silence; silence-to-play starts immediately.
STOP returns to the background. Escape/Quit stop all native sources and close the
stage. The stage uses a transparent cursor on Mac and hidden cursor on Windows.

Preview 15 defaults to public gateway mode with the direct LAN listener closed,
including before gateway setup and during disconnection. Admin stays loopback-only.
The local Admin registers over authenticated outbound WSS and displays a separate
HTTPS phone URL and QR code. Reconnection rotates the endpoint and pairing secret.
Only remote-control routes traverse the relay; Admin, host files and media remain
local. The Linux daemon has static AMD64/ARM64 builds and an interactive curl
installer that lists eligible nginx HTTPS hosts or offers Caddy.

Gateway-mode installs and updates do not configure incoming firewall rules.
Explicitly choosing Local LAN saves the choice and restarts the desktop app to
configure its scoped rule. The older preview 14 updater can still request its
previous firewall approval during the first upgrade. HTTPS permits the existing
optional Keep awake feature in supported browsers while the page remains visible;
the operating system can release the lock.

Preview 16 removes the Host files panel, navigation entry and background folder
listing requests. The Mac app retains native Finder/Dock imports and Choose Media;
browser-only hosts without a native chooser have a compact absolute-path import
form. Connection settings are collapsed on a fresh Admin page, with status,
errors, the remote link and QR code outside the disclosure. Polling and reconnect
preserve its state. Saved Local LAN mode shows firewall instructions outside the
collapsed settings after restart. Gateway-mode installer/updater behavior remains
unchanged: no firewall authorization or open LAN listener by default.

Preview 17 adds a Windows GUI-subsystem executable with a retained WebView2
Admin window, native file drops/chooser and taskbar/tray controls. Its irm
installer supplies the matching executable and checks the Microsoft runtime.
Original media and per-user show data remain in place.

Preview 19 uses an owned transparent Windows cursor and refreshes it when the
stage opens, content changes and during the native timer. Stage-off paths
restore the pointer, and delayed Admin cursor callbacks apply only when the
pointer is actually over the Admin client area. The native probe verifies the
cursor's rendered transparency and separately observes global pointer state
with a test operator window on another input thread. Desktop capability is
reported explicitly; unavailable global observations are not passes. A visual
check in the affected UTM viewer remains necessary.

Preview 20 changes the Windows Admin close button to an owned native quit
confirmation. Cancel is the default and preserves the existing window and
playback; OK queues normal Go shutdown. Repeated closes reuse one confirmation,
and shutdown dismisses an open prompt before releasing the native window.
Minimize keeps the Windows app running in the background. Mac close behavior
is unchanged.

Preview 21 changes only the Windows stage cursor image format: a zero-BGRA
32-bit color bitmap with an all-one AND mask replaces the monochrome cursor.
Its 64x64 size covers the virtual driver's full pointer buffer so a prior larger
cursor cannot leave pixels outside the updated area.
The native probe checks that Windows retains the color format and renders no
visible pixels, then runs the same global ownership/restoration observations.
This targets the remaining frozen cursor reported on preview 20 in UTM 4.6.4;
the guest continues receiving motion even when its captured cursor image freezes.
UTM's [virtual display driver source](https://github.com/utmapp/kvm-guest-drivers-windows/blob/fbe8f667df7d3daf8064e7f4577501d17597abd4/viogpu/viogpudo/viogpudo.cpp#L2601-L2617)
rejects monochrome shapes. A color cursor avoids that path, but the user's
installed driver has not been identified and a visual UTM retest is still needed.

The native release workflow verifies ZIP contents/permissions and runs the
extracted binary before publication. Startup must serve local Admin. Standalone
Mac launches must report an accepted system-browser hand-off; Windows must show
a responsive dedicated Admin HWND with its icon and must not dispatch a browser.
Cloudflare and gateway startup must leave the LAN port closed; an explicit LAN restart must preserve the
show and reject private routes on the remote listener. Published-archive checksum/extraction/startup
and native browser checks run for the explicit new release tag. These checks do
not establish physical output routing or clean-machine acceptance.

## Recorded evidence

### Version 1.9.2: independent vertical scrolling for remote sections

Source `cf527c002bdc50300234fbdc7307bf97f80a7e23` bounds the remote to the
viewport and gives each retained section its own vertical scroll area. Switching
from a long section's bottom to a short one reveals its buttons immediately;
returning retains the long section's offset while the document remains open.
The top controls and seek bar stay outside the scrollers. Existing horizontal
swipes preserve preloaded pages, button identity and playback.

The full Chromium fixture suite passed 16 trusted touch gestures and 85 viewport
samples. Focused Chromium/WebKit checks cover resizing and simulated pairing
keyboard geometry, without claiming physical keyboard or touch acceptance.
All 25 tagged jobs passed on attempt 1. All six native-host browser reports pass
the new scroll checks, including both Mac WebKit reports; broader WebKit feature
coverage remains explicitly limited. All 50 public digests, eight checksum pairs,
six manifest pairs, sixteen report archives, four startup updates and six
installer reports were verified. Public installers defaulted to v1.9.2 at release. The separate
default-pin workflow snapshot does not claim unfinished checks passed. See the
[verification record](verification/release-v1.9.2/README.md); physical output and
clean-machine acceptance remain open.

### Version 1.9.1: full-height preloaded section pages

Source `6ff2f2efa74cf81266f1a325bfe076795f3ae637` fixes clipping while swiping
from shorter sections into taller ones. All pages contribute to a shared
intrinsic height, retaining existing buttons and avoiding a resize at selection
commit. Short pages retain common-height blank space. Eleven trusted touch
gestures and 65 geometry samples cover held/settling motion, both directions,
live labels, empty pages, rotation and no document navigation. A separate Linux
WebKit component probe passed without claiming physical/native-window input.

All 25 effective tagged jobs passed: five physical executions from attempt 1,
nineteen from attempt 2 and one from attempt 3. The
[verification record](verification/release-v1.9.1/README.md) preserves the original
Windows Start prerequisite failure, two unsuccessful helper requests and the
Mac job cancelled before runner acquisition. Retry evidence binds immutable
source, reviewed failure/artifact identity and unchanged public assets. A
separate main Mac video-inspection failure remains unexplained and is not
counted as a pass. No application assertion, timeout or publication requirement
was bypassed.

All 50 public asset digests, eight checksum pairs and website manifest pairs
passed. Sixteen tagged artifact archives, four actual startup updates, six
installer shell reports and six browser reports were independently verified.
All three public installer defaults select v1.9.1; automatic default-pin
workflows have a separate source-bound snapshot without claiming unfinished
checks passed. Physical output and clean-machine acceptance remain open.

### Version 1.9.0: continuous section swipes and compact playlist sorting

Release source is `2eba7f4815db98430bad940aea227fef484e88df`. All seven candidate
gates and 25 effective tagged job results passed. The
[verification record](verification/release-v1.9.0/README.md) retains the earlier
candidate failure and both runner-capacity cancellations, with explicit physical
execution provenance across three tagged attempts. No cancelled job is counted
as an executed test.

Browser checks cover held horizontal gestures, neighboring-page visibility,
animated settling, cancellation, vertical scrolling and inactive-page focus.
The compact sorter is exercised with actual mouse dragging within/across/empty
sections and for whole sections, atomic Save, Cancel, keyboard controls and stale
revision rejection. Real Go-host checks verify lazy Admin-only assets, metadata
preservation and native source continuity where an audio endpoint is available.
WebKit integration reports retain their track-drag-only scope; a separate Linux
WebKit component probe does not establish physical Mac or native-window input.

All 50 public asset digests, eight checksum pairs and anonymous website update
discovery passed. Published installers and actual startup updates passed on all
four desktop targets. Ten current-default installer/updater reports passed at
the separate default-pin source. Its original Windows close-dialog timeout
remains unexplained; a diagnostic-only build passed both Windows jobs and three
other gates, but its unstarted Apple Silicon job was capacity-cancelled and
dependent binary security was skipped. That later build is recorded as
incomplete, independently of the successful release. Physical speaker/projector
and clean-machine acceptance remain open.

### Version 1.8.0: saved playlist sections and independent audio layers

Release source is `59d329fa5066b2d1b82ca0efddd2f1fbbb6913eb`. Seven candidate
gates and all 25 tagged jobs passed. The [verification record](verification/release-v1.8.0/README.md)
retains earlier failures, exact source identity, native observations, artifact
receipts and the independent public asset audit. All 50 asset digests, eight
checksum pairs and the anonymous website update manifest passed.

Admin creates named, collapsible sections, moves cues between them, and saves
section metadata in the show and portable playlist files. Remote tabs and touch
swipes select sections without playback commands. Audio cues can retain a video
while replacing its soundtrack or mix with existing sound. Both Macs passed 20
native source/clock/gain observations plus browser integration and section
continuity. Windows passed section UI/API and repeated native decoding checks;
hosted runners had no audio endpoint, so Windows mixing and section audio
continuity remain unverified. WebKit's separate browser reports cover track
dragging only.

Four actual startup updates, six installer-shell reports and six native browser
reports passed for the published release. Current-default verification adds ten
installer/updater receipts and seven build gates using explicitly separate pin,
diagnostic and comment-only retry sources. The original default WebKit API errors
remain unexplained; a runner-capacity cancellation ran no installer steps.
Neither is relabelled as a pass. Application and bootstrap identity across the
verification-only recovery commits is recorded. Physical output and dedicated
WebView acceptance remain open.

### Version 1.7.2: Cloudflare transport fallback and retry diagnostics

Source `8d2680a6ba788f17020510259c5f627ea8ab8b27` passed all 25 tagged
release jobs. [The verification record](verification/release-v1.7.2/README.md)
includes public asset/manifest checks, native installer and actual startup update
receipts, local race/vet checks, and earlier failed or capacity-cancelled runs.
All four current-default workflows and ten installer/updater reports also passed;
the three public bootstrap scripts select v1.7.2.
The v1.7.1 tag remains unpublished; verifier recovery changed no playback code
and retained the original timing bounds and result assertions.

The helper still prefers QUIC, but bounds both retry counters so repeated failed
QUIC connections can reach HTTP/2 before the existing startup guard expires.
The real pinned helper demonstrated three failed UDP dials followed by HTTP/2
selection and TCP acceptance on Linux ARM64, both Mac architectures and Windows
AMD64. This transport fixture does not complete an edge TLS handshake; a separate
real public tunnel test on Linux ARM64 passed HTTPS pairing, WebSocket status,
authenticated STOP and cleanup with synthetic playback.

Admin retains a fixed English/Italian timeout notice through automatic retry
phases and clears it on connection or explicit reconnect. TLS verification and
loopback-only Admin remain unchanged. Other setup or network failures can still
exhaust the 90-second startup deadline. The Cloudflare helper remains unavailable
on Windows ARM64; gateway and LAN still work there. Physical output and
clean-machine acceptance remain separate open checks.

### Version 1.7.0: Cloudflare Quick Tunnels and WebSocket control

Source `18108546989e247d817f7093825684892d3bcbc7` passed seven candidate gates
and all 25 tagged release jobs, including public downloads, native installers,
browser controls and actual startup updates on all four desktop targets. The
[verification record](verification/release-v1.7.0/README.md) includes public asset
digests, the deployed update manifest, helper checksums and native report receipts.

Cloudflare is the default on supported hosts without a configured gateway.
Existing gateway and explicit LAN selections are retained, and switching modes
preserves gateway credentials. The official helper runs in the background and
forwards only a separate loopback remote listener; Admin remains local. Phone
status uses authenticated WebSockets, while gateway and LAN retain SSE. The
pinned official distribution has no Windows ARM64 helper, so that option is
disabled in the Windows ARM64 app; it can use gateway or LAN instead.

A real public tunnel test passed HTTPS pairing, WebSocket status, authenticated
commands, private-route rejection and shutdown using the default system resolver.
It ran on Linux ARM64 with synthetic playback. Native desktop CI separately
verified helper downloads, CLI compatibility and cleanup after normal shutdown
and parent termination. Temporary tunnel hostnames change on recreation; new
links can take about a minute to resolve. Physical output and clean-machine
acceptance remain separate open checks.

### Version 1.6.6: website update discovery

Source `560265afc945ec519daa27000893a4c7f2eccafc` passed all seven
[candidate gates](verification/release-v1.6.6/candidate-workflow.json), nine
[publication/manifest gates and 16 post-publication jobs](verification/release-v1.6.6/tag-workflow.json).
The updater reads one bounded public website manifest and never falls back to
the GitHub API. Only installation of a newer eligible version fetches official
GitHub archives and checksums. Version/channel, target, URL and SHA-256 guards
remain in place. [Local checks](verification/release-v1.6.6/local-checks.json)
and [source equivalence](verification/release-v1.6.6/source-equivalence.json)
separate the original product changes from later verifier-only recovery.

The [deployed manifest](verification/release-v1.6.6/published-manifest.json) was
verified anonymously after a release-triggered deployment from protected main.
The [public audit](verification/release-v1.6.6/public-assets.json) verified all 50
asset digests, eight checksum pairs and Go 1.26.10. Desktop variants embed the
clean full source. Static gateway binaries intentionally omit full VCS metadata;
both were [reproduced exactly](verification/release-v1.6.6/gateway-reproducibility.json)
from the immutable tagged source.

All four [tagged](verification/release-v1.6.6/tagged-auto-update-evidence.json)
and four [current-default](verification/release-v1.6.6/supplemental-auto-update-evidence.json)
automatic updates passed actual discovery, verified public-byte replacement and
restart without a manual install request, preserving show/media data and avoiding
autoplay. Tagged fixtures use the release source with older version metadata,
rather than every historical executable. [Six updater defaults](verification/release-v1.6.6/updater-defaults.json)
match the exact new release/source/run. The first upgrade from an older installed
version still uses that version's original GitHub API mechanism.

All six [published-host browser reports](verification/release-v1.6.6/tagged-browser-evidence.json)
and all 12 [tagged/default installer reports](verification/release-v1.6.6/native-installer-evidence.json)
passed. Both Windows PowerShell versions retain complete firewall snapshots with
no exemptions. Mac readbacks retain scoped-rule, global/unrelated-rule and cleanup
checks. [All three public installer scripts](verification/release-v1.6.6/installer-defaults.json)
match their default commit and select v1.6.6. Raw logs, rules and machine identifiers
remain private.

The [verification record](verification/release-v1.6.6/README.md) retains the failed,
unpublished v1.6.5 tag, unrelated older-harness observations and the Windows
provider-test recovery. Original strict rule assertions and execution limits are
preserved. The [Cloudflare assessment](verification/release-v1.6.6/cloudflare-assessment.json)
is documentation only. Physical output, clean-machine, dedicated system WKWebView
mouse input and affected UTM viewer acceptance remain incomplete.

### Version 1.6.4: native track dragging and save on release

Source `040774dc80900899787df31ab2ff7a13f7938cf3` passed all seven
[candidate gates](verification/release-v1.6.4/candidate-workflow.json) and all eight
[publication gates](verification/release-v1.6.4/tag-workflow.json). Track volume now
uses native range dragging with an arrow cursor. Holding the pointer does not
save, including stationary holds; release saves one changed value. Hover leaves
the value unchanged. Cancellation stops native tracking and preserves an earlier
released adjustment queued behind a save. Keyboard changes save on key release;
assistive input keeps a short fallback. Master volume behavior is unchanged.

[Actual-mouse checks](verification/release-v1.6.4/native-volume-evidence.json)
include four Chromium/native-host checks and two Mac WebKit checks. Local tests
ran on the byte-identical UI before verifier-only release changes; their
[source equivalence](verification/release-v1.6.4/ui-source-equivalence.json) is
recorded explicitly. The public audit passed all
[50 assets and eight checksum pairs](verification/release-v1.6.4/assets.json) and
[six exact executable vulnerability scans](verification/release-v1.6.4/security-scans.json).

All 16 [tagged post-publication jobs](verification/release-v1.6.4/postpublication-status.json)
passed, including public downloads, browser/native-host checks, automatic updates
and Mac/Windows installers on both architectures.

All four [tagged automatic-updater reports](verification/release-v1.6.4/tagged-auto-update-evidence.json)
and the [separate current-default updater run](verification/release-v1.6.4/supplemental-auto-update-evidence.json)
passed actual public discovery, verified replacement and restart. Fixtures use
older version metadata with the release source; their full source comes from
verified tagged manifests and the build recipe, while public/installed binaries
embed the clean full source SHA. These checks preserve show/media data and do
not autoplay. All three [public installer scripts](verification/release-v1.6.4/installer-defaults.json)
match default commit `2085137b0315ba93a30ab1b73273acc7337e4248` and select v1.6.4.

All four [default-installer jobs](verification/release-v1.6.4/default-installer-workflows.json)
and all 12 [tagged/default native reports](verification/release-v1.6.4/native-installer-evidence.json)
passed, including PowerShell 5.1 and 7 on both Windows architectures.
[Installer integrity](verification/release-v1.6.4/installer-integrity.json)
verifies exact bootstrap/installed hashes, complete Windows firewall snapshots
without exemptions, and Mac default/global/unrelated-rule and cleanup checks.
Raw rules and machine identifiers remain private.

The [verification record](verification/release-v1.6.4/README.md) preserves earlier
failures, including the unpublished v1.6.3 tag. Its Windows menu and Mac paused-video
verifiers now wait for complete readiness within their existing bounds. Production
code is unchanged between the passed v1.6.3 candidate and v1.6.4. Playwright WebKit
checks are separate from physical input into the dedicated system WKWebView.
Physical speaker/projector, clean-machine and affected UTM viewer checks remain
incomplete; neither Windows runner provides an audio endpoint.

### Version 1.6.2: save track volume after a quiet period

Source `9b29965af368b1b7775c3dae691436ed201364e3` passed all seven [candidate gates](verification/release-v1.6.2/candidate-workflow.json) before tagging and all eight [publication gates](verification/release-v1.6.2/tag-workflow.json). Track sliders now save after 200ms without a value change, or immediately on enabled release/focus loss. Each cue retains its own deadline, queued saves retain the latest target, and unchanged accepted levels do not create another revision. Successful saves drain without waiting for a state GET. Existing revision counts are not reset.

[Browser fixtures](verification/release-v1.6.2/browser-checks.json) cover continuous mouse/touch/keyboard adjustment, outside release, exact accepted revision counts, independent cues, delayed acknowledgements/state, return-to-saved deduplication, focused playlist reordering, failed-save rollback and export/reload. Disabled blur during administrative work preserves the pending deadline. Signed labels, saved normalized levels and the remote master's existing 200ms behavior remain unchanged. The [phone Admin screenshot](verification/release-v1.6.2/admin-track-volume-signed-phone.png) uses synthetic fixture data. [Local checks](verification/release-v1.6.2/local-checks.json) include Go race tests, vet and JavaScript tests.

[Real browser/native-host evidence](verification/release-v1.6.2/native-volume-evidence.json) confirms exactly one final volume request and one saved playlist revision after continuous dragging on all four desktop targets. Both Mac runners verify native gain and independent audio fades. Neither Windows runner has an audio endpoint, so native audio gain and audible output remain unavailable. Physical speaker/projector acceptance is incomplete.

The public audit verified all [50 assets/eight checksum pairs](verification/release-v1.6.2/assets.json) and [six exact executable vulnerability scans](verification/release-v1.6.2/security-scans.json). All four [tagged automatic-updater reports](verification/release-v1.6.2/tagged-auto-update-evidence.json) passed public discovery, verified replacement and restart without a manual install request. Fixtures use the exact release source with older version metadata; they do not cover every historical executable. Saved shows and host media are preserved, and restart does not begin playback. A [separate four-target check](verification/release-v1.6.2/supplemental-auto-update-evidence.json) passed with the current updater workflow defaults at `bb1383b4e6e95f74ad3fb1c522c1e67567fcda84` and the original tagged fixtures; tagged attempts remain recorded separately.

All 16 [tagged post-publication checks](verification/release-v1.6.2/postpublication-status.json) passed: four public downloads, four browser/native-host checks, four automatic updates and both architectures of each desktop installer. All four [default-installer jobs](verification/release-v1.6.2/default-installer-workflows.json) passed. [Public installer scripts](verification/release-v1.6.2/installer-defaults.json) match `653489fd78bc7a41723193770172798b4a3fefc3` and select v1.6.2.

All 12 [tagged/default native installer reports](verification/release-v1.6.2/native-installer-evidence.json) passed, including both Windows architectures under PowerShell 5.1 and 7. The [installer integrity audit](verification/release-v1.6.2/installer-integrity.json) verified exact bootstrap/installed-byte hashes, all eight strict Windows firewall-snapshot comparisons, and Mac default/global/unrelated firewall checks. Tagged Windows ARM64 PowerShell 5.1 exercised AllUsers package discovery and current-user Start-component warmup before taking its baseline. Default ARM64 PowerShell 5.1 found the current user's rule ready; both ARM64 PowerShell 7 reports used current-user discovery without warmup. AMD64 had no component, so warmup was unavailable. Raw rules and machine identifiers remain private; comparisons retain no exemptions.

### Version 1.6.1: responsive master volume and centered track readouts

Source `43f024d504e05f357447e39b894952a1ba2a1d72` passed all seven [candidate gates](verification/release-v1.6.1/candidate-workflow.json) before tagging and all eight [publication gates](verification/release-v1.6.1/tag-workflow.json). Remote master changes use a 200ms trailing debounce, flush on release and retain one latest pending value while a request is active. Successful acknowledgements no longer wait for a state GET. Revision-scoped confirmations protect the displayed level from delayed state responses; STOP, Escape and host replacement cancel pending changes.

Track readouts display a centered 0%, with negative/positive adjustments and matching accessibility values. Stored levels and native gains retain their existing meaning. [Browser fixtures](verification/release-v1.6.1/browser-checks.json) cover actual mouse/touch/keyboard release, continuous movement, queue draining, repeated values, competing controllers, delayed acknowledgements/state, STOP/Escape priority, signed labels, persistence and failed-save rollback in English and Italian. The [phone Admin screenshot](verification/release-v1.6.1/admin-track-volume-signed-phone.png) uses synthetic fixture data. [Local checks](verification/release-v1.6.1/local-checks.json) include Go race tests, vet and JavaScript tests.

[Native/browser evidence](verification/release-v1.6.1/native-volume-evidence.json) verifies saved levels and signed controls on all four desktop targets. Both Mac runners verify native gain and audio fade ownership. Neither Windows runner has an audio endpoint, so its native audio gain and audible output checks remain unavailable. Physical speaker/projector acceptance is incomplete.

The public audit verified all [50 assets/eight checksum pairs](verification/release-v1.6.1/assets.json) and [six executable vulnerability scans](verification/release-v1.6.1/security-scans.json). The [tagged post-publication record](verification/release-v1.6.1/postpublication-status.json) contains 14 passing jobs and the two Mac updater failures. The [original tagged updater reports](verification/release-v1.6.1/original-tagged-auto-update-evidence.json) contain two passing Windows updates and GitHub release-discovery quota failures on [Mac Intel](verification/release-v1.6.1/original-tagged-updater-darwin-amd64-failure.json) and [Apple Silicon](verification/release-v1.6.1/original-tagged-updater-darwin-arm64-failure.json). Those attempts did not complete replacement or restart; their reset times and original failures are retained. A [separate four-target updater run](verification/release-v1.6.1/supplemental-auto-update-evidence.json) passed discovery, public-byte replacement and restart using the original tagged fixtures and unchanged published binaries.

An [earlier Windows ARM64 default-installer check](verification/release-v1.6.1/earlier-default-installer-failure.json) failed the strict global firewall comparison after one outbound `Microsoft.StartExperiencesApp` rule appeared for the current Windows user. No removed or Smart Stage-named rule changed; its creator is unproven. The verifier's setup had not initialized that user's Start component. The revised verifier reads installed package identities across users when necessary and waits for the current user's component rule before taking its baseline. It retains the full strict comparison without directly editing rules or excluding them from the comparison.

All four [latest default-installer jobs](verification/release-v1.6.1/default-installer-workflows.json) passed. [Windows reports](verification/release-v1.6.1/windows-installer-evidence.json) verify both architectures under PowerShell 5 and 7, including exact published executable hashes and unchanged full firewall snapshots. [Mac reports](verification/release-v1.6.1/mac-installer-evidence.json) verify both default app installations. [Public installer scripts](verification/release-v1.6.1/installer-defaults.json) match `feee6c475b3e5b97ec01c20d4e5b481f0d871123` and select v1.6.1. Windows verifier source is `4caec450162c11ce48670d54d6fbdef665d3b34d`; installer bytes are unchanged. Passing ARM64 reports already had the current user's component rule, so successful AllUsers discovery and active warmup were not exercised. The passing run does not establish the earlier rule's creator.

A [later main-branch Windows AMD64 native probe](verification/release-v1.6.1/main-webview-probe-timeout.json) timed out after ten seconds while observing initial authenticated Admin/SSE readiness. That helper did not reach confirmation, chooser, drop or volume assertions. Product, native probe and build sources are unchanged from the release source. The same probe passed in candidate/tagged AMD64 jobs and the later main ARM64 job; the affected job's installed-app lifecycle check also passed. Cleanup succeeded. The cause is unproven, and the initial observation timeout remains unresolved; these independent passes do not turn that failed attempt into a pass.

### Version 1.6.0: saved track levels and remote master volume

Source `ead28280b1f9ac5a6a9a296a37fb1d291becaa5f` passed all seven [candidate gates](verification/release-v1.6.0/candidate-workflow.json) before tagging and all eight [publication gates](verification/release-v1.6.0/tag-workflow.json).
[Native/browser evidence](verification/release-v1.6.0/native-volume-evidence.json) verifies saved track changes, the 75% master default, mute/maximum changes and transport preservation on all four desktop targets. Native gain readback and mute/crossfade ownership are verified on both Mac architectures. Windows runners had no audio endpoints; their native audio gain and audible output checks are explicitly unavailable.

[Browser fixtures](verification/release-v1.6.0/browser-checks.json) cover saved/exported levels, gateway master routing, rapid input, English/Italian labels and responsive placement. The [remote screenshot](verification/release-v1.6.0/remote-volume.png) uses synthetic fixture data.

All [50 assets/eight checksum pairs](verification/release-v1.6.0/assets.json) and [six executable vulnerability scans](verification/release-v1.6.0/security-scans.json) passed. The [tagged post-publication record](verification/release-v1.6.0/postpublication-status.json) contains 15 passing jobs and one [Mac ARM64 updater quota failure](verification/release-v1.6.0/original-tagged-updater-failure.json). The [first separate updater run](verification/release-v1.6.0/first-supplemental-auto-update-evidence.json) also encountered a Mac ARM64 release-discovery rate limit. Both failed attempts are retained. A [subsequent four-target actual updater run](verification/release-v1.6.0/supplemental-auto-update-evidence.json) passed discovery, public-byte replacement and restart using the original tagged fixtures and unchanged published binaries.

Two earlier Windows ARM64 default-installer attempts ([first](verification/release-v1.6.0/earlier-default-installer-failure.json), [repeat](verification/release-v1.6.0/repeated-default-installer-failure.json)) each observed one added `Microsoft.StartExperiencesApp` firewall rule. No removed or Smart Stage-named rule changed; its creator is unproven. All four [latest default-installer jobs](verification/release-v1.6.0/default-installer-workflows.json) passed with the strict comparison retained. The revised Windows verifier initializes the Start component before capturing its baseline; [native reports](verification/release-v1.6.0/windows-installer-evidence.json) retain observed setup and full-comparison outcomes for both PowerShell versions. [Public installer defaults](verification/release-v1.6.0/installer-defaults.json) match `1414716a184de4d76c52daf2e6c97ac9169d5186` and select v1.6.0. Windows verifier source is `460368a2e2e5a8a76a0dc058e9e40c7a56352a11`; installer bytes remain unchanged. The Start component rule already existed before the passing ARM64 probe, so the active warmup branch was not exercised and causation of earlier additions remains unproven. CI serializes repeated distribution probes per native target.

See [scope and limits](verification/release-v1.6.0/README.md). Physical speaker/projector output and Windows 10 hardware were not verified. No production gateway changes were required.

### Version 1.5.1: background toggles, stage draft recovery and update notice

Source `beccb506dbf3eaecebfc5123a76de9b69e13929b` passed all seven [candidate gates](verification/release-v1.5.1/candidate-workflow.json)
before tagging and all [tagged publication gates](verification/release-v1.5.1/tag-workflow.json).
[Real browser/native-host evidence](verification/release-v1.5.1/native-browser-evidence.json)
covers default-background saves after hiding cues and retaining drafts across flag
edits on all four targets. Background buttons deselect to default/black; a button
equal to the default deselects without hiding that default. Independent music checks
are unavailable on windows/amd64, windows/arm64, whose visual/state checks passed.

[Browser fixtures](verification/release-v1.5.1/browser-checks.json) cover stale
responses, safe draft revision updates, genuine conflict recovery and the bilingual
update notice. The [notice screenshot](verification/release-v1.5.1/admin-update-banner.png)
uses fixture data. The [original updater reports](verification/release-v1.5.1/auto-update-evidence.json)
contain three passing targets and the [Mac ARM64 failure](verification/release-v1.5.1/original-tagged-updater-failure.json).
That attempt hit a GitHub release-discovery rate limit (retry after
2026-09-28T06:48:17Z) before replacement and restart completed.
[Supplemental actual updater reports](verification/release-v1.5.1/supplemental-auto-update-evidence.json)
from a separate four-target workflow at `5fd57cad948353daccfba849a9f3edd12630356b` verify public downloads,
replacement and restart on all four targets using the original tagged fixture
artifact hashes and unchanged public binaries. The initial failure is retained.

All [50 assets/eight checksum pairs](verification/release-v1.5.1/assets.json),
[six executable vulnerability scans](verification/release-v1.5.1/security-scans.json)
and [four latest selected default-installer jobs](verification/release-v1.5.1/default-installer-workflows.json)
passed. The [tagged post-publication record](verification/release-v1.5.1/postpublication-status.json)
contains 15 passing jobs and the one rate-limit failure described above.
An [earlier duplicate Windows ARM64 installer failure](verification/release-v1.5.1/older-duplicate-installer-failure.json)
is also retained: its strict global firewall comparison observed one added
`Microsoft.StartExperiencesApp` rule and no removed or changed Smart Stage-named
rule. The creator is unproven. The latest selected same-source run passed the
strict check on both Windows targets using the same public binaries.
[Public defaults](verification/release-v1.5.1/installer-defaults.json) match
`5fd57cad948353daccfba849a9f3edd12630356b` and select v1.5.1. See [scope](verification/release-v1.5.1/change-scope.md)
and [limits](verification/release-v1.5.1/README.md). Physical output and Windows 10
hardware acceptance remain unverified. No production gateway changes were made.

### Version 1.5.0: independent audio and visual fades

Source `529b0e901e128480abaec167b0fe4acd195230a2` passed all seven [candidate gates](verification/release-v1.5.0/candidate-workflow.json)
before tagging and all [tagged build/security/publication gates](verification/release-v1.5.0/tag-workflow.json).
Native checks cover audio-only/visual-only transitions, different durations and
retaining outgoing media until its required fades finish. Browser controls save
and reload separate switches and durations, including fractional values, while
preserving edits across validation, language changes and revision conflicts.
Legacy configuration and playlist files migrate their shared fade values into
both groups without rewriting the original on read; explicit new values win.

[Native evidence](verification/release-v1.5.0/native-fade-evidence.json) records
visual fade checks on all four targets and audio availability per target.
Targets without audio endpoints: windows/amd64, windows/arm64. Their audio and differing audio/visual
completion checks are unavailable, not passed. Physical speakers, display routing,
projectors and perceived fade smoothness still need hardware acceptance.

All [50 assets and eight checksum pairs](verification/release-v1.5.0/assets.json),
[six executable vulnerability scans](verification/release-v1.5.0/security-scans.json),
[16 post-publication jobs](verification/release-v1.5.0/postpublication-status.json),
[four real automatic updates](verification/release-v1.5.0/auto-update-evidence.json)
and [four default-installer jobs](verification/release-v1.5.0/default-installer-workflows.json)
passed. [Public installer defaults](verification/release-v1.5.0/installer-defaults.json)
match `7ea6f395a6a086e469a4d3b1e1d050172f03394d` and select v1.5.0. See the [Admin screenshot](verification/release-v1.5.0/admin-independent-fades.png),
[browser checks](verification/release-v1.5.0/browser-checks.json) and
[change scope](verification/release-v1.5.0/change-scope.md). No production gateway,
nginx or firewall configuration changes were made.

### Version 1.4.0: seeking and pause/resume

Version 1.4.0 is source `e38d6155f56f7f3757363988353f0475fed26f5a`, published by
[release workflow 36334431213](https://github.com/arizzi74/Smart-Stage/actions/runs/36334431213). All seven
[final candidate gates](verification/release-v1.4.0/candidate-workflow.json)
passed before tagging; [tagged build/security checks and publication](verification/release-v1.4.0/tag-workflow.json)
passed. The initial Windows ARM64 candidate exposed a test observing the current
thread's cached cursor rather than the global cursor. The corrected probe requires
successful global observation and released cursor ownership; production cursor
behavior and transport assertions were preserved.

The [native evidence](verification/release-v1.4.0/native-transport-evidence.json)
records pause/resume and playing/paused seeks, retained timelines and frames,
Stage/image independence, newer-intent and STOP priority, and end-boundary races.
Native scene probes and real browser-to-host controls passed on all four targets.
Both Mac runners had audio endpoints and verified audio seeks. Both Windows
runners had zero audio endpoints: their video checks passed, while native audio
pause/seek and audible output are explicitly **unavailable**, not passed.
Physical speakers, projectors, routing and pointer behavior still need hardware
acceptance.

[Browser regressions](verification/release-v1.4.0/browser-checks.json) cover the
large fading time preview, mouse/touch cancellation, one seek on release, keyboard
focus, stale gestures, pending requests, STOP and English/Italian phone/desktop
layouts. The [real HTTPS relay test](verification/release-v1.4.0/gateway-browser-checks.json)
exercises pause, paused seek and resume through TLS, scoped cookies, CSRF, SSE
and the tunnel, with an explicitly simulated native boundary. Screenshots show
the [phone time preview](verification/release-v1.4.0/command-seek-preview-phone.png)
and [Admin slider](verification/release-v1.4.0/admin-active-seek.png). See the
[change scope](verification/release-v1.4.0/change-scope.md).

The [public asset audit](verification/release-v1.4.0/assets.json) verified all
50 assets, eight checksum pairs, expected architectures, clean source metadata
and Go 1.26.8. All six exact public executables passed [package vulnerability scans](verification/release-v1.4.0/security-scans.json).
The [tagged post-publication run](verification/release-v1.4.0/postpublication-status.json)
finished with 15 jobs passed and one failed. [Windows ARM64 installer job
108664805622](https://github.com/arizzi74/Smart-Stage/actions/runs/36334431213/job/108664805622) failed its final strict global firewall
snapshot equality assertion after installation and app lifecycle checks. The
original harness did not retain the snapshots: the changed field and cause
remain unknown. This failure is preserved in the
[installer review](verification/release-v1.4.0/windows-arm64-installer-failure.json);
the tagged workflow is not reported as fully successful.

All [four actual automatic updates](verification/release-v1.4.0/auto-update-evidence.json)
passed. Public [installer defaults](verification/release-v1.4.0/installer-defaults.json)
match `e47bf366cdbc2c16ed1c1d35534b95286a38ad17` and select v1.4.0; all
[four default-installer architecture jobs](verification/release-v1.4.0/default-installer-workflows.json)
passed. In this separate run, [Windows ARM64 job
108665146549](https://github.com/arizzi74/Smart-Stage/actions/runs/36335390833/job/108665146549) passed the original strict
installer harness, including its global firewall assertion, in both built-in
Windows PowerShell and PowerShell 7 against the same published v1.4.0 binaries.
This independent success does not establish the original failure's cause.
The [sanitized confirmation](verification/release-v1.4.0/default-arm64-confirmation.json)
records both shell reports and matches the exact public executable and installer
hashes. Diagnostic-only harness commit
`134d6f003709b456cef6208e7d56b5eff55c10ea` retains firewall snapshots and
their difference while preserving the strict equality assertion. This changes
verification diagnostics, with no change to the published v1.4.0 binaries.
Public gateway remains the default; no production gateway, nginx or
firewall changes were made.

### Version 1.3.1: compact Admin and visible QR

Version 1.3.1 is source `c4ecf679bac2cf94220c0df19808eaa2cc319165`, published by
[run 36259863739](https://github.com/arizzi74/Smart-Stage/actions/runs/36259863739).
All seven [main build gates](verification/release-v1.3.1/candidate-workflow.json)
and all seven [tagged gates plus publication](verification/release-v1.3.1/tag-workflow.json)
passed. These workflows ran in parallel for this UI-only patch; the evidence does
not claim the candidate completed before tagging or publication.

The compact header/title/navigation and removed empty notice spacing leave more
room for the remote panel. Its unchanged 256px QR now occupies the top-right
beside the connection instructions; narrow Admin puts it before the URL. Known
duplicate gateway-connected text is suppressed, while unknown diagnostics and
errors remain. Settings still start collapsed. Playback and gateway protocols
are unchanged. See the [change scope](verification/release-v1.3.1/change-scope.md).

The [measured layouts](verification/release-v1.3.1/layout-checks.json) show the QR
and caption fully visible without scrolling at 1095 × 758, 1024 × 700, 900 × 600
and 768 × 700, in English and Italian with gateway or LAN. Narrow phone Admin can
scroll normally; no tested viewport overflows horizontally. The
[Italian screenshot](verification/release-v1.3.1/admin-compact-it.png) uses a
synthetic example.com connection. These are local Chromium measurements, not a
native macOS WebKit pixel test. Remote header/cue geometry is unchanged at 320,
390 and 768px. Expanded connection settings, disconnection and retained unknown
diagnostics were also checked. The existing [browser suite](verification/release-v1.3.1/browser-checks.json),
all 11 JavaScript tests and Go web/HTTP tests passed.

The [independent asset audit](verification/release-v1.3.1/assets.json) verified
all 50 public assets, eight checksum pairs, archive contents, architectures and
clean tagged-source/Go 1.26.8 metadata. All six exact public executables passed
[Go package scans](verification/release-v1.3.1/security-scans.json).
The [installer defaults](verification/release-v1.3.1/installer-defaults.json)
match committed public bytes at `47fc1110f1faac7ec14aada1c3f529035c525cc2` and
select v1.3.1. Shell syntax, pinned gateway bootstrap and downloaded-checksum
validation tests passed after that update.

Timestamped [post-publication results](verification/release-v1.3.1/postpublication-status.json),
[actual update reports](verification/release-v1.3.1/auto-update-evidence.json) and
[installer-default jobs](verification/release-v1.3.1/default-installer-workflows.json)
record follow-up execution separately. All 16 post-publication jobs passed,
including four published download checks, four browser checks, four actual
automatic updates and four installer checks. Every updater installed the exact
public executable checksum verified by the independent asset audit and preserved
the saved show/media, restarting without autoplay. Updater fixtures use the exact
release source with older version metadata; they are not historical release
executables. All four installer-default architecture jobs also passed at the
recorded commit. No production daemon, proxy or firewall change was required. Physical acceptance
remains separate from hosted CI.

### Version 1.3.0: video/image toggles and visual fades

Version 1.3.0 is source `4692eaed3ca3e0915225895f19df0cd1cfcceffe`, published by
[run 36254687261](https://github.com/arizzi74/Smart-Stage/actions/runs/36254687261).
All seven [final candidate gates](verification/release-v1.3.0/candidate-workflow.json)
passed before tagging. The [tagged build](verification/release-v1.3.0/tag-workflow.json)
passed those seven gates and publication. Two earlier candidates exposed Admin
validation/save problems, which were fixed and rechecked before tagging; their
failed runs are not represented as passes.

A second intentional press of a selected foreground video or visible/preparing
image stops it and returns the enabled stage to the current background or black.
Stopping an image preserves independent music, but also stops a covered video.
The existing optional fade setting applies to audio and visuals without changing
saved settings or playlist formats. First playback from silence/black stays
immediate; replacements crossfade, clearing returns to a background or fades to
black, and Stage off/Escape/hard Stop immediately cancel transitions. Background
selector buttons and optional music toggling retain their previous behavior.

Local race tests, real proxy tests, vet, all 11 JavaScript tests and the
[browser regressions](verification/release-v1.3.0/browser-checks.json) passed.
Coordinator tests cover request idempotency, late callbacks, loading cancellation,
independent music and Stage-off reselection. A deterministic browser regression
reproduces the stale validation response and checks recovery without another event,
while preserving focused edits and unsaved Stage settings. Background saving
freshly resolves the allowed file, reuses only matching ready metadata, and
re-inspects changed files; failure/persistence and responsive STOP cases are tested.
See the [change scope](verification/release-v1.3.0/change-scope.md).

All four architectures passed actual native scene probes in both
[candidate](verification/release-v1.3.0/native-scene-checks.json) and
[tagged release](verification/release-v1.3.0/native-scene-release-checks.json).
Mac checks native layer opacity/ownership and source/audio timelines, not final
composited pixels. Windows checks real blended pixels, advancing EVR frame
timestamps, bounded renderer ownership, image/background failure fallback and cancellation.
Windows runners had no audio endpoint, so their reports explicitly mark audio
fade verification unavailable. Hosted checks do not establish physical display
smoothness, projector output or speaker sound.

The [public asset audit](verification/release-v1.3.0/assets.json) independently
verified all 50 assets, eight checksum pairs, archive shapes/icons, architectures,
static Linux builds and clean source/Go 1.26.8 metadata. All six exact public
executables passed [independent Go package scans](verification/release-v1.3.0/security-scans.json).
The [public installer defaults](verification/release-v1.3.0/installer-defaults.json)
match commit `920a35293a24896480112712b967c0a52a7bea53` and select v1.3.0.
Shell syntax, version-pinned gateway bootstrap and checksum-before-execution tests
passed after the default changes.

All four published-download checks and all four native browser checks passed.
All four [actual updater checks](verification/release-v1.3.0/auto-update-evidence.json)
passed, including public release discovery, validated replacement, restart without
autoplay and preservation of shows/media. Fixtures use this exact release source
with older version metadata, not historical release executables. Timestamped
[post-publication status](verification/release-v1.3.0/postpublication-status.json)
and [installer-default workflow status](verification/release-v1.3.0/default-installer-workflows.json)
record all follow-up jobs. All 16 post-publication jobs passed, including the
Windows ARM64 installation using both built-in PowerShell and PowerShell 7. All
four default-installer architecture jobs also passed. The distinct candidate/tag
ARM64 native app lifecycle gates passed before publication.

The existing deployed v1.1.2 gateway remains compatible; this desktop feature
required no production daemon, nginx or firewall changes. Physical/clean-machine
acceptance below remains open.

### Version 1.2.0: save and load playlist files

Version 1.2.0 is source `2ad6960398e09ee988ecdc1c475846c1da17d18f`, published by
[run 36247167331](https://github.com/arizzi74/Smart-Stage/actions/runs/36247167331).
All seven candidate gates passed before tagging. The tagged release passed the
same seven shared, gateway, native and binary-security gates, followed by
successful publication.
The [candidate evidence](verification/release-v1.2.0/candidate-workflow.json)
identifies the exact source checked before tagging.
All 50 public assets, eight checksum pairs, archive contents, architectures and
Go 1.26.8 source metadata were independently verified. All six exact public
executables passed independent package-level Go vulnerability scans.
See the [public asset audit](verification/release-v1.2.0/assets.json) and
[independent public executable scans](verification/release-v1.2.0/security-scans.json).

Admin saves and loads version-1 `.smartstage.json` files using native Mac/Windows
Save/Open dialogs, with browser download/upload for hosts without native dialogs.
Files contain cue order, labels, original paths, colors, hidden/background flags
and saved stage/sound settings. Output devices, gateway credentials, language
preferences and validation caches are excluded. Media is not copied or embedded.
Loading confirms replacement and requires stopped playback (including an idle
error state) with Stage off. Missing, out-of-root or nonregular media paths,
invalid playlist files, persistence failures and conflicting edits retain the
current playlist. Codec validation runs again after a successful load. Loaded
cues receive fresh identities, remapped background references and fresh validation, without
starting playback. Native saves capture the committed show before the dialog;
late or duplicate native results cannot replace it again.

Full local race tests, real nginx/Caddy tests, vet, source scans and all 11
JavaScript tests passed. The [browser suite](verification/release-v1.2.0/browser-checks.json)
covers export/import, invalid and oversized files, cancellation, revision checks,
unsaved stage drafts, playback/update guards and English/Italian controls.
HTTP/controller regressions cover Admin-only access, CSRF, snapshot timing,
result IDs, one-operation admission, durable restoration and path restrictions.
The [change scope](verification/release-v1.2.0/change-scope.md) records details.
Both Mac architectures passed actual Save completion, Load cancellation,
Italian labels, concurrent-dialog rejection and shutdown cancellation. Both
Windows architectures passed actual Save/Load selections and cancellation.
The native Mac probe does not assert successful Load selection; backend and
browser tests separately cover the file round trip. Sanitized native evidence
records both the [candidate](verification/release-v1.2.0/native-playlist-checks.json)
and [tagged release](verification/release-v1.2.0/native-playlist-release-checks.json).
Browser fixtures are not evidence of native dialog execution; hosted native
checks do not establish physical speaker/projector behavior or clean-machine
acceptance. Playlist files retain absolute paths and do not relocate media.

All four published download/browser checks and all four actual automatic
replacement/restart checks passed; see [updater evidence](verification/release-v1.2.0/auto-update-evidence.json).
Updater fixtures use the exact release
source with older version metadata, not historical release executables.
At the recorded snapshot, 15 of 16 post-publication jobs passed, with the
Windows ARM64 installer follow-up still running. The installer-default commit
`83ef94868813e542adef9f61baa1acc70b3a1326` passed three of four architecture jobs;
its Windows ARM64 installer check also remained running. No failures were
reported; these pending checks are not recorded as passes.
The [post-publication snapshot](verification/release-v1.2.0/postpublication-status.json)
records each follow-up job's actual state. Installer defaults are advanced only
after public assets have been verified, with committed/public bytes recorded in
[installer evidence](verification/release-v1.2.0/installer-defaults.json).

The existing production gateway remains v1.1.2 on its dedicated HTTPS hostname.
This release did not change or restart that service, its credentials or proxy
configuration, and did not configure firewall rules. Clean Go scans do not cover
unknown application vulnerabilities or separately serviced native OS libraries.

### Version 1.1.3: save a gateway URL without replacing its token

Version 1.1.3 is source `013999e381ac659c65d89804d5809ca4adcb26f8`, published
as the latest stable release by
[run 35718850975](https://github.com/arizzi74/Smart-Stage/actions/runs/35718850975).
The [candidate workflow](verification/release-v1.1.3/candidate-workflow.json)
passed before tagging. Both candidate and tag passed all seven shared, gateway,
native and binary-security gates; publication also passed. The independent
[asset audit](verification/release-v1.1.3/assets.json) verified all 50 public
assets, eight checksum pairs, archive shapes, architectures, clean source
metadata and Go 1.26.8 runtimes. All six public executables passed an independent
[package-level Go vulnerability scan](verification/release-v1.1.3/security-scans.json).

An empty or omitted token now retains the saved token when saving a new gateway
URL, including another hostname. Explicit replacement and first-time token
requirements remain. A real TLS/WebSocket regression verifies registration,
URL-only reconnection, old endpoint removal, persistence and LAN switching.
The [browser fixture](verification/release-v1.1.3/browser-checks.json) covers
the optional saved-token field, URL-only request, reload and English/Italian
guidance. Full local race tests, real nginx/Caddy checks, vet, source scans and
all 11 JavaScript tests passed. See the
[change and validation scope](verification/release-v1.1.3/change-scope.md).

The [public installer scripts](verification/release-v1.1.3/installer-defaults.json)
were advanced to v1.1.3 only after publication and public asset verification.
Their downloaded bytes match the committed scripts; shell syntax and gateway
bootstrap regression checks passed. This desktop settings fix does not require
a gateway deployment: the existing production gateway remains v1.1.2 on its
dedicated HTTPS hostname, without a restart or token change for this patch.

All four published ZIP startup checks and native browser checks passed. Both
Mac public installer checks and the Windows AMD64 installer check passed;
Windows ARM64's public installer repetition was still running at collection.
Its installer/lifecycle gate had already passed on the same tagged archive
before publication. The [workflow snapshot](verification/release-v1.1.3/postpublication-status.json)
records 14 successful follow-up jobs, one failed and one pending. The separate
[default-installer checks](verification/release-v1.1.3/default-installer-workflows.json)
also passed on both Macs and Windows AMD64, with Windows ARM64 still running.

Actual automatic discovery, public-byte replacement and restart passed on
Intel Mac and both Windows architectures. The Apple Silicon update test failed
at discovery because GitHub limited API requests, reporting a retry time of
11:25:46 UTC. It did not reach replacement or restart and is not recorded as a
pass. The [updater evidence](verification/release-v1.1.3/updater-evidence.json)
identifies all four results. These tests use the exact candidate source with
older version metadata as their starting fixtures, not historical executables.
Native hardware acceptance remains separate, and clean Go scans do not cover
native OS libraries or unknown application vulnerabilities.

### Dedicated gateway origin migration (22 September 2026)

The running v1.1.2 gateway was subsequently moved to its own HTTPS hostname.
The previous virtual host no longer relays `/smartstage`, and the new host does
not serve the unrelated website's document root. Its registration token,
loopback listener and service binary were preserved. This addresses the
demonstrated co-hosted-website exposure from finding 1 on this deployment;
mutually untrusted gateway endpoints still require a separate isolation design.
See [migration evidence and scope](verification/gateway-origin-migration/README.md).

### Version 1.1.2: security maintenance

Version 1.1.2 is source `6c93a24d4b7c3c1eac96bf400fd8cec8520f5425`, published
as the latest stable release by
[run 35706795351](https://github.com/arizzi74/Smart-Stage/actions/runs/35706795351).
The corrected [candidate run](verification/release-v1.1.2/candidate-workflow.json)
passed before tagging. Both runs passed all seven shared, gateway, four native
and six-executable security gates; publication also passed. All 50 public assets,
eight checksum pairs, archive shapes, architectures, clean source metadata and
Go 1.26.8 runtimes were independently checked in the
[asset audit](verification/release-v1.1.2/assets.json). All six exact downloaded
executables passed a separate package-level
[Go vulnerability scan](verification/release-v1.1.2/security-scans.json).

Findings 2 and 4 have real TLS/WebSocket regressions for anonymous slow-body STOP
starvation and shared-peer pairing lockout. The tests also cover CSRF/session
authority, failed re-pair retention, logout, expiry and bounded capacity. The
real nginx/Caddy fixture now pairs before issuing protected commands. Local
race tests, vet, JavaScript tests and HTTPS browser checks passed. See
[remediation scope](verification/release-v1.1.2/security-remediation.md) and
[STOP admission evidence](verification/release-v1.1.2/stop-admission-scope.md).

The existing Linux gateway was upgraded from preview 15 to the audited ARM64
release executable, retaining its configuration/token, nginx configuration and
systemd unit. The running process matches the published SHA-256, and both
loopback and public HTTPS health checks returned 200. A disposable endpoint on
the actual public gateway passed registration, anonymous/forged-session
rejection before forwarding, valid pairing after eleven invalid guesses,
CSRF enforcement, paired STOP/emergency STOP, logout and endpoint cleanup.
No commands targeted the user's show. Sanitized
[deployment](verification/release-v1.1.2/gateway-deployment.json) and
[public smoke](verification/release-v1.1.2/gateway-production-smoke.json) reports
contain no registration or session secrets. Gateway restart rotates endpoint
URLs; phones should use the current link/QR in Admin.

All four public ZIP startup checks and all four native browser checks passed.
Both Mac public installer checks and the Windows AMD64 installer check passed;
the Windows ARM64 public installer check was still running at collection.
Actual automatic replacement/restart passed on Windows ARM64, Windows AMD64 and
Intel Mac. Apple Silicon's updater check failed before discovery because GitHub
limited API requests, reporting a retry time of 09:14:05 UTC; this is not recorded
as a successful update. The
[postpublication snapshot](verification/release-v1.1.2/postpublication-status.json)
records the exact states. Installer defaults were moved to v1.1.2 only after
publication; the three
[public bootstrap scripts](verification/release-v1.1.2/installer-defaults.json)
match committed bytes. Shell syntax and gateway bootstrap regression checks passed.

Finding 1 remains deliberately open pending origin isolation and a separate
domain. Clean Go scans do not cover native OS libraries, unknown vulnerabilities
or physical show hardware. An earlier candidate encountered intermittent Windows
Media Foundation `MF_E_SHUTDOWN` during video reinspection; the corrected candidate
and public browser checks passed without changing or weakening that assertion.
The native paths are unchanged from v1.1.1, and the intermittent cause remains
unproven. The separate optional Windows ARM pixel workflow still uses historical
binaries and was obstructed by Windows setup; it is not current security-release
evidence.

### Version 1.1.1: English and Italian

Version 1.1.1 is source `ecac9128c1ea575dd7adb4c9a94de03aa0af0e24`, published as
GitHub's latest stable release (`prerelease: false`) by
[run 35692539405](https://github.com/arizzi74/Smart-Stage/actions/runs/35692539405).
All six shared/gateway/native build gates and publication passed. Independent
public downloads matched GitHub's SHA-256 digests for all 50 assets and all eight
binary/archive checksum sidecars. Archive contents, icons, native architectures,
clean tagged Go build metadata and static Linux gateway linking were checked;
the gateway bootstrap is pinned to `v1.1.1`. See the
[public asset audit](verification/release-v1.1.1/assets.json).

All four published ZIP startup checks, all four native browser checks and all
four actual automatic replacement/restart checks passed. Both public Mac
installer checks and the Windows AMD64 installer check passed; the Windows
ARM64 public installer check was still running when the
[workflow snapshot](verification/release-v1.1.1/workflow.json) was collected.
Its candidate installer/lifecycle gate had already passed before publication.
The Mac, Windows and Linux installer defaults now select `v1.1.1`;
[public bootstrap bytes](verification/release-v1.1.1/installer-defaults.json)
match the committed scripts. Only version defaults changed; shell syntax and
the stable/prerelease gateway bootstrap regression check passed.

The native locale checks exercise the production Mac bridge and the running
Windows application on ARM64 and AMD64: localized menus, media chooser, retained
Admin window, Windows quit confirmation (including changing its language while
open), and saved Windows preferences after restart. See the collected
[language evidence](verification/release-v1.1.1/languages.json).

Shared checks include Go race tests and vet plus 11 JavaScript language/wake-lock
tests. Browser regression checks cover system versus browser language, independent
remote preference, failed-save recovery, unchanged drafts and raw cue/device/path
data, responsive layouts, bounded translation bindings, and the existing HTTPS
gateway's asset routes, QR and command flow. Device playback and wake-lock grants
in these browser fixtures are simulated; they do not establish hardware behavior.

The website deployment is source `1ccfe772738aeea3e966286a4441ab7db7db63ce`,
[run 35692374970](https://github.com/arizzi74/Smart-Stage/actions/runs/35692374970).
All 22 browser checks passed against the public site. Thirty deployed files,
including all six localized GIFs, matched the local build byte for byte.
[Website evidence](verification/website-tutorials.json) records responsive checks
and the tutorial capture provenance; native devices, media inspection and gateway
registration in the recordings use documented fixtures.

### Version 1.0.0

Version 1.0.0 is source `6b4638e4c5805089da8bbae4999339247d4f0369`, published as
GitHub's latest stable release (`prerelease: false`) in
[run 35648131738](https://github.com/arizzi74/Smart-Stage/actions/runs/35648131738).
All six shared/gateway/native build jobs and publication passed. Independent
public downloads matched the GitHub digests for all 50 assets and the eight
binary/archive checksum sidecars. The gateway bootstrap contains `v1.0.0`,
matching its binaries. Build tests cover exact stable/prerelease bootstrap URLs
on both architectures; updater discovery tests cover preview 21 to 1.0.0 and
stable installations ignoring future previews.

All four published ZIP startup checks and all four native browser jobs passed.
Actual update/replacement/restart passed on Windows ARM64, Windows AMD64 and
Mac AMD64. The Mac ARM64 updater check hit GitHub's unauthenticated API quota
before discovery (retry time reported as 21 September 2026, 21:03:50 UTC).
Its reference download and fixture checks passed, but its automatic update is
recorded as unverified. The native updater fixtures use this exact release
source with deliberately older `v0.0.0-preview.1` metadata; they are not the
published preview 21 executable. No new physical/UTM observations are claimed.

Publication and updater evidence is under
[`release-v1.0.0`](verification/release-v1.0.0/). Public installer bytes and the
short README match commit `f4f4b3d`; all three installer defaults select 1.0.0.
The README screenshots show unchanged production UI with sample data;
[`capture.json`](screenshots/capture.json) records their scope and asset hashes.
Detailed instructions moved to the [user guide](user-guide.md).

Preview 21 is source `acac0468bd03e1a51a16774542d22a98b4e5b94d`.
[Candidate run 35615318752](https://github.com/arizzi74/Smart-Stage/actions/runs/35615318752)
passed all six jobs. The six build/test jobs and publication in
[tagged run 35616207921](https://github.com/arizzi74/Smart-Stage/actions/runs/35616207921)
also passed, publishing 50 assets. Both Windows architectures retained a
64x64, 32-bit color cursor with zero RGB/alpha, an all-one AND mask and no
changed checkerboard pixels under `DrawIconEx`. Cursor-message handling passed.
AMD64 passed all 16 global observations; ARM64 global observation was unavailable
because `Shell_SystemDialog` covered the independent operator baseline. These
results do not verify the affected UTM viewer. Public smoke-report digests and
source/run/asset provenance are retained under
[`release-preview21`](verification/release-preview21/).
The tagged workflow completed with 21 of 23 jobs successful, including all four
published installer jobs and all four browser jobs; the two failures are below.

The initial published Windows ARM64 download job received HTTP 504 from GitHub
before extraction. Its separate automatic-update job subsequently downloaded
the published bytes, replaced the app and restarted successfully. Windows AMD64
and Mac AMD64 automatic updates also passed. The initial Mac ARM64 updater check
was prevented by GitHub's unauthenticated API rate limit before discovery;
it is not recorded as a successful update.

The public Mac and Windows installer bytes matched commit
`5211063`, with preview 21 selected by default. The later verification-only
commit `5355d4b` pins standalone updater checks to the same published preview 21
fixtures; it does not change the release binaries.
[Replacement updater run 35618121861](https://github.com/arizzi74/Smart-Stage/actions/runs/35618121861)
passed Windows ARM64 and Mac AMD64 again. Mac ARM64 again encountered an API
rate limit before update discovery; Windows AMD64 received HTTP 504 during
the verification script's reference download, before launching the updater.
The original successful Windows AMD64 update remains recorded separately.
The main-bootstrap Mac ARM64 installer check also received HTTP 504 from its
download, after verifying the bootstrap and reference archive. These network
failures are retained as failures, not converted to application passes.
A separate local attempt to fetch the public Windows ARM64 ZIP also received
HTTP 504, including two curl retries. Successful downloads on other runners do
not establish that every GitHub edge was available at verification time.

Preview 20 is source `a288ba7e52e84e757c12ca2b79f34bdd20efc181`.
Both Windows architectures passed the close-confirmation checks in
[candidate run 35605191487](https://github.com/arizzi74/Smart-Stage/actions/runs/35605191487)
and again in
[tagged run 35606035395](https://github.com/arizzi74/Smart-Stage/actions/runs/35606035395).
The tests observe the real owned MessageBox, its default Cancel button and one
dialog after repeated close requests. Cancel preserves the existing Admin
window, WebView, drafts and host playback state. Confirm queues graceful Quit
once, and subsequent close requests do not reopen the prompt.

A separate process test runs the actual built executable: Cancel keeps its
process and Admin HTTP listener alive; Confirm exits with code zero, destroys
the native windows and closes the listener. Native shutdown with a confirmation
already open also completes and removes its private WebView profile. These
checks use native window messages and button notifications, not a physical
mouse gesture. The compact reports, source/run/job IDs and verified artifact
hashes are under [`release-preview20`](verification/release-preview20/).

The candidate completed all six jobs successfully. The tagged workflow published
50 assets after its shared, gateway and four native build/test jobs passed.
All four published-download checks and all four actual automatic-update checks
passed. The retained updater reports cover public discovery/download,
replacement and native restart, preserved show/media and closed direct LAN
access in default gateway mode.
The public installer bytes matched source
`d6e9eeb2ecadb55dd546e3e2c71d63e10b6530c4`, with preview 20 selected by default.

Preview 19 is source `7b13af7126e557c3c8b9750a09ddec7a463d1028`.
[Candidate run 35596890940](https://github.com/arizzi74/Smart-Stage/actions/runs/35596890940)
passed all six jobs with the production cursor change. The tagged source adds
test-only mouse input to establish a visible-pointer baseline before observing
the production stage; this does not move the pointer in the shipped app.

The Windows AMD64 job in
[tagged run 35597651336](https://github.com/arizzi74/Smart-Stage/actions/runs/35597651336)
passed all 16 global cursor observations after verifying its independent
operator window had a visible arrow. Checks cover stationary stage activation,
recovery after a visible-cursor reset without movement, moving over blank output,
image/video/background transitions, operator-window visibility, repeated toggles,
stage-off, Escape and Quit. A checkerboard rendering check also confirms the
owned cursor changes no visible pixels. The operator window uses a separate
input thread, and global state is read with `GetCursorInfo`, not inferred from
the stage thread's selected cursor. This does not verify UTM's host viewer or
a physical mouse/projector.

Windows ARM64 passed transparent rendering and native cursor-message handling.
Its global observation is recorded as **unavailable**, not passed: a
`Shell_SystemDialog` covered the independent operator baseline even after mouse
input restored a visible arrow. Both architecture reports include source,
run/job IDs and verified artifact hashes under
[`release-preview19`](verification/release-preview19/).

The tagged workflow published 50 assets after all six build/test jobs passed.
All four published-download checks and all four actual automatic-update checks
passed. The updater reports cover discovery, replacement/restart, preserved
show/media and closed LAN access in gateway mode; their artifact hashes are
retained beside the cursor reports. Both published Mac installation checks and
the default Mac installer run
[35599080429](https://github.com/arizzi74/Smart-Stage/actions/runs/35599080429)
also passed.
Public `main` bootstrap bytes matched source
`f15aa33898d5b01b935e254b62d2f8ff36607e23`, with preview 19 selected by default.
The tagged workflow subsequently completed with all 23 jobs successful;
the default Windows installer run
[35599080458](https://github.com/arizzi74/Smart-Stage/actions/runs/35599080458)
also passed on both architectures with PowerShell 5.1 and 7.

Preview 18 is source `fbf19f5a1f581ac6eb097219e19b9f900e0b103b`.
[Candidate run 35592869581](https://github.com/arizzi74/Smart-Stage/actions/runs/35592869581)
passed all six jobs. The same source is used by
[tagged run 35593580384](https://github.com/arizzi74/Smart-Stage/actions/runs/35593580384).
Both Windows architectures passed the source-opening regression in both runs,
using the production C++ bridge.
The tagged workflow published 50 assets after the shared, gateway and four
native build/test jobs passed, including the Windows installation checks.
All four published downloads and all four real automatic-update checks passed.
The updater records and artifact hashes are retained beside the source reports;
they cover public discovery/download, replacement, native restart, preserved
show/media, and closed LAN access in default gateway mode. The default Mac
installer run [35594963387](https://github.com/arizzi74/Smart-Stage/actions/runs/35594963387)
also passed. The public `main` bootstrap bytes matched installer source
`a363c6436f54178df0f44458bf732853411b8122`, with preview 18 selected by default.
The source probe requires the prior strict resolver to return `0xc00d36c4` for
unchanged WAV and AAC/MP4 fixtures renamed to `.mp3`, then requires the production
fallback to open each source and decode its first audio sample. Correctly named
MP3, WAV and M4A pass; damaged and missing files remain rejected. Reports retain
the exact runner job, artifact and source commit under
[`release-preview18`](verification/release-preview18/).

This check intentionally needs no audio endpoint: the reported failure occurred
before renderer creation. It establishes source opening and first-sample decoding,
not physical audio output, full-file playback or the original user's UTM VM.

Historical preview 17 evidence follows.

[Preview 17](https://github.com/arizzi74/Smart-Stage/releases/tag/v0.1.0-preview.17)
is source `47f75a9d3e4295a77d6dff1a9b337977f2ebdf7e`.
[Tagged run 35541865946](https://github.com/arizzi74/Smart-Stage/actions/runs/35541865946)
published 50 assets and finished with **21 successful jobs and two failed Windows
installer verification jobs**. PowerShell 5.1 inherited incompatible PowerShell 7
module paths through the Python verifier and could not load `Get-FileHash`.
The failures occurred before installation. Public downloads, real browser
controls and actual automatic updates passed on all four desktop targets;
installation passed on both Macs. After correcting the test environment,
[replacement installer run 35542685239](https://github.com/arizzi74/Smart-Stage/actions/runs/35542685239)
at `600174ade4ec1a1b110fcfcabc79c5e0d9e57273` passed both Windows jobs, covering
PowerShell 5.1 and 7 on each architecture. It used production `install.ps1` bytes
identical to the tagged source and the same published binaries. Independent
archive inspection and 32 collected native reports agree on architecture and
published executable hashes. The four Windows installer reports identify the
replacement run and test source; all other reports come from the tagged run or
its public assets. The original tagged workflow remains recorded as failed.
The separate Linux gateway, network-mode and real TLS/QR reports retain their
verification boundaries. The preceding
[candidate run 35541498973](https://github.com/arizzi74/Smart-Stage/actions/runs/35541498973)
at `5f7a060` passed all six jobs; final release claims use tagged evidence and
the explicitly identified replacement installer reports.

Windows downloads and updated installations show a responsive, icon-bearing
GUI window without an external-browser launch. Relaunch retains its PID/HWND;
authenticated Quit closes the process and listeners. The separate observer
compiles the production desktop implementation and uses the real release
executable as its HTTP host. Both architectures pass real Admin session/CSRF/SSE
and STOP, hidden-helper startup, retained drafts, original-path CF_HDROP and
IFileOpenDialog selection, navigation/resource restrictions, and shutdown with
an open chooser followed by private-profile removal. This observer is separate
from the shipped executable and does not perform a physical Explorer drag.

Notification-area capability is recorded explicitly. AMD64 registered its tray
icon. The ARM64 hosted shell rejected Smart Stage and all six independent
baselines with valid window/system-icon inputs; the report records
`trayIconRegistered: false` and verifies minimized taskbar restore with the
WebView visible. A successful independent baseline would still make production
registration failure an error.

AMD64 global hit testing reached the exact native Admin drop window. On ARM64,
unrelated shell windows covered all 50 interior samples even after the probe
window was temporarily raised. An independent enabled, unowned, topmost
128×128 plain Win32 window using `DefWindowProcW` was then placed over the same
recorded interior point, `[227, 201]`. All 28 observations returned the unrelated
full-desktop `Shell_SystemDim`; the baseline's own client hit testing and
`HTCLIENT` response worked, and the baseline was destroyed afterward. The report
records `globalDesktopHitTest: "externally-occluded"` and `globalExactHit: false`.
Admin remained enabled, every sampled direct client hit reached Admin, and real
CF_HDROP data exercised its production OLE handler at that same point with
original paths and bytes preserved. Any Admin-child interception, disabled
Admin, or globally hittable independent baseline would fail verification.
Test-only positioning was removed. This establishes neither a physical global
Explorer drop on that runner nor a working ARM64 tray icon, and does not change
production focus behavior.

Windows installer checks verify commit-pinned public bootstrap bytes, per-user
shortcuts, checksum/architecture checks, rollback, rejection of an unsigned
runtime installer, window reuse and graceful Quit. Gateway-mode installation
and updates leave firewall rules unchanged and LAN closed. The
[default Mac run 35542685215](https://github.com/arizzi74/Smart-Stage/actions/runs/35542685215)
and [default Windows run 35542685239](https://github.com/arizzi74/Smart-Stage/actions/runs/35542685239)
executed bootstraps fetched from immutable source
`600174ade4ec1a1b110fcfcabc79c5e0d9e57273` without version overrides; installed binaries
match the tagged hashes. Separately fetched canonical `main` curl/irm scripts
were byte-verified against that source. These are distinct checks: the native
jobs executed commit-pinned bootstraps, not mutable raw-`main` URLs.
Evidence and provenance are retained in
[`verification/release-preview17`](verification/release-preview17/).
An additional default-pinned updater run,
[35542685186](https://github.com/arizzi74/Smart-Stage/actions/runs/35542685186),
passed on both Windows architectures and Intel Mac. Its Apple Silicon job hit
GitHub's anonymous API rate limit before updating, with retry time
`2026-09-20T22:55:56Z`. All four tagged updater jobs had already passed against
the same published bytes; those successful tagged reports remain the release
update evidence, and the additional run is recorded with this limitation.

Physical Finder/Explorer gestures, speaker/projector routing and phone
screen-lock behavior remain unverified.

Historical preview 16 evidence follows.

[Preview 16](https://github.com/arizzi74/Smart-Stage/releases/tag/v0.1.0-preview.16)
is source `918830774f1ddefebed2551a28bcb9e499d939f4`.
[Tagged run 35532965821](https://github.com/arizzi74/Smart-Stage/actions/runs/35532965821)
passed **all 21 jobs**, publishing 48 assets and verifying public downloads,
real browser controls, both Mac installers and actual automatic updates on all
four desktop targets. All six independently downloaded ZIPs match checksums,
architecture and clean source metadata; native, download, installer and update
hashes agree. Both static Linux binaries and actual daemon startup checks pass.

Admin UI checks establish removal of the Host files panel/nav and background
folder requests, initially collapsed connection settings, preserved disclosure
state through polling, visible link/QR and saved-mode LAN firewall guidance.
The original-path fallback adds real files without copying on browser-only hosts;
Mac scenarios with an available native chooser seed playback fixtures through
the authenticated API and record that limitation. Separate native Mac probes
retain real WebKit authentication, file-URL drops, chooser lifecycle, close/reopen
and unsaved draft preservation. The real TLS gateway test also decodes the actual
Admin QR while connection settings remain collapsed.

[Default Mac installer run 35533543251](https://github.com/arizzi74/Smart-Stage/actions/runs/35533543251)
passed on Apple Silicon and Intel after installer commit
`df9a4b57fec0ee4ab070039e7db07b88f536951c` selected preview 16, built from
`918830774f1ddefebed2551a28bcb9e499d939f4`. The default installation used no
version or firewall-skip override, changed no firewall rules, and matched the
independently verified public archive and executable hashes. Both native Admin
windows loaded and retained their window identity on reopen; LAN remained closed.
Reports and bootstrap provenance are in
[`verification/release-preview16/default-install`](verification/release-preview16/default-install/).
Physical Finder gestures, speaker/projector output and phone power behavior
remain outside automated acceptance.
Reports are retained in
[`verification/release-preview16`](verification/release-preview16/).

Historical preview 15 evidence follows.

[Preview 15](https://github.com/arizzi74/Smart-Stage/releases/tag/v0.1.0-preview.15)
is source `580cbb63db18e32b4946abe49c5363eb00e50cc2`.
[Candidate run 35530454441](https://github.com/arizzi74/Smart-Stage/actions/runs/35530454441)
passed shared race/vet, the Linux gateway and all four native/browser targets.
[Tagged run 35530818664](https://github.com/arizzi74/Smart-Stage/actions/runs/35530818664)
passed **all 21 jobs**, publishing 48 assets and verifying public downloads,
real browser controls, both Mac installers and actual automatic updates on all
four desktop targets. Gateway-mode updater checks use no firewall-skip override
and leave the LAN listener closed. All six independently downloaded desktop
ZIPs match their checksums, architecture and clean source metadata; Mac app cores
match standalone cores. Both Linux gateway binaries have matching checksums,
architecture and `CGO_ENABLED=0`, with no ELF interpreter or linked shared
libraries. Actual AMD64 and ARM64 daemon processes verify private configuration,
token preservation, loopback health, plaintext rejection and clean SIGTERM exit.
The published gateway installer exactly matches the source bytes.

Four native network-mode reports exercise default gateway startup with no LAN
listener, authenticated Local LAN selection, a native restart to a different PID,
rotated Admin sessions, preserved show/media/ports, LAN pairing, private-route
rejection and graceful Quit. Those restart checks explicitly bypass OS elevation;
separate [Windows firewall run 35530454269](https://github.com/arizzi74/Smart-Stage/actions/runs/35530454269)
creates, reads back and removes program-only Private/LocalSubnet rules on both
architectures while preserving global settings. Actual Windows short-path
expansion resolves Error 87. Ordinary filenames, Unicode/apostrophe/spaces and a
literal `$(...)` filename all pass. Mac installer checks separately exercise scoped
firewall repair with a test elevation adapter. Interactive authorization dialogs
and physical LAN traffic are not established by those tests.

The gateway job tests real nginx/Caddy TLS proxies with outbound WSS registration,
streaming status, request cancellation, STOP forwarding and private-route denial.
Caddy's negative `flush_interval` override was removed after the unchanged
cancellation test exposed its behavior on Ubuntu Caddy 2.6.2; both that version
and Caddy 2.11.4 then passed. A real TLS browser configures Admin, opens the remote
link, pairs with an endpoint-scoped Secure cookie, sends CSRF-protected PLAY/STOP,
receives authoritative SSE and decodes the real Admin QR PNG. That browser test
uses a simulated native backend and device wake-lock grant; it does not establish
physical phone power management. Public DNS/ACME and privileged installation on
an end-user server were not exercised.

The default Mac installer changed to preview 15 at `61e0fc2` after public archive
and tagged installer verification. The public bootstrap fetched at 19:09:19 UTC
on 20 September 2026 matches the repository and SHA-256
`55a6e49b1b90a74586ce9e39c967a0ba775aeb408eb4f75e1b0964a8b6abe035`.
Both Macs passed [default-install run 35531329120](https://github.com/arizzi74/Smart-Stage/actions/runs/35531329120)
without a version or firewall-skip override. They leave firewall settings/rules
unchanged, keep LAN closed, preserve the dedicated window and match public
archive, core and bootstrap hashes.

An additional default-pinned updater run,
[35531329116](https://github.com/arizzi74/Smart-Stage/actions/runs/35531329116),
passed on both Macs and Windows ARM64 without a firewall-skip override. Its
Windows AMD64 runner hit GitHub's anonymous API rate limit before replacement;
the reported retry time was 19:24:31 UTC. The tagged release's Windows AMD64
update had already installed the same public bytes successfully. The additional
failure is retained and is not counted as a pass. Reports and provenance are in
[`verification/release-preview15`](verification/release-preview15/).

Historical preview 14 evidence follows.

[Preview 14](https://github.com/arizzi74/Smart-Stage/releases/tag/v0.1.0-preview.14)
is source `49c9bf7051c2a5a70196dabc7e585690e7dee515`.
[Candidate run 35525447112](https://github.com/arizzi74/Smart-Stage/actions/runs/35525447112)
passed shared race/vet and all four native/browser targets. The exact-source
[tagged run 35525752618](https://github.com/arizzi74/Smart-Stage/actions/runs/35525752618)
passed **all 20 jobs**, publishing 36 assets and verifying public downloads,
real browser controls, both Mac installers and actual automatic updates on all
four targets. All six independently downloaded ZIPs match their checksums,
architecture and clean source metadata; app cores match standalone cores.

Both Mac native scene probes observe actual AVPlayer volumes and overlapping
crossfades between background/foreground cues, between two cues, and on STOP.
They also check immediate starts from silence, fades to silence, background
looping, decoder retirement, music timelines through stage toggles, image layers,
transparent cursor configuration, natural completion and rapid PLAY/hard-STOP
cancellation. Both Mac browser tests use real native audio endpoints to preserve
selected music through images/stage toggles, stop music while keeping the image,
return to background, and persist hidden/background/fade/toggle preferences.
Both Windows probes verify looping video, image pixels, stable preparation,
independent stage/timeline behavior, cursor handling and hard stop. Windows CI
has no audio endpoint; audio fade and music integration fields explicitly remain
unverified there. These checks do not establish physical sound/pointer/projector
behavior or long-session acceptance of the new mixer.

The default installer changed to preview 14 at `f88525d` after public archive
verification. The public bootstrap fetched at 17:30:15 UTC on 20 September 2026
matches the repository and SHA-256
`6376448b035656b863237bda58c9f545352567d67d7ef76467d12e546d8308bb`.
Both Macs passed [default-install run 35526039651](https://github.com/arizzi74/Smart-Stage/actions/runs/35526039651)
without a version override, with matching installed core, archive and public
installer hashes.
Reports are retained in
[`verification/release-preview14`](verification/release-preview14/).

An additional default-pinned updater rerun,
[35526039627](https://github.com/arizzi74/Smart-Stage/actions/runs/35526039627),
passed on Intel Mac and both Windows architectures. Its Apple Silicon runner hit
GitHub's anonymous API rate limit before discovering the update; GitHub supplied
17:38:21 UTC as the retry time. The tagged release's Apple Silicon update had
already installed the same public bytes successfully. The failed rerun is retained
in [`additional-update-darwin-arm64-rate-limit.json`](verification/release-preview14/additional-update-darwin-arm64-rate-limit.json); it is not counted as a pass.

Historical preview 13 evidence follows.

[Preview 13](https://github.com/arizzi74/Smart-Stage/releases/tag/v0.1.0-preview.13)
is source `824698e90b360822f713840df60ae914767e21df`.
[Candidate run 35521516191](https://github.com/arizzi74/Smart-Stage/actions/runs/35521516191)
passed shared race/vet and all four native/browser targets. The exact-source
[tagged run 35521992281](https://github.com/arizzi74/Smart-Stage/actions/runs/35521992281)
passed **all 20 jobs**, publishing 36 assets and verifying public downloads,
real browser controls, both Mac installers and actual automatic updates on all
four targets. All six independently downloaded ZIPs match their checksums,
architecture and clean source metadata; Mac app cores match standalone cores.

Both Macs load the actual loopback Admin assets in the production WKWebView
bridge, establish the local session and CSRF token, connect authenticated
EventSource, send STOP, observe live state and use Admin Quit to stop the host.
Closing and reopening keeps the same window/WebKit object and unsaved interface
state. Native shutdown closes the window. Public Cocoa hit testing targets the
Admin web view; a native file-URL pasteboard reaches the bounded original-path
queue, preserving Unicode paths and file bytes. Mixed text cannot supply a file
path, and navigation outside Admin is rejected. Separate packaged-app checks
observe the real core PID, Dock icon and visible WindowServer ID across reopen,
with no external Admin browser dispatch or Terminal. LaunchServices imports
exercise Go validation, playlist persistence and unattended chooser/error Quit.
These are automated native/API observations, not physical Finder mouse gestures,
clipboard use by a human, speaker/projector output or clean-machine acceptance.

The default installer changed to preview 13 at
`d2a0926b` after the public archives were verified. The public bootstrap fetched
at 16:20:55 UTC on 20 September 2026 matches the repository and SHA-256
`c170764799c0e02591983cac09f88bb78deb77d844a56c24cbe245a8b0c57db6`.
Both Macs passed installation without a version override in
[default-install run 35522396312](https://github.com/arizzi74/Smart-Stage/actions/runs/35522396312),
including the dedicated window and same-window Dock reopen. Installer and
installed core hashes match the public bootstrap and archive evidence.
Reports are retained in
[`verification/release-preview13`](verification/release-preview13/).

Historical release evidence follows.

[Preview 12](https://github.com/arizzi74/Smart-Stage/releases/tag/v0.1.0-preview.12)
is source `ea9245c2b1a4d095d02f87faaa879cf434bdea77`.
[Candidate run 35519125516](https://github.com/arizzi74/Smart-Stage/actions/runs/35519125516)
passed shared race/vet and all four native/browser targets. The
[tagged run 35519418601](https://github.com/arizzi74/Smart-Stage/actions/runs/35519418601)
published 36 assets after all four native build, startup, import, icon and
platform-specific checks passed. All four published-download/startup jobs, all
four published-browser jobs and both Mac installers passed. The run finished
19 of 20 jobs successfully; the remaining Apple Silicon updater job hit GitHub's
anonymous rate limit before downloading an update. The separate four-target
updater run below installed the same release successfully.

Real browser checks quit during native video playback, observe exit code zero
and closed Admin/remote ports, then relaunch on the same ports with that Admin tab
still open. The tab reconnects, reloads its interface exactly once, and the host
suppresses another OS browser dispatch. The remote no longer renders its heading
block. Browser checks cover widths 320–1280, hidden success notices, visible
errors, native picker availability changing after initial page load, and quiet
closed-page reconnection. Shared tests verify Admin/Origin/CSRF enforcement,
flushing before exactly-once Quit, multi-tab presence expiry, launch coalescing,
and cancellation/deferment during shutdown and updates.

Both Macs exercise real native chooser creation, repeated request reuse, cancel,
reopen and cleanup on Quit. Bundled-app tests call the authenticated Admin chooser
API and quit with its panel unattended. Existing LaunchServices import tests
still preserve original paths and saved cues without copying or autoplay. These
checks do not claim a physical Finder gesture or file selection by a human.

All six public ZIPs independently pass checksum, architecture, clean tagged
source metadata and matching Mac bundle/core checks. The default updater
verification targets preview 12 at `5a7c7d70827d98367ecc4de724a0890e8c0ceeb7`;
[run 35519683976](https://github.com/arizzi74/Smart-Stage/actions/runs/35519683976)
passed actual public discovery/download/replacement/restart on all four targets.
The installed executable hashes match the independent public downloads. The
public unversioned installer fetched at 15:28:56 UTC on 20 September 2026 defaults
to preview 12 and matches SHA-256
`efd3f6fe1f7f51615d3a9e6ef52121e9f77439edcc7c6298e01fcd434c168153`.
Both Macs passed installation without a version override in
[default-install run 35519683947](https://github.com/arizzi74/Smart-Stage/actions/runs/35519683947).
Its observed installer hash and installed core hashes match the public bootstrap
and independent archive checks. The installer/verification-default commit also
passed shared checks and all four native/browser targets in
[run 35519684094](https://github.com/arizzi74/Smart-Stage/actions/runs/35519684094).
Reports are retained in
[`verification/release-preview12`](verification/release-preview12/).

An earlier standalone updater run against unchanged preview 11 hit GitHub's
anonymous rate limit on one hosted Apple Silicon runner. Its three other targets
passed; the preview 12 default updater run above passed all four. This was a
network-service limit, not evidence that preview 12 installed incorrectly.

[Preview 11](https://github.com/arizzi74/Smart-Stage/releases/tag/v0.1.0-preview.11)
is source `9e7919547038372adaa8b7a3b028817928df62a0`.
[Candidate native/browser run 35515364477](https://github.com/arizzi74/Smart-Stage/actions/runs/35515364477)
passed shared race/vet and all four native targets. The
[tagged release run 35515606727](https://github.com/arizzi74/Smart-Stage/actions/runs/35515606727)
passed **all 20 jobs**: shared checks, four native builds, publication of 36 assets,
four public downloads/startups, four real-browser checks, both Mac installers and
four actual automatic discovery/download/replacement/restart checks.

Both Macs received real LaunchServices file-open events while running and at
startup, retained original Unicode media paths and existing cue identities,
saved imports across restart, and quit with an unattended import error. No media
was copied and no playback started. Filesystem-identity regression checks cover
actual Unicode/case aliases and retain root/symlink restrictions. Test-only native
event drivers linked to the production bridges dispatched Cocoa/Win32 Escape
from both app and stage targets on all four architectures, observing disabled
stage state and hidden windows. These are native event tests, not physical Dock
mouse gestures, file-picker selections or keyboard delivery tests.

Browser checks against the published binaries verify hidden-file default/toggle,
color persistence and readable remote colors under production CSP, remote Stage
off during actual silent-video playback, Stage on and browser Escape. The real
non-loopback HTTP remote loads the embedded wake-lock code but correctly disables
the option and displays Needs HTTPS. Deterministic browser-API tests cover request,
denial, background release/reacquisition, logout and pending-request races; no
physical phone screen-sleep prevention on HTTP is claimed.

Independent checks of all six ZIPs confirm SHA-256, architecture, one executable
per standalone archive, exact tagged source, clean build metadata and matching
Mac app/standalone core bytes. The downloaded executable hashes agree with the
native icon, installer and actual self-update records. The updater checks retain
saved shows/media/ports, start stopped with stage disabled, and validate refreshed
Mac Dock/icon identity. Interactive update firewall authorization is explicitly
skipped in these CI checks; installer checks separately exercise scoped firewall
rules. Reports are retained in
[`verification/release-preview11`](verification/release-preview11/).

The installer default changed to preview 11 at
`b6556cd204a133b08d04841e1c40c798b9a3a9d3`. Both Macs passed without a version
override in [default-install run 35515883852](https://github.com/arizzi74/Smart-Stage/actions/runs/35515883852).
The public unversioned `main/install.sh` was fetched on 20 September 2026 at
14:15:48 UTC and exactly matched the tested installer SHA-256
`0feaccd7cce0c34dd67610b67985f80ec4ebfee95055e26c7f0457bffb8f6ed0`.
Updated standalone verification defaults also passed real updates on all four
targets in [run 35515883876](https://github.com/arizzi74/Smart-Stage/actions/runs/35515883876).
Local synthetic Chromium checks additionally cover actual mouse drag from Host
files, rejection/guidance for external Finder payloads, hidden-list response
races, compact row sizing and widths 320–1280; their report explicitly excludes
native/physical playback assertions.
The current installer/verification commit also passed shared checks and all four
native/browser targets in [run 35515883967](https://github.com/arizzi74/Smart-Stage/actions/runs/35515883967).
A separate [Mac memory profile run 35514949325](https://github.com/arizzi74/Smart-Stage/actions/runs/35514949325)
passed 1,200-second transition workloads and idle diagnostics on both Macs. That
profile used candidate source `9332bc586cd68278b5fc85159dc1413aacd0dff7`, with the
same native bridge as preview 11, before the shared filesystem-identity fix; it
does not replace exact-release or physical acceptance checks.

[Preview 10](https://github.com/arizzi74/Smart-Stage/releases/tag/v0.1.0-preview.10)
is source `3c8492f036840f64612cef12045bd718a96c9d81`.
[Native/browser run 35512154212](https://github.com/arizzi74/Smart-Stage/actions/runs/35512154212)
passed shared race/vet and all four native build, application, icon and browser
checks. [Tagged run 35512155124](https://github.com/arizzi74/Smart-Stage/actions/runs/35512155124)
passed 16 jobs covering those builds, publication of 36 assets, four fresh ZIP
downloads/startups, four real browser/native checks and both Mac installers.
Its four first automatic-update verification jobs failed: both Windows apps
updated correctly but Unicode/short-path cleanup in the test missed the new
process, Intel Mac updated correctly but the test compared Unicode path spelling
instead of filesystem identity, and Apple Silicon reported an early update
error whose message the original verifier did not retain. These original
results remain under `verification/release-preview10/initial-auto-update/`.

The corrected verifier at `c0ce51559ff7a711511589d15610916e72e7f8ac` compares
filesystem identity, reads Windows paths through the Unicode kernel API,
requires verified process cleanup and records complete initial update status.
All four targets passed
[automatic-update run 35512568301](https://github.com/arizzi74/Smart-Stage/actions/runs/35512568301)
against the unchanged published preview 10 binaries. Each fixture uses the
release's exact source with older version metadata, discovers GitHub releases
through production code and installs automatically without an install API call.
The new executable matches an independent public download, has a new PID and
instance, retains the show/media/ports and starts stopped with stage disabled.
Both Mac checks additionally verify the complete signature, regular activation
policy, matching registered icon and no Terminal launch. Interactive update
firewall authorization is explicitly skipped and recorded; the separate
installer checks still exercise real scoped firewall-rule changes.
The corrected verification source also passed all four native/browser targets
in [run 35512568540](https://github.com/arizzi74/Smart-Stage/actions/runs/35512568540).
All six independent ZIP downloads match their checksums, architectures and
clean source metadata. Reports and scope are retained in
[`verification/release-preview10/`](verification/release-preview10/).

The installer default changed to preview 10 at
`454324a0ceb2169c4be0463418a0ba0d7c4dee20`.
[Default-install run 35512624089](https://github.com/arizzi74/Smart-Stage/actions/runs/35512624089)
passed on Apple Silicon and Intel without a release override, including the
installed bytes, registered icon/Dock identity, Terminal-free launch, graceful
Quit, quarantine handling and real scoped firewall-rule checks. The unversioned
public `main/install.sh` URL was separately fetched without a cache-busting query
on 20 September 2026 at 13:08:40 UTC. It matched the checked installer, selected
preview 10 and had SHA-256
`20bd4a2023d8c7e76e9130db27e942ba0070fb181934331a2111ddae352b7cbc`.
The default installer and public-bootstrap reports retain these observations.

Preview 9, source `d0d69d93349f2ffbf4151b3d7dddea54ba0a330d`, passed its
native builds, application checks, public downloads, browser checks and Mac
installers, but all four real automatic-update checks failed before replacement
in [run 35511624437](https://github.com/arizzi74/Smart-Stage/actions/runs/35511624437).
Its validator incorrectly expected linker flags in Go build information, which
`-trimpath` intentionally omits. The downloaded executables themselves carried
the correct tagged module version and clean source metadata. The Mac installer
default remained preview 8. Failed reports and independently verified archive
metadata are retained in
[`verification/release-preview9/`](verification/release-preview9/).
Preview 10 validates the tagged module metadata and requires the new process to
confirm its runtime version before deleting the rollback copy. A real tagged
build regression and a wrong-runtime-version rollback subprocess test cover the
correction.

[Preview 8](https://github.com/arizzi74/Smart-Stage/releases/tag/v0.1.0-preview.8)
is source `00f0c659dc01fc94432b4394e703e6b68f2a53b0`.
[Native/browser run 35508597483](https://github.com/arizzi74/Smart-Stage/actions/runs/35508597483)
passed shared race/vet and all four native build, application, icon and browser
checks. Both Mac checks launched the app through Finder and independently
queried the core process through `NSRunningApplication`: the expected bundle
identity and regular activation policy were observed, and the registered icon
and bundled ICNS rendered to identical 128-pixel RGBA images (mean absolute
channel difference 0). The checks also observed no Terminal or controlling TTY,
stdout/stderr redirected to the app log, Admin reopen with the same core PID,
and standard Quit returning exit code 0 with the process and both HTTP listeners
closed.

This is evidence of Dock eligibility and matching registered artwork. It does
not capture the Dock's displayed pixels or synthesize a Dock-menu click or
Command-Q. The standard Quit AppleEvent exercises the same application
termination handler and its deferred native/Go cleanup. The user's report that
preview 7 now works, followed by the missing-icon complaint, remains a positive
operational observation rather than a completed physical acceptance matrix.
The [physical procedure](macos-physical-test.md) now targets preview 10.

[Tagged run 35508890135](https://github.com/arizzi74/Smart-Stage/actions/runs/35508890135)
completed all 16 jobs successfully: shared race/vet, four native builds and
application/icon checks, publication of 36 assets, four fresh ZIP downloads and
startup checks, four real browser/native control checks, and both published Mac
app installers. The installed Mac apps repeat the runtime icon, regular-policy,
reopen and graceful Quit checks, alongside quarantine, replacement and scoped
firewall-rule preservation checks. Independent downloads of all four portable
ZIPs and both Mac app ZIPs matched SHA-256 checksums, architecture and clean
source metadata. The app cores match the standalone executable bytes. Native
icon reports on both architectures observed the expected application name and
bundle identity, mean pixel difference 0 and standard Quit exit code 0. Evidence
and scope are retained in
[`verification/release-preview8/`](verification/release-preview8/).

The installer default changed to preview 8 at
`1c42f555ec6dd5a8de7a00fea7f228d05bb5e725`.
[Default-install run 35509117225](https://github.com/arizzi74/Smart-Stage/actions/runs/35509117225)
passed on Apple Silicon and Intel using that immutable installer source without
a release override. Separately, the unversioned public `main/install.sh` URL
was fetched without a cache-busting query on 20 September 2026 at 11:54:54 UTC;
its bytes matched the checked source, selected preview 8 and had SHA-256
`764bc7eaba66f7f2500528934cebcf84d8c33e997f48eacffd68bb73110d6ff4`.
The `installer-default-*.json` and `public-bootstrap-verification.json` records
separate native installation evidence from the mutable public entry-point check.

[Preview 7](https://github.com/arizzi74/Smart-Stage/releases/tag/v0.1.0-preview.7)
is source `7ca8c0685ed237849406fbf2371d44a9c500ce8d`.
[Tagged run 35503933513](https://github.com/arizzi74/Smart-Stage/actions/runs/35503933513)
completed all 16 jobs successfully: shared race/vet, four native builds and
application/icon checks, publication of 36 assets, four fresh ZIP downloads and
startup checks, four real browser/native control checks, and both published Mac
app installers. Each Mac installer report records 54 true checks, including
the no-Terminal lifecycle and real firewall-rule changes described below.
All six independently downloaded ZIPs match their checksums; their executable
architecture, Go 1.26.5 build metadata and clean source revision match the tag.
The Mac app cores match the standalone executable bytes and retain the source
icon. Reports and scope: [`verification/release-preview7/`](verification/release-preview7/).

The installer default was switched to preview 7 at `f6ae30f`.
[Default-install run 35504365951](https://github.com/arizzi74/Smart-Stage/actions/runs/35504365951)
passed on both Mac architectures at verification source `84337bd`. Native CI
fetches the immutable published installer source and checks its exact bytes;
the unversioned public `main/install.sh` entry point was checked separately and
matched SHA-256 `0970a14512627aab1cef624274ec41df9f57255edbf724dc3aac1f0c7079d409`.
This separates reproducible native execution from mutable-branch/CDN timing.
The `installer-default-*.json` and `public-bootstrap-verification.json` records
retain both observations.

The Mac menu bar implementation and all four native/browser targets passed
[run 35503710100](https://github.com/arizzi74/Smart-Stage/actions/runs/35503710100)
at source `c39a11e45a2eefe7f75ef2a19f6b24809a2b516a`. Both Mac checks launched
the app through Finder without starting Terminal, verified no controlling TTY,
observed stdout/stderr in the log file, reopened Admin with the same core PID,
and sent a standard Quit event that closed the process and both HTTP ports.

The firewall installer at source `7ca8c0685ed237849406fbf2371d44a9c500ce8d`
passed [run 35503879234](https://github.com/arizzi74/Smart-Stage/actions/runs/35503879234)
on both Mac architectures, using the published preview 6 app archives. Each
report records 45 true checks, including real blocked-to-permitted firewall
rule transitions for the core and bundle, unchanged global and unrelated app
rules, cancellation recovery, and skipping elevation for an identical already
allowed installation. The four global firewall settings were preserved; the
hosted runners started with the firewall disabled. AppleScript command building
and quoting ran normally, with only interactive elevation replaced by native
passwordless sudo on the CI runner. These checks establish rule changes, not
password-dialog interaction or physical packet filtering. Reports are retained
under [`verification/release-preview7/`](verification/release-preview7/).

The Mac app installer at source `24777c368067d026379693b1ea16fdd8ed41924b` passed
[run 35501797274](https://github.com/arizzi74/Smart-Stage/actions/runs/35501797274)
on both native Mac architectures (macOS 15.7.9). Published installer bytes and
preview 6 app archives matched their checksums. Tests injected real quarantine
attributes before the normal per-app cleanup and verified that unrelated files,
other attributes and saved configuration stayed intact. Corrupt downloads,
unrelated/symlink destinations and running-app replacement were refused. Failed
replacement and an interrupted backup rename restored the original app. The
installer opened the icon-bearing app through Finder/Terminal, and the exact
installed core served Admin only on loopback. Reports and scope:
[`verification/macos-app-install/`](verification/macos-app-install/).
The app binaries remain the already-published preview 6 builds; this adds an
installation path and does not provide Apple notarization.

[Preview 6](https://github.com/arizzi74/Smart-Stage/releases/tag/v0.1.0-preview.6)
is source `4aa3529fb9695d7b9da870dae548a5400acb7758`.
[Native/browser run 35500115900](https://github.com/arizzi74/Smart-Stage/actions/runs/35500115900)
passed on all four targets, including extracted single-file ZIP startup,
automatic system-browser dispatch, local Admin bootstrap, remote link/QR display,
numeric URL pairing, fragment removal, LAN-to-Admin rejection and real native
playback controls. Shared race/vet, native import/media/HTTP checks, Windows icon
extraction and both Finder launch paths also passed.

[Tagged run 35500115581](https://github.com/arizzi74/Smart-Stage/actions/runs/35500115581)
repeated the native checks for the release-version binaries and published 36
assets. Freshly downloaded ZIPs passed checksum/extraction/startup and automatic
browser dispatch on all four target runners. The same published binaries also
passed all four real Admin/Command browser jobs, including native PLAY/STOP and
natural completion over SSE. The entire tagged workflow completed successfully.
Independently downloaded primary
ZIPs each contained exactly one executable with 0755 permissions, the expected
native architecture, Go 1.26.5 and a clean matching source revision. Both optional
Mac app ZIPs contain the same core executable bytes and the expected icons.
Retained reports: [`verification/release-preview6/`](verification/release-preview6/).

The QR API's PNGs were decoded back to their exact fragment URLs in Go tests.
The separate synthetic Chromium check covered responsive layouts, LAN link
refresh, clipboard fallback, cookie resumption, invalid-link recovery, same-tab
token navigation and STOP/reconnect behavior. Camera scanning and physical
phone/Wi-Fi compatibility remain unverified. Playback code is unchanged from
preview 4; its two-hour/resource evidence below has not been rerun for preview 6.

[Preview 5](https://github.com/arizzi74/Smart-Stage/releases/tag/v0.1.0-preview.5)
is source `9e72b4cc614f675dd7e52fe863d7973f5fb3fb65`. Its packaging changes passed
[native run 35492226235](https://github.com/arizzi74/Smart-Stage/actions/runs/35492226235)
on all four targets, including shared race/vet, native imports/media/HTTP checks
and the new icon verification. Windows Shell extracted large and small icons;
all nine embedded image sizes matched the original ICO bytes. Both optional Mac
app archives passed native ICNS decoding and strict ad-hoc signature checks,
contained the exact standalone executable bytes and started through Finder in
Terminal from a directory containing spaces, an apostrophe and Unicode. The
test matched the HTTP listener to the bundled executable's kernel-reported path.

[Tagged run 35492382186](https://github.com/arizzi74/Smart-Stage/actions/runs/35492382186)
repeated those checks for the release-version binaries, published 36 assets and
passed version-selected curl/irm installation and actual Admin/Command browser
checks on all four targets. Independent downloads of all four executables and
both Mac app archives passed SHA-256 checks; binary architecture, Go version,
module release, clean VCS revision, bundled executable/icon identity and archive
executable permissions were also verified. The native icon records refer to
the same published file hashes. Retained reports:
[`verification/release-preview5/`](verification/release-preview5/).

After the installer defaults changed at `1fc541f`,
[installer run 35492612056](https://github.com/arizzi74/Smart-Stage/actions/runs/35492612056)
and [browser run 35492612023](https://github.com/arizzi74/Smart-Stage/actions/runs/35492612023)
passed on all four targets without a version override. Built-in Windows
PowerShell 5.1 additionally installed and replaced the preview 5 executable in
the default user directory on both architectures, served Command, retained the
published hash and left one user PATH entry. The browser and PowerShell records
are retained in the same verification directory. Public raw installer URLs
were checked to select `v0.1.0-preview.5`.

The icon and optional launcher are packaging changes. Playback code is unchanged
from preview 4; the longer memory/audio/display measurements below remain
evidence for their explicitly named preview 4 binaries, not a new preview 5 soak
or physical/clean-machine acceptance.

[Preview 4](https://github.com/arizzi74/Smart-Stage/releases/tag/v0.1.0-preview.4),
source `505a1e495075dcc01abe6d7367d3b57d3f8e60a9`, passed
[tag run 35479742963](https://github.com/arizzi74/Smart-Stage/actions/runs/35479742963):
shared Go race/vet checks, four native builds/import audits/media checks,
HTTP/native application checks and release publication, followed by curl/irm
installation and real browser checks on all four targets. The browser tests
use the same workflow and coverage described below, against the published
preview 4 executables. Runtime output reports `v0.1.0-preview.4 (505a1e495075)`.
Browser result JSONs are retained alongside the download verification below;
their full screenshots remain in this run's `browser-native-*` Actions artifacts.

Downloaded files in `dist/releases/v0.1.0-preview.4/` passed checksum, architecture,
Go/module-version and clean-source-commit checks. The exact sizes, hashes and
embedded build information are retained in
[`verification/release-preview4/download-verification.json`](verification/release-preview4/download-verification.json).
The one-command installers defaulted to preview 4 at that release. The source's completed
20-minute memory profile and completed four-target two-hour soak are described in
[resource results](soak-results.md); captured native virtual pixels and the
Windows ARM64 setup-screen limitation are in [display results](native-display-results.md).

After the default changed, [installer run 35480086360](https://github.com/arizzi74/Smart-Stage/actions/runs/35480086360)
and [browser run 35480086365](https://github.com/arizzi74/Smart-Stage/actions/runs/35480086365)
passed on all four targets at installer/test commit `a95a902`, without setting a
version override. Public raw installer URLs were also checked to serve preview 4.

[Installer run 35484067090](https://github.com/arizzi74/Smart-Stage/actions/runs/35484067090)
at test commit `214e15e` additionally passed the exact `irm | iex` command under
built-in **Windows PowerShell 5.1** on AMD64 and ARM64. Both reported Desktop
edition: `5.1.26100.33296` on AMD64 and `5.1.26100.9457` on ARM64.
No version or install-directory override was
set: the executable was installed at `%LOCALAPPDATA%\SmartStage\bin\smartstage.exe`,
reported preview 4/source `505a1e495075` in the correct native architecture and
served the Command page. A second installation exercised atomic replacement,
retained the expected published checksum, left exactly one user PATH entry and
removed temporary installer directories. PowerShell 7 and both Mac curl checks
also passed in that run. These hosted machines still contain development tools;
the result is installer compatibility evidence, not clean-machine acceptance.
Raw reports: [`verification/install-powershell51-214e15e/`](verification/install-powershell51-214e15e/).

[Windows audio run 35482038438](https://github.com/arizzi74/Smart-Stage/actions/runs/35482038438)
adds actual native audio-renderer event checks on both Windows architectures:
all four cues and 120 seconds of transitions passed against published preview 4,
using a signed virtual endpoint on disposable runners. A subsequent endpoint
meter check observed six signal/STOP/replay cycles per architecture but failed
its isolation assertion on the shared virtual cable. [Audio results](windows-audio-results.md)
retain the exact setup, raw samples, session diagnostics and pre-reboot limitation.
The stock-runner release/browser coverage below remains unchanged.

Earlier evidence follows, retained with its own source and release identity.

[Preview 3](https://github.com/arizzi74/Smart-Stage/releases/tag/v0.1.0-preview.3),
commit `d70b3e2`, passed [tag run 35471043955](https://github.com/arizzi74/Smart-Stage/actions/runs/35471043955):
Go race/vet checks, all four native builds/import audits/media checks, real
application HTTP/native checks including shutdown during validation, release
publication, then curl/irm installation and HTTP startup on all four platforms.
Downloaded executable checksums, architecture headers, module version and VCS
commit were independently verified in `dist/releases/v0.1.0-preview.3/`.
Runtime version/commit output is also recorded by the four installer jobs.
Runner output availability and
coverage match the table below.

[Default installer run 35471309014](https://github.com/arizzi74/Smart-Stage/actions/runs/35471309014)
passed the actual `curl | sh` / `irm | iex` installation, version and HTTP startup
checks on all four runners. Hosted runners contain development tools; these
checks are not clean-machine evidence.

| Target | Runner environment / output availability | Actual application smoke coverage |
| --- | --- | --- |
| macOS ARM64 | macOS 15.7.9 (24G830); Apple virtual and Null Audio endpoints; one 1024×768 virtual display | Four cues configured/reordered, all four natively played/stopped, restart restores show while stopped/stage-disabled |
| macOS AMD64 | macOS 15.7.9 (24G830); Null Audio endpoint; one 1920×1080 virtual display | Same four-cue playback/STOP and restart checks |
| Windows AMD64 | `windows-2025` hosted runner; **no audio endpoints**; 1024×768 Hyper-V display | Four cues configured/reordered; silent video natively played/stopped; restart checked. Audio-renderer playback was skipped, not verified. |
| Windows ARM64 | `windows-11-arm` hosted runner; **no audio endpoints**; 1024×768 Hyper-V display | Same silent-video application checks; audio-renderer playback skipped. |

All targets natively inspected WAV, MP3, 1080p H.264/AAC MP4 and silent H.264 MP4,
and rejected damaged media. Harness tests additionally rejected unavailable
audio/display IDs without reporting playing, checked native natural completion
and reported persistent stage-enabled state. Native status is not
evidence of physically black pixels or routed sound. Mac ARM64 selected the
non-default Null endpoint; this is native routing to a virtual device only.

[Windows capability run 35473613211](https://github.com/arizzi74/Smart-Stage/actions/runs/35473613211)
clarifies the audio limitation on both runner architectures. `Audiosrv` and
`AudioEndpointBuilder` were **Running**, startup mode **Auto**, exit code 0.
`Win32_SoundDevice` and the Media/AudioEndpoint PnP lists were empty. On the same
machines, the installed preview 3 executable reported zero audio endpoints and
passed silent-video playback/STOP plus restart checks. No service/device settings
were changed and no audio driver was installed. These runners lack an installed
sound device; this is not evidence of successful Windows audio-renderer playback.
Recorded OSes: Windows Server 2025 Datacenter build 26100 on AMD64 and Windows 11
Enterprise build 26200 on ARM64. The `windows-audio-amd64`/`windows-audio-arm64`
artifacts contain the capability and application reports; local copies are in
`dist/ci-evidence/windows-audio-502f759/`.

Toolchains: Go 1.26.5; Macs used Xcode 16.4 (16F6), Apple Clang 17.0.0
(clang-1700.0.13.5), SDK 15.5, deployment target 12.0. Windows used LLVM-MinGW
20260908 UCRT / Clang 23.1.1. Full toolchain/import, native harness and application
smoke records accompany the published preview 3 executables.

Local development: Ubuntu 22.04.5 ARM64; Windows cross-builds also succeed.
PE audits found only OS libraries (19 AMD64 imports, 18 ARM64 imports).
Mac `otool -L` audits likewise allow only OS frameworks/libraries. Compiler
support is linked into Windows executables. Audits cannot prove every eventual
OS/plugin load: clean-machine testing remains mandatory.

`go test -race ./...` and `go vet ./...` pass on Linux ARM64. Coverage includes
generation cancellation, epochs, duplicate/conflicting IDs, multiple controllers,
revision conflicts, active-source protection, persistence/corruption/backup/lock,
canonical roots, roles, CSRF/Origin/Host, malformed bodies, path redaction,
overload-independent STOP and authoritative SSE reconnects. New coverage checks
the TCP cap and shutdown, IPv4 link-local discovery, actual listing truncation,
rejection of oversized saves without losing the show/backup, invalid stored
labels and refusal to start an unsupported/no-cgo backend.

Chromium browser checks use a **synthetic HTTP fixture**, separate from native
tests. They passed at widths 320/390/768/844/1280: pairing, four wrapped labels,
escaping, visible STOP, STOP during pending PLAY, failed offline STOP,
server-authoritative highlighting, reconnect without replay, gap refresh and
Admin layout. Screenshots/results: `dist/browser-checks/`.

An additional [real browser run 35472402760](https://github.com/arizzi74/Smart-Stage/actions/runs/35472402760)
passed on all four targets against the **published preview 3 executables**.
Test source: `983cdef`; application source: `d70b3e2`. Playwright 1.63.0 and
Chromium 153.0.8010.12 opened separate Admin/Command sessions at an actual
non-loopback host IPv4 address over plain HTTP (`isSecureContext === false`).
Admin selected four real host files, saved four labels/reordered cue IDs and
selected native outputs. Command displayed the saved order, sent one PLAY per
tap, and received actual native playing/STOP/natural-completion state. The test
checked Command path redaction/access restrictions, no media transfer/elements,
and visible STOP at 390×844. Admin was exercised at 1280×900.

Both Macs natively played/stopped all four cues. Both Windows runners played
silent video, then requested audio and verified a visible missing-output error
with STOP recovery. Windows audio playback was not verified. Node versions were
22.23.2 on both Macs/Windows AMD64 and 24.21.0 on Windows ARM64; Node ran in each
runner's native architecture. The browser ran on the host, so this is not a
physical phone/Wi-Fi test. These screenshots show browser UI, not native output
pixels. Local evidence: `dist/ci-evidence/browser-983cdef/`; each job also exposes
its `browser-native-<os>-<arch>` artifact with result JSON and screenshots.

[Repeat/reporting run 35472755329](https://github.com/arizzi74/Smart-Stage/actions/runs/35472755329)
at test commit `ead78c6` passed Go race/vet and all four native jobs. Main CI now
includes ten seconds of repeated native PLAY/replacement/STOP before the saved
show restart check. Downloaded reports contain completed runs of 10.13–10.59
seconds, 19/20 cycles on Mac AMD64/ARM64 and 24/26 cycles on Windows AMD64/ARM64,
with initial/final resident-memory samples and Windows handle counts. This is
a short regression check, not long-running stability proof. The test script
now checkpoints incomplete reports and prints resource samples every minute;
it retains evidence if a future repeat loop fails or is interrupted. Neither
already-running two-hour job uses this later reporting change.

Native [captured-pixel observations](native-display-results.md) at renderer-fix
source `505a1e4` passed video/restart/STOP/end checks on both Mac virtual
desktops and Windows AMD64. A small Mac OS indicator remains visible. Windows
ARM64 captured Windows first-run setup and failed the visual assertions. These
results add virtual-pixel evidence without establishing physical outputs or latency.

## Reproduce

```sh
go test -race ./...
go vet ./...
bash scripts/build.sh darwin arm64
bash scripts/build.sh darwin amd64
bash scripts/build.sh windows amd64
bash scripts/build.sh windows arm64
python3 scripts/native-smoke.py dist/native-harness-darwin-arm64
python3 scripts/application-smoke.py dist/smartstage-darwin-arm64
NODE_PATH=/path/to/playwright/node_modules node scripts/browser-smoke.cjs
npm ci --prefix scripts/browser --ignore-scripts --no-audit --no-fund
node scripts/browser/node_modules/playwright/cli.js install chromium
node scripts/browser-native-smoke.cjs dist/smartstage-darwin-arm64
```

For repeated native transitions, add a duration in seconds to
`scripts/application-smoke.py`, for example
`python3 scripts/application-smoke.py dist/smartstage-darwin-arm64 7200`.
The adjacent `.http-smoke.json` records requested/elapsed time, completed cycles
and resource samples; current scripts mark the repeat loop `completed` only
after its full duration. Check the process/workflow result and subsequent
restart result too. A partial report or ten-second CI run cannot establish the
two-hour requirement.

The harness natural-end check now waits for the native `ended` event with a
30-second bound and records observed event times. In earlier
[run 35479026373](https://github.com/arizzi74/Smart-Stage/actions/runs/35479026373),
the Windows AMD64 harness exited at its fixed six-second process deadline while
the last playback position was only 2.60/3.00 seconds; that run failed its end
assertion. [Run 35479868178](https://github.com/arizzi74/Smart-Stage/actions/runs/35479868178)
at test source `4305547` passed the revised check on all four targets, with
observed end events 3.42–4.25 seconds after process start. It retains the required
end/stage-enabled assertions and does not change application code. Raw records
are in [`verification/native-smoke-4305547/`](verification/native-smoke-4305547/).
These process/event observations are not physical cue-start or STOP latency.

Use matching OS runners normally. Windows Linux cross-builds are additional
compile/import checks. Go/native SDKs/Python/Playwright are development-only.
`DEBUG=1` retains symbols; `VERSION=...` and Git commit identify the build.
`scripts/audit-dependencies.py` saves and checks PE imports/`otool -L` output.
SHA-256 files describe executable bytes after Mac ad-hoc signing.

## Remaining acceptance work

These are **unverified**, not assumed passed:

- Clean Windows 11 AMD64/ARM64 and both Mac architectures without Go, compilers,
  developer SDKs, players, extra runtimes or application libraries.
- Physical non-default audio output for audio and video soundtracks; second
  display; extended/mirrored layouts, negative coordinates, mixed DPI/rotation.
- Actual silence/black pixels during loading/STOP/end/error/replacement. No
  physical STOP latency (target 200 ms server-to-silence/black) or controller
  latency (target 500 ms tap-to-stopped) has been measured. Bluetooth buffering
  and hard real-time behavior are not guaranteed.
- Audio/display unplug/replug, system-default changes during playback, no
  fallback, no visible window relocation and explicit re-selection on return.
- Actual phones/tablets on a LAN; sleeping/reconnecting or slow controllers;
  validation/filesystem work under event conditions; inaccessible/protected
  folders and missing drives.
- Physical two-hour A/V stability, including drift and resource behavior on
  event hardware. [Preview 4 soak 35478342253](https://github.com/arizzi74/Smart-Stage/actions/runs/35478342253)
  completed all four native transition/STOP loops for at least 7,200 seconds,
  with 121 resource samples and successful restart checks at exact source
  `505a1e4`. [Resource analysis](soak-results.md) records substantially reduced
  Mac RSS trends (+0.34/+1.08 MiB/hour after minute 15 on AMD64/ARM64), together
  with the heap/idle evidence supporting the renderer fix. Windows memory and
  handle traces fluctuate with positive fitted trends; the stock runners had
  no audio endpoints. All earlier runs retain their own source identity and
  evidence. These observations do not establish physical A/V drift, routed
  sound, a two-hour Windows audio workload or leak-free behavior in every case.
- Production signing/notarization and the bare-executable permission workflow.

Windows 11 is the intended validation baseline. Mac deployment target 12.0 is
not a physically established minimum; CI ran macOS 15.7.9. Do not infer support
for every older OS revision. Mac binaries are ad-hoc signed, not Developer ID
signed/notarized. Windows binaries are not Authenticode signed. Standard OS
prompts can appear; use documented per-app approval, never disable OS security
globally. If protected-folder/local-network permissions need bundle metadata on
real machines, record that constraint before claiming bare-executable support.

## Event preparation

Rehearse exact files and outputs. Use extended desktop for independent stage
projection. Check physical blackout and a reachable STOP control. Verify trusted
LAN reachability, guest-network isolation, firewall and local-network permissions;
do not configure internet port forwarding. Prepare power, notifications, locks,
forced sleep and display arrangement. Native power assertions cannot suppress
OS dialogs/forced sleep. Keep a recovery procedure: application crash, OS failure,
disconnected projector or power loss can expose the desktop. Quit closes stage.
