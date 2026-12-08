# Smart Stage implementation status

The desktop application and Linux gateway are released as **Smart Stage 2.1.10**.
The release channel is separate from test
coverage: physical acceptance remains incomplete as documented below.

Repository: https://github.com/arizzi74/Smart-Stage
Release: https://github.com/arizzi74/Smart-Stage/releases/tag/v2.1.10

## Implemented

- Remote section pages track horizontal touch motion continuously and reveal
  adjacent sections, then settle with a short animation. Partial/cancelled
  gestures return to the selected section; vertical scrolling, live cue state,
  reduced motion and emergency controls are preserved. Preloaded pages share a
  bounded viewport and each retains its own vertical scroll position. Switching
  away from a long section does not carry its offset into shorter sections.
  Header and seek controls remain outside the page scrollers; portrait and
  landscape sizing uses CSS viewport units without waiting for a resize event.
- Admin **Sort Playlist** opens a compact names-only dialog for pointer dragging
  whole sections and cues within/across sections. Save applies one guarded
  transaction; Cancel discards the draft. Metadata and native playback remain
  independent. The lazy sorter module/styles are served only by local Admin.
- Playlist sections have saved names, order and collapsed state. Admin can create,
  rename, reorder or remove sections and move cues between them without changing
  native source identities. Removing a section moves its cues to another section;
  media stays in place. The remote has named tabs below the transport ribbon,
  keyboard navigation and horizontal touch swipes with cue-click suppression.
  Legacy shows migrate to Main; playlist files retain and remap section metadata.

- Audio cues have saved **Do not stop video** and **Mix audio** options. The first
  preserves the exact video decoder/timeline and keeps its soundtrack muted for
  that video's lifetime. Mixing retains existing audio/video sources and sound.
  Every selected cue has independent transport identity, pause/resume, progress
  and track volume; STOP clears the complete foreground mix. Both flags round-trip
  through current configuration and exported playlist files, defaulting off for
  older shows. Admin exposes them only for audio cues, with EN/IT labels.

- Update checks read the public website manifest without a GitHub account or
  token. The updater contacts GitHub for official archives/checksums only when
  installing a newer eligible version. Website errors never fall back to the
  GitHub API. Release automation refreshes and anonymously verifies the manifest
  through protected main before testing actual automatic updates. Builds use
  Go 1.26.11.

- Cloudflare Quick Tunnels provide an account-free remote mode, default on
  supported hosts without configured gateway settings. Saved gateway and LAN
  selections are retained; switching modes preserves gateway URL/token. A
  pinned official native helper is downloaded, checksum-verified and run in
  the background with isolated configuration. Windows ARM64 has no native
  helper in the pinned distribution and the option is disabled. The tunnel
  forwards only a separate loopback command listener. Its paired WebSocket
  status stream checks origin/session/CSRF and closes with the helper on mode
  change or Quit. Admin stays local and existing gateway/LAN SSE remains usable.
  Automatic transport selection bounds failed QUIC retries so HTTP/2 fallback
  can run before the startup guard expires. A safe connection-timeout notice persists during
  automatic retries and clears on connection or an explicit reconnect. TLS
  verification remains enabled; the network must allow tunnel traffic on 7844.

- Audio/video cues have saved centered track-volume sliders in Admin. The remote
  has a speaker/master slider at the top, starting at 75% per launch. Live level
  changes scale native foreground, background and crossfade audio independently
  of playback position, pause/seek intent and transition envelopes. Track levels
  round-trip through playlist files and older shows default to the centered level,
  displayed as 0% adjustment. Track readouts show negative/positive percentages
  relative to that level; saved native gains remain unchanged. Track mouse/touch saves wait
  for release, including stationary held drags and release outside the range.
  Native range dragging uses no explicit DOM pointer capture; pointer aborts clear
  native tracking. Keyboard adjustments save on key release, with a short fallback
  for assistive input without a pointer/key gesture. Unchanged levels are skipped,
  and active saves retain the latest released adjustment. Remote master
  requests use a 200ms trailing debounce, release flushing and one latest pending
  value, with no successful state GET blocking the next change. A revision-scoped
  volume acknowledgement keeps delayed state updates from snapping the slider
  backward. The existing gateway PLAY route carries master control with normal
  pairing/CSRF guards.

- Compact Admin header, title and navigation; empty notices reserve no space.
  The original 256px remote QR sits beside connection instructions at the top of
  its panel and fits without scrolling in tested desktop windows down to 900 ×
  600 in both English and Italian. Narrow Admin uses a single column with the QR
  before the URL; the phone remote layout stays unchanged. Known duplicate
  connected text is suppressed while diagnostics remain visible.
- Audio/video cues pause on a second press and resume on the next, preserving
  the native source, position, selected cue and paused video frame. STOP returns
  to the background. The bottom seek bar appears in Admin and remote, previews
  time in a large centered fade overlay during touch/mouse/keyboard gestures,
  then sends one guarded seek on release. Seeking while paused remains paused.
  Native transport revisions reject stale events and commands, with STOP priority.
  Images retain their toggle behavior and preserve independent music; clearing
  an image stops a covered foreground video so it cannot reappear. Background
  selector buttons toggle a session override and restore the default/black when
  deselected, preserving independent music. The legacy music-toggle setting
  stays in saved files for compatibility but no longer changes cue behavior.
- Audio and video/image fading have independent switches and durations, each
  initially disabled with a one-second duration (0.1–30 seconds). Audio includes
  video soundtracks; visual fading controls only the picture. Legacy shared fade
  settings migrate to both groups, with explicit new values taking precedence. First
  playback from silence/black is immediate; replacements crossfade and clearing
  a visual returns to its background or fades to black. Mac retains bounded
  native layers; Windows blends live EVR readbacks in a bounded temporary
  overlay, with an explicit fallback when readback is unavailable. Media needed
  by both fades stays alive until both finish. Stage off cancels visual
  transitions immediately; Escape and hard Stop cancel both fade groups.
  English/Italian controls retain each duration independently in saved settings
  and version-1 playlist files.
- Admin drains validation refreshes that overlap a final ready event, preserving
  focused edits and unsaved Stage settings. Saving an unchanged background
  reuses ready validation only after a fresh allowed-file lookup and matching
  size/modification time; changed files are inspected again, and failures include
  their original diagnostic.
- Stage drafts retain their selections across unrelated playlist edits, reject
  stale snapshots and detect conflicting settings/source changes. Admin offers
  explicit draft recovery without restarting the app.
- Save/load versioned `.smartstage.json` playlist files from Admin with native
  Mac/Windows Save/Open dialogs or browser download/upload. Files preserve cue
  order, labels, colors, hidden/background flags and stage/sound settings while
  keeping media at its original paths. Machine outputs, credentials, language
  preferences and validation caches remain local. Loading confirms replacement,
  requires stopped playback and Stage off, validates paths, retains the current
  playlist on failure/conflict and revalidates the loaded cues without autoplay.
  English and Italian controls, cancellation and unsaved-draft guards are covered.
- Gateway URL-only edits retain the saved registration token when its field is
  blank, including hostname changes. First-time setup still requires a token;
  entering a new one replaces it. English and Italian Admin guidance explains
  this behavior. The existing deployed v1.1.2 gateway remains compatible.
- Security maintenance for findings 2–4: authenticated gateway STOP admission,
  separate bounded body-reading capacity, public pairing that remains available
  to correct high-entropy keys after invalid guesses, and Go 1.26.8 builds.
  Source and all six executable vulnerability scans now gate publication.
  The deployed gateway now uses a dedicated HTTPS hostname, removing its
  same-origin access to the co-hosted website. Isolation between mutually
  untrusted gateway endpoints remains outside the current design.
- English and Italian Admin, native Mac/Windows menus and dialogs, and remote
  controls. Admin defaults to the system language and saves an optional manual
  choice separately from show data; the remote follows its own browser language.
  Language changes preserve drafts and playback, and existing gateways remain
  compatible. The bilingual website has localized animated tutorials in feature
  cards 01–03, with pause controls and reduced-motion support.
- Static Linux AMD64/ARM64 public gateway, authenticated outbound WSS relay,
  strict remote-only routes, isolated pairing sessions, bounded HTTP/SSE relay
  and automatic desktop reconnection. Gateway and Cloudflare modes close direct
  LAN access. Admin URL/token setup and public link/QR are local.
- Interactive one-command Linux installer enumerates suitable nginx HTTPS
  virtual hosts, adds `/smartstage`, or offers Caddy; validates and backs up
  proxy configuration and installs an unprivileged systemd service.
- Explicit Local LAN selection reserves stopped playback, persists the choice,
  restarts the native app and configures its scoped firewall rule. Cloudflare/gateway
  installation/updates leave incoming rules unchanged.

- Compiled-in AVFoundation/AppKit/Core Audio backend on macOS and Media
  Foundation/EVR/Win32 backend on Windows; real native harness and media fixtures.
- Routed foreground audio/video playback with independent stage visibility and
  image cues, looping image/video backgrounds, optional background sound,
  bounded native audio crossfades, output enumeration, hotplug handling,
  emergency Escape and power assertions. The Windows stage uses an owned transparent 32-bit color cursor, refreshes it immediately
  when enabled and during playback, and restores the pointer outside the stage
  or when disabled. Mac stage cursor handling is unchanged.
- Saved background selection and session background cue buttons, hidden remote
  buttons, configurable fades (default duration one second, initially disabled),
  and audio/video pause/resume that keeps an independent image displayed.
  STOP returns to the background; emergency Escape stops everything and hides
  the stage.
- Go coordinator with generations, stop epochs, latest-only native/load mailboxes,
  bounded request idempotency and SSE subscribers. Atomic per-user persistence,
  backup, corruption diagnostics and native process lock.
- Embedded responsive Admin/Command pages, native media selection/inspection,
  cue CRUD/labels/order/revisions, separate output controls and stage enablement.
- Localhost-only Admin with dedicated Mac and Windows app windows, or a
  system-browser launch for standalone Mac, and a local session;
  separate LAN remote listener with an eight-digit per-launch token in its URL,
  Admin QR code/address selection, session/CSRF/Origin/Host enforcement and
  command-role path redaction.
- Reproducible matching-OS builds, import audits, checksums, release automation,
  four portable ZIP downloads containing one executable each, and operating/API/
  architecture documentation. The Mac curl installer verifies and installs
  the icon-bearing app bundle and removes quarantine only from that app. The
  Windows irm installer detects native ARM64/AMD64, checks the archive, installs
  per user with Desktop/Start menu shortcuts, and checks Microsoft WebView2.
- Embedded Windows executable icons and optional Mac Finder apps with the same
  artwork; Finder starts the bundled executable without Terminal and opens local
  Admin. The Mac app has a visible Dock icon and standard application menu with
  Quit (Command-Q); its status menu also provides Admin, log access and graceful
  Quit. Windows uses the GUI subsystem, retained taskbar window, tray menu,
  original-file Explorer drops, native chooser, and graceful Quit. Its embedded
  Microsoft loader uses the separately serviced Evergreen WebView2 runtime.
- Automatic startup updates from the published GitHub releases, with matching
  architecture, checksum and native executable validation. Installation reserves
  playback, preserves the saved show, restarts without autoplay and rolls back
  failed startup. Periodic checks defer installation until the next launch;
  Admin also offers an update action while playback and stage output are stopped.
  A prominent notice shows startup checking, installation and restart progress
  while keeping STOP accessible.

- Admin omits the Host files browser. Finder/Dock and Explorer drops, plus
  Choose Media, append original file references
  atomically without copying or autoplay, respecting configured media roots.
  Filesystem identity handles actual Unicode/case aliases without broadening roots.
- Remote connection settings start collapsed while the link, QR and status stay
  visible. Local LAN save guidance explains firewall access; Cloudflare and gateway
  require no inbound firewall authorization. Browser-only hosts without
  a native chooser retain a compact, collapsed absolute-path import form.
- Compact remote Stage/Disconnect controls, Escape stop-and-close behavior in
  native app/stage and connected browser pages, and persisted per-cue colors.
- Remote cue buttons directly below the top bar, with ordinary command
  acknowledgements retained as live announcements and errors still visible.
- Authenticated Admin Quit requests graceful shutdown. The open page waits and
  reconnects after relaunch; fresh page presence suppresses another automatic
  browser launch, and a new host instance refreshes the interface once. Native
  Mac and Windows app actions instead restore one retained native Admin window. Suspended
  external browser tabs may not be detected.
- Bundled Mac Admin uses the system WKWebView and accepts native Finder file
  drops and chooser selections, preserving original file paths. Closing the
  window hides it without interrupting playback; Dock/Open Admin restores it.
  External-browser file drops offer platform-appropriate native chooser guidance.
- Windows Admin uses a separate COM STA and DirectComposition while Media
  Foundation keeps its existing MTA. The WebView has no privileged script bridge;
  normal loopback sessions, CSRF and SSE remain in use. Second launches reuse the
  same process/window. Closing Windows Admin asks for confirmation; Cancel
  preserves its window and drafts, while OK requests normal app shutdown.
  Minimize keeps playback running. Normal Quit cleans up the
  private WebView profile, including while a media dialog is open.
- Optional Screen Wake Lock with truthful status, opt-in and release/reacquire
  handling. The public HTTPS gateway enables this browser API; Local LAN HTTP cannot use it;
  device Auto-Lock/Screen timeout settings remain the alternative for that URL.

## Built and automatically tested

Version 1.9.2 is source `cf527c002bdc50300234fbdc7307bf97f80a7e23`. Remote
sections retain independent vertical scroll positions while the page is open.
The old document-scroll failure was reproduced; the final full Chromium suite
passed 16 trusted touch gestures and 85 viewport samples. All 25 tagged checks
passed on attempt 1. All six browser reports against native hosts pass the new
scroll scenario, including both Mac WebKit reports. Sixteen artifact archives,
four actual startup updates, six installer reports and ten installed-byte
matches were verified. All 50 public digests, eight checksum pairs and website
manifest pairs passed. At release, public installers defaulted to 1.9.2. The
pin-change workflows have a separate timestamped snapshot. Physical touch,
output routing and clean-machine acceptance remain open. See the
[v1.9.2 verification record](docs/verification/release-v1.9.2/README.md).

Version 1.9.1 is source `6ff2f2efa74cf81266f1a325bfe076795f3ae637`. The old
section layout reproduced a 240px clip around an incoming 570px page. The fixed
full Chromium suite passed eleven trusted touch gestures and 65 height samples;
a separate Linux WebKit layout probe passed. All 25 effective tagged checks
passed, with retained executions distinguished across three attempts. All 50
public asset digests, eight checksum pairs, six desktop variants and website
update discovery passed. Four actual startup updates, six installer shell
reports and six browser reports match audited public bytes. The original Windows
Start prerequisite failure, unstarted Mac capacity cancellation and separate
main Mac decoder failure remain recorded; their causes/scopes are not relabelled
as successes. Public installer scripts select 1.9.1, while default-pin workflow
outcomes remain a separate timestamped snapshot. See the
[v1.9.1 verification record](docs/verification/release-v1.9.1/README.md).

Version 1.9.0 is source `2eba7f4815db98430bad940aea227fef484e88df`. All seven
candidate gates and 25 effective tagged checks passed. Remote gestures track the
finger and animate settling; real mouse sorting covers cue/section movement,
Save/Cancel, metadata preservation and revision conflicts. Four real-host
Chromium reports cover the new sorter; WebKit integration reports retain their
track-drag scope. All 50 public asset digests, eight checksum pairs and website
update discovery passed. Published installers and actual startup updates passed
on all four targets. Earlier candidate and runner-capacity failures remain
recorded separately, with retained and fresh executions distinguished. All ten
current-default installer/updater reports passed. A separate diagnostics-only
build passed five gates, including both Windows close/browser checks, but GitHub
cancelled its unstarted Apple Silicon job for capacity and skipped binary
security; that build remains incomplete. See the
[v1.9.0 verification record](docs/verification/release-v1.9.0/README.md).

Version 1.8.0 is source `59d329fa5066b2d1b82ca0efddd2f1fbbb6913eb`. Seven
candidate gates and all 25 tagged release jobs passed. All 50 public asset
digests, eight checksum pairs and website update discovery passed. Saved playlist
sections and touch tabs were checked in real browsers; both Macs passed 20 native
audio-layer observations and native clock continuity during section edits.
Windows section and decoding checks passed, but hosted runners had no audio
endpoint, so Windows mixing still needs a real-device check. Published startup
updates and installers passed on all four targets. Ten current-default
installer/updater reports and the seven-gate diagnostic recovery build passed
with source-specific receipts. The earlier WebKit API errors and Mac runner
capacity cancellation remain recorded; recovery changed verifier diagnostics
and a workflow comment only. See the
[v1.8.0 verification record](docs/verification/release-v1.8.0/README.md).

Version 1.7.2 is source `8d2680a6ba788f17020510259c5f627ea8ab8b27`. All 25 tagged
release jobs passed, including native builds/security, public downloads, browser
controls, installers and actual startup updates on all four desktop targets. All
50 public asset digests, eight checksum pairs and the website manifest passed.
All four installer-default/build/update workflows and ten default reports passed.
The pinned helper demonstrated failed-QUIC-to-HTTP/2 fallback on both Macs and
Windows AMD64; a separate Linux ARM64 public tunnel passed HTTPS pairing,
WebSocket status, authenticated STOP and cleanup with synthetic playback. Earlier
failures, the unpublished v1.7.1 tag and verifier-only recovery are retained in the
[v1.7.2 verification record](docs/verification/release-v1.7.2/README.md).

Version 1.7.0 is source `18108546989e247d817f7093825684892d3bcbc7`. Seven candidate
gates and all 25 tagged release jobs passed. All 50 public asset digests, eight
checksum pairs and the v1.7.0 website manifest were verified. Actual automatic
updates, native installers and browser controls passed on all four desktop
targets. A real public Cloudflare tunnel passed HTTPS pairing, WebSocket status,
authenticated commands and shutdown on Linux ARM64 with synthetic playback;
supported desktop CI separately verified official helper downloads/CLI and
process cleanup. All four installer-default/build/update workflows and their ten
installer/updater reports passed. Windows ARM64 correctly disables Cloudflare. Earlier candidate
failures and their corrections remain in the
[v1.7.0 verification record](docs/verification/release-v1.7.0/README.md).

Version 1.6.6 is source `560265afc945ec519daa27000893a4c7f2eccafc`. Seven exact-source
candidate gates, nine publication/manifest gates and all 16 tagged post-publication
jobs passed. All 50 public digests and eight checksum pairs passed; all desktop
executable variants embed the clean full source and Go 1.26.10. Both static Linux
gateway binaries reproduced byte for byte from the immutable source. Tagged and
current-default actual updater checks passed on all four targets. All 12 native
installer reports passed, including both PowerShell versions and strict firewall
preservation. The Windows firewall test now prepares its native provider using
read-only queries; production rule code and assertions remain unchanged. Earlier
failed checks and the unpublished v1.6.5 tag remain recorded. See the
[current verification record](docs/verification/release-v1.6.6/README.md).

Version 1.6.4 is source `040774dc80900899787df31ab2ff7a13f7938cf3`. Track sliders
use native dragging with an arrow cursor, save a changed value on release and
remain stable on hover. Held gestures do not save; cancellation clears tracking
and preserves earlier released queued adjustments. Seven candidate and eight
publication gates passed, including four Chromium/native-host checks and two
Mac WebKit checks. All 50 public assets, eight checksum pairs and six exact
executable vulnerability scans passed. Tagged and current-default updater runs
passed actual public discovery, replacement and restart on all four targets.
All three public installer scripts match their v1.6.4 default commit.
All 16 tagged post-publication jobs passed.
All four default-installer jobs and 12 tagged/default native installer reports
passed, including both PowerShell versions and strict firewall preservation.
Earlier failures and verifier-only recovery
remain recorded. Physical input into the dedicated system WKWebView, speaker/projector,
clean-machine and affected UTM viewer acceptance remain incomplete. See the
[current verification record](docs/verification/release-v1.6.4/README.md).

Version 1.6.2 is source `9b29965af368b1b7775c3dae691436ed201364e3`. Track-volume
saves now wait for 200ms without a change and flush on enabled release/focus loss.
Per-cue deadlines, latest queued targets, unchanged-value deduplication and safe
focused playlist reordering passed browser checks. Local Go race/vet and all
JavaScript tests passed. Real browser/native-host checks verified one final
request and one saved revision after continuous dragging on all four targets.
Seven candidate gates, eight publication gates and all 16 tagged post-publication
jobs passed. All 50 public assets, eight checksum pairs and six exact executable
vulnerability scans passed. Both tagged and current-default updater workflows
passed actual public discovery, replacement and restart on all four targets,
using exact release-source fixtures with older version metadata. All four
default-installer jobs passed, including both PowerShell versions on Windows.
Native Mac gain/fade checks passed; neither Windows runner had an audio endpoint.
Physical speaker/projector acceptance remains incomplete. See
[verification details](docs/verification/release-v1.6.2/README.md).
No production gateway, nginx, firewall or system mixer changes were made.

Version 1.6.1 is source `43f024d504e05f357447e39b894952a1ba2a1d72`. The remote
volume queue and centered track readouts passed Go race/vet, JavaScript and browser
checks. Seven candidate gates and eight publication gates passed; all 50 public
assets, eight checksum pairs and six executable vulnerability scans passed.
Fourteen tagged post-publication jobs passed. Both Mac updater attempts failed
on GitHub release-discovery rate limits before replacement or restart; their
reports and reset times remain recorded. A separate four-target updater run
passed actual discovery, public-byte replacement and restart using the original
tagged fixtures. Native/browser checks cover volume
controls on all four targets; Mac native gain/fade checks passed, while both
Windows runners lacked audio endpoints. See [verification details](docs/verification/release-v1.6.1/README.md).
All four latest default-installer jobs passed, including both PowerShell versions
on Windows. An earlier Windows ARM64 strict firewall-snapshot failure remains
recorded. The verifier now scopes Start-component preparation to the current user;
installer bytes and the full comparison remain unchanged. The passing ARM64
reports already had the component rule, so active warmup was not exercised.
A later main Windows AMD64 native probe timed out during its initial WebView
observation. Its sources are unchanged from the passing release probes. The
failed attempt and independent passing evidence are retained; its cause remains
unproven.
Physical speaker/projector acceptance remains incomplete. No production gateway,
nginx or firewall changes were made.

Version 1.5.1 is source `beccb506dbf3eaecebfc5123a76de9b69e13929b`. Background override toggles,
stage draft/revision recovery and prominent automatic-update notices passed
Go/browser checks. All seven candidate gates and tagged publication gates passed.
Fifteen of 16 tagged post-publication jobs passed; the Mac ARM64 updater attempt
failed on a GitHub release-discovery rate limit before replacement and restart.
That failure remains recorded. A separate four-target updater workflow at the
installer-default commit verified actual updates using the same tagged fixtures
and public binaries; all four latest selected default-installer jobs passed.
An earlier duplicate Windows ARM64 firewall-snapshot failure is retained in the
verification record. Public asset/checksum
and six executable vulnerability scans passed.
Real browser/native-host checks exercised background selection and saving hidden
default backgrounds on all four targets; independent music checks were unavailable
on windows/amd64, windows/arm64. See [verification details](docs/verification/release-v1.5.1/README.md).
No production gateway, nginx or firewall changes were made.

Version 1.5.0 is source `529b0e901e128480abaec167b0fe4acd195230a2`. Independent audio/visual
settings, strict legacy migration, file round-trips and fractional durations pass
Go/browser tests. All seven candidate gates, tagged build/security/publication
gates, 16 post-publication jobs, four real automatic updates and four default
installer jobs passed. All 50 public assets, eight checksum pairs and six binary
vulnerability scans passed. Native visual fades were checked on all four targets;
no audio endpoint was available on windows/amd64, windows/arm64, so their audio checks remain
unverified. See [verification details](docs/verification/release-v1.5.0/README.md)
and [native evidence](docs/verification/release-v1.5.0/native-fade-evidence.json).
No production gateway, nginx or firewall changes were made.

Version 1.4.0 is source `e38d6155f56f7f3757363988353f0475fed26f5a`. All seven candidate
build/test/security gates passed before tagging; tagged build/security checks and publication
passed. Audio/video pause/resume, paused/playing seeks, timeline/frame retention,
STOP/stale callback priority and browser release gestures were checked on native
Mac and Windows runners. Mac audio paths were exercised; both Windows runners
had no audio endpoint and report audio checks unavailable. All 50 public assets,
eight checksum pairs and six executable vulnerability scans passed. Of 16 tagged
post-publication jobs, 15 passed and the Windows ARM64 installer job failed its
final global firewall snapshot comparison. The snapshots were not retained, so
the cause remains unknown. Four real automatic replacement/restart checks and
all four separate default-installer architecture jobs passed. The independent
Windows ARM64 job passed the same strict firewall assertion in built-in Windows
PowerShell and PowerShell 7 against the same published binaries. The original
failure remains recorded. Installer defaults are commit
`e47bf366cdbc2c16ed1c1d35534b95286a38ad17`. See [release verification](docs/release-verification.md)
for exact evidence and physical limits. The production gateway, nginx and
firewall were not changed.

Version 1.3.1 is source `c4ecf679bac2cf94220c0df19808eaa2cc319165`. The local
browser suite, all 11 JavaScript tests and web/HTTP tests passed. Measured
synthetic layouts cover English/Italian and gateway/LAN at desktop, tablet and
phone sizes; the QR/caption fit at 1095 × 758, 1024 × 700, 900 × 600 and 768 × 700.
Small phone Admin can scroll; no tested viewport has horizontal overflow.
Native macOS WebKit was not used for local pixel measurements. Both the main
and tag workflows passed all seven build/test/security gates; those runs were
parallel, without a claim that the candidate finished before tagging. Publication
passed, all 50 public assets/eight checksum pairs were independently verified,
and all six public executables passed Go package vulnerability scans. Installer
defaults match the public v1.3.1 scripts at commit
`47fc1110f1faac7ec14aada1c3f529035c525cc2`. All 16 post-publication jobs passed,
including all four actual automatic replacement/restart checks. All four
installer-default architecture jobs also passed. Follow-up outcomes are recorded
in [release verification](docs/release-verification.md). No production gateway,
nginx or firewall changes were required.

Version 1.3.0 is source `4692eaed3ca3e0915225895f19df0cd1cfcceffe`.
All seven final candidate gates passed before tagging; all seven tagged
build/security gates and publication passed. Full local Go race tests, real
nginx/Caddy tests, vet, all 11 JavaScript tests and browser regressions passed.
Native scene probes passed on Mac and Windows, both AMD64 and ARM64, including
visual replacement/retirement, moving video sources and immediate cancellation.
Mac observes layer opacity and source timelines; Windows checks actual blended
pixels and advancing EVR readbacks. Windows hosted runners had no audio endpoint,
so their audio fade coverage is explicitly unavailable. Physical smoothness,
projector and speaker behavior remain open acceptance checks.
All 50 public assets, eight checksum pairs, architectures and clean Go 1.26.8
source metadata were independently verified. All six exact public executables
passed independent Go package vulnerability scans. All four actual automatic
replacement/restart checks passed using exact-source fixtures with older version
metadata; these are not historical executable upgrade tests.
The three public installer defaults match committed v1.3.0 bytes at
`920a35293a24896480112712b967c0a52a7bea53`. At the recorded snapshot, all four
published-download checks, all four browser checks and all 16 post-publication
jobs passed. All four installer-default architecture jobs also passed. See
[release verification](docs/release-verification.md) for timestamped evidence
and the distinct candidate/tag native lifecycle checks.
The production gateway, nginx configuration and firewall were not changed.

Version 1.2.0 is source `2ad6960398e09ee988ecdc1c475846c1da17d18f`. Playlist file coordinator,
HTTP/controller and filesystem tests passed, including atomic replacement,
stale revisions/results, media-root checks and responsive STOP during saves.
Full local Go race tests, real nginx/Caddy tests, vet, source vulnerability scans,
all 11 JavaScript tests and the bilingual browser suite passed.
All seven candidate gates passed before tagging. The tagged release passed the
same seven shared, gateway, native and binary-security gates, followed by
successful publication.
Both Mac architectures passed actual Save completion, Load cancellation,
Italian labels, concurrent-dialog rejection and shutdown cancellation. Both
Windows architectures passed actual Save/Load selections and cancellation.
The native Mac probe does not assert successful Load selection; backend and
browser tests separately cover the file round trip. Sanitized native evidence
records both the candidate and tagged release.
All 50 public assets, eight checksum pairs, archive contents, architectures and
Go 1.26.8 source metadata were independently verified. All six exact public
executables passed independent package-level Go vulnerability scans.
All four published download/browser checks and all four actual automatic
replacement/restart checks passed. Updater fixtures use the exact release
source with older version metadata, not historical release executables.
At the recorded snapshot, 15 of 16 post-publication jobs passed, with the
Windows ARM64 installer follow-up still running. The installer-default commit
`83ef94868813e542adef9f61baa1acc70b3a1326` passed three of four architecture jobs;
its Windows ARM64 installer check also remained running. No failures were
reported; these pending checks are not recorded as passes.
See [release verification](docs/release-verification.md) for exact evidence and
remaining platform limits. This desktop feature requires no gateway deployment;
the existing production v1.1.2 gateway was not changed or restarted.

Version 1.1.2 is source `6c93a24d4b7c3c1eac96bf400fd8cec8520f5425`.
All seven candidate and tagged build/security gates passed before publication.
All 50 public assets and eight checksum pairs were independently verified, and
all six public executables passed Go vulnerability scans. The deployed Linux
gateway was upgraded with its token, URL, systemd unit and nginx configuration
preserved; actual public HTTPS pairing, admission, CSRF, STOP and logout checks
passed using a disposable endpoint. Four published download/browser checks
passed. Automatic replacement passed on both Windows targets and Intel Mac;
Apple Silicon's updater check was limited by GitHub's API quota before discovery.
See [release verification](docs/release-verification.md) for exact evidence,
remaining installer checks and origin-isolation scope. The subsequent
[dedicated-host migration](docs/verification/gateway-origin-migration/README.md)
removes the deployed gateway's shared origin with the unrelated website.

Version 1.1.1 is source `ecac9128c1ea575dd7adb4c9a94de03aa0af0e24`.
Its language checks cover the actual Mac and Windows native interfaces on both
architectures, saved preferences, independent remote language, preserved edits,
and the existing HTTPS gateway. The deployed website passed 22 browser checks;
its six GIFs and other published files match the verified local build. See
[release verification](docs/release-verification.md) for the release evidence.

Version 1.0.0 is the first stable release, built from
`6b4638e4c5805089da8bbae4999339247d4f0369`. All native build gates, all four
published ZIP startup checks and all four browser checks passed. Both Windows
architectures and Intel Mac passed automatic replacement/restart; Apple Silicon's
updater verification hit GitHub's API quota before discovery. Stable-channel
selection and preview-to-stable discovery are covered by regression tests.
The gateway installer is now pinned to its own release version. See
[release verification](docs/release-verification.md) for exact evidence and limits.

Preview 21 publishes the Windows transparent color-cursor compatibility change
from `acac0468bd03e1a51a16774542d22a98b4e5b94d`. Both Windows architectures
passed bitmap transparency and cursor-message checks; AMD64 passed global
pointer observations, while ARM64's hosted desktop prevented that observation.
The affected UTM 4.6.4 VM still needs a visual retest. Both Windows automatic
updates passed against the published binaries. GitHub rate limits/timeouts
prevented some separate post-publication checks; see
[release verification](docs/release-verification.md) for exact results.

Preview 18 is source `fbf19f5a1f581ac6eb097219e19b9f900e0b103b` and fixes the
Windows import/playback source-opening mismatch for supported media with a
misleading filename extension. Windows ARM64 and AMD64 native regression checks
reproduce `0xc00d36c4` with the old strict resolver on unchanged AAC/MP4 and WAV
fixtures named `.mp3`. The production fallback opens both and decodes their
first audio samples. Genuine MP3 and correctly named WAV/M4A still pass, while
damaged and missing input remains rejected. This source-opening regression
requires no audio output device and does not establish physical playback or
full-file integrity. See [release verification](docs/release-verification.md)
for the current release evidence.

Historical preview 17 evidence follows.

Preview 17 is source `47f75a9d3e4295a77d6dff1a9b337977f2ebdf7e`.
[Release run 35541865946](https://github.com/arizzi74/Smart-Stage/actions/runs/35541865946)
published 50 assets and passed 21 of 23 jobs. Both Windows installer verification
jobs failed during PowerShell module initialization before installation. After
the test environment was corrected,
[replacement run 35542685239](https://github.com/arizzi74/Smart-Stage/actions/runs/35542685239)
passed both Windows jobs, covering PowerShell 5.1 and 7 on each architecture;
production `install.ps1` bytes were unchanged. Independent archive checks and
32 collected native reports agree on the published release bytes. The four
replacement installer reports identify their separate test source. Public
downloads, Mac installers and actual automatic updates passed on all matching
architectures. Default gateway startup keeps LAN closed; explicit LAN restart
and graceful Quit remain verified. Before tagging,
[candidate run 35541498973](https://github.com/arizzi74/Smart-Stage/actions/runs/35541498973)
at `5f7a060` passed all six jobs.

Both Windows architectures passed the dedicated WebView2 Admin checks, including
hidden-helper startup, authenticated controls, retained window/drafts, original
file drops and chooser selection, and shutdown with a chooser open. AMD64 tray
registration and exact global drop targeting passed. The ARM64 hosted shell
rejected all six valid independent tray baselines; its report records the tray
as unavailable and verifies minimized taskbar restoration. Its global desktop
hit testing was externally occluded: an enabled, unowned, topmost plain Win32
baseline also hit `Shell_SystemDim` in all 28 observations. Admin client hit
testing and the production OLE handler passed, with `globalExactHit: false`.
These checks do not establish a physical Explorer drag gesture.

[Default Mac installer run 35542685215](https://github.com/arizzi74/Smart-Stage/actions/runs/35542685215)
and [default Windows installer run 35542685239](https://github.com/arizzi74/Smart-Stage/actions/runs/35542685239)
executed commit-pinned public bootstraps from
`600174ade4ec1a1b110fcfcabc79c5e0d9e57273` without a version override and installed the
exact published preview 17 binaries. Separate downloads verified that the
canonical `main` curl/irm bootstrap bytes matched that source; the native jobs
did not execute a mutable raw-`main` URL. Reports are in
[`docs/verification/release-preview17`](docs/verification/release-preview17/).
Physical file-drag gestures, speakers/projectors and phone screen-lock behavior
remain outside automated acceptance.

Historical preview 16 evidence follows.

Preview 16 is source `918830774f1ddefebed2551a28bcb9e499d939f4`.
[Release run 35532965821](https://github.com/arizzi74/Smart-Stage/actions/runs/35532965821)
passed all 21 jobs: shared checks, gateway, four native builds, publication,
four public downloads/browser checks, both Mac installers and four actual
automatic updates. Independent public archive checks match the exact clean
source, architecture and installed executable hashes. Both Linux binaries and
daemon checks also pass.

Browser checks verify that Admin has no Host files section or directory-listing
requests, connection settings remain collapsed through polling, and the remote
link/QR and saved Local LAN firewall instructions remain accessible. Original
path imports, native chooser integration, same-window Mac reopening and saved
drafts still pass. Gateway-mode installers and updaters require no firewall-skip
override and leave LAN closed. Reports are in
[`docs/verification/release-preview16`](docs/verification/release-preview16/).

Historical preview 15 evidence follows.

Preview 15 is source `580cbb63db18e32b4946abe49c5363eb00e50cc2`.
[Candidate run 35530454441](https://github.com/arizzi74/Smart-Stage/actions/runs/35530454441)
passed shared race/vet, the Linux gateway and all four native/browser targets.
[Release run 35530818664](https://github.com/arizzi74/Smart-Stage/actions/runs/35530818664)
passed all 21 jobs, publishing 48 assets and verifying public downloads, real
browser controls, both Mac installers and actual updates on all four desktop
targets. Gateway-mode update checks use no firewall-skip override and leave LAN
closed. Independent download checks verify all
six desktop ZIPs against checksums, architecture and clean tagged source metadata;
both Linux binaries are static ELF files with matching architecture and checksums.
The actual Linux daemon starts, preserves its private configuration/token, rejects
untrusted plaintext requests, serves loopback health and shuts down on SIGTERM
on both architectures.

All four desktop targets verify default gateway startup with the LAN port closed,
explicit LAN selection through authenticated Admin, native restart with a new PID,
session rotation, saved show/ports/media preservation, remote access boundaries
and graceful Quit. Separate Windows tests create, read back and remove program-only
Private/LocalSubnet rules on both architectures without changing global settings.
They cover ordinary, Unicode/apostrophe/space and literal PowerShell-special paths;
expanding Windows short paths fixes the observed Error 87.

Actual nginx and Caddy HTTPS proxy tests verify outbound WebSocket registration,
streaming status, cancellation, STOP forwarding and private-route rejection.
The TLS browser check configures Admin, follows its remote link, pairs with scoped
Secure cookies, sends CSRF-protected PLAY/STOP, receives SSE and decodes the actual
Admin QR. Native playback and the device wake-lock grant are simulated in that
browser check. Real public DNS/ACME, privileged server installation, interactive
UAC and physical phone power behavior are not established by these automated tests.
Reports are in
[`docs/verification/release-preview15`](docs/verification/release-preview15/).
Both Macs also passed [default-install run 35531329120](https://github.com/arizzi74/Smart-Stage/actions/runs/35531329120)
at installer commit `61e0fc2`, using preview 15 without a version or firewall-skip
override. Public bootstrap, bundle and installed core hashes match. The additional
[default updater run 35531329116](https://github.com/arizzi74/Smart-Stage/actions/runs/35531329116)
passed both Macs and Windows ARM64; its Windows AMD64 attempt hit GitHub's anonymous
API rate limit before replacement. That failure remains recorded separately from
the successful tagged Windows AMD64 updater check.

Historical preview 14 evidence follows.

Preview 14 is source `49c9bf7051c2a5a70196dabc7e585690e7dee515`.
[Candidate run 35525447112](https://github.com/arizzi74/Smart-Stage/actions/runs/35525447112)
passed shared checks and all four native/browser targets.
[Release run 35525752618](https://github.com/arizzi74/Smart-Stage/actions/runs/35525752618)
passed all 20 jobs: native builds, publication, public downloads/browser checks,
both Mac installers and actual automatic updates on all four targets. Mac scene
probes measured native AVPlayer gains, crossfades, looping, timeline preservation,
image layers and emergency cleanup. Both Mac browser tests kept music selected
through images and stage toggles, then stopped it with the selected-button option.
Windows probes verified real image pixels, looping, stage/timeline independence,
cursor handling and hard stop; their runners lack audio endpoints, so Windows
audio crossfades remain unverified at runtime. All six public ZIPs match the exact
clean source and architecture. Reports are in
[`docs/verification/release-preview14`](docs/verification/release-preview14/).
Both Macs also passed [default-install run 35526039651](https://github.com/arizzi74/Smart-Stage/actions/runs/35526039651)
without a version override, matching the public archive and installer hashes.
Physical speaker/projector and pointer checks still need the event Mac; long-session
acceptance of the new mixer has not been established.

Historical preview 13 evidence follows.

Preview 13 is source `824698e90b360822f713840df60ae914767e21df`.
[Candidate run 35521516191](https://github.com/arizzi74/Smart-Stage/actions/runs/35521516191)
passed shared checks and all four native/browser targets.
[Release run 35521992281](https://github.com/arizzi74/Smart-Stage/actions/runs/35521992281)
passed all 20 jobs: native builds, publication, public downloads/browser checks,
both Mac installers and actual automatic updates on all four targets. Both Macs
verify the real WKWebView Admin session/CSRF/live controls, original-file native
drop queue, navigation boundaries, retained close/reopen state and graceful Quit.
Packaged apps retain one observed window ID across Dock reopen without opening
Terminal or an external Admin browser. All six public ZIPs match the exact clean
source and architecture. Evidence is in
[`docs/verification/release-preview13`](docs/verification/release-preview13/).
Both default Mac installs passed
[run 35522396312](https://github.com/arizzi74/Smart-Stage/actions/runs/35522396312),
with matching public installer and installed-core hashes. Physical Finder
gestures and speaker/projector acceptance remain unverified.

Historical preview 12 evidence follows.

Preview 12 is source `ea9245c2b1a4d095d02f87faaa879cf434bdea77`.
[Candidate run 35519125516](https://github.com/arizzi74/Smart-Stage/actions/runs/35519125516)
passed shared checks and all four native/browser targets.
[Release run 35519418601](https://github.com/arizzi74/Smart-Stage/actions/runs/35519418601)
published all six architecture-specific ZIPs after native checks. Its public
download/browser jobs passed on all four targets, and both Mac installs passed.
One Apple Silicon updater job hit GitHub's anonymous rate limit; the separate
default updater run below passed on all four targets. Admin Quit
stopped native video, exited cleanly and released both listeners; the same Admin
tab then reconnected across relaunch with exactly one reload and no additional OS
browser launch. Both Macs tested chooser reuse, cancellation and unattended Quit.
[Default update run 35519683976](https://github.com/arizzi74/Smart-Stage/actions/runs/35519683976)
installed the actual published bytes on all four targets. Archive/source/hash
checks, both default Mac installs and synthetic browser evidence are in
[`docs/verification/release-preview12`](docs/verification/release-preview12/).

Historical preview 11 evidence follows.

Preview 11 is source `9e7919547038372adaa8b7a3b028817928df62a0`.
[Candidate run 35515364477](https://github.com/arizzi74/Smart-Stage/actions/runs/35515364477)
passed shared checks and all four native/browser targets.
[Tagged run 35515606727](https://github.com/arizzi74/Smart-Stage/actions/runs/35515606727)
passed all 20 jobs, including publication, four public downloads/browser checks,
both Mac installers and all four actual automatic updates. Both Macs accepted
native file-open events into running/closed apps with original paths and saved
playlist preservation. Native stage/app Escape events disabled and hid the stage
on all four platforms. Browser checks covered hidden files, cue colors, Stage
controls, browser Escape and truthful Needs HTTPS status on the LAN remote.
Independent archive checks and runtime hashes agree on the exact published bytes.
Details and physical-test limitations are in [release verification](docs/release-verification.md).
The default Mac installer changed to preview 11 at `b6556cd`; both architectures
passed [run 35515883852](https://github.com/arizzi74/Smart-Stage/actions/runs/35515883852)
without an override. The public bootstrap exactly matches the verified installer.
Updated standalone verification defaults passed automatic updates on all four
targets in [run 35515883876](https://github.com/arizzi74/Smart-Stage/actions/runs/35515883876).
The current installer/verification commit also passed the full four-target
native/browser run [35515883967](https://github.com/arizzi74/Smart-Stage/actions/runs/35515883967).

Preview 10 is source `3c8492f036840f64612cef12045bd718a96c9d81`.
[Native/browser run 35512154212](https://github.com/arizzi74/Smart-Stage/actions/runs/35512154212)
passed shared race/vet and all four native targets. The
[tagged run](https://github.com/arizzi74/Smart-Stage/actions/runs/35512155124)
passed its 16 build, publication, public-download, browser and Mac-installer
jobs, publishing 36 assets. Its four initial updater verification failures are
retained separately and explained in [release verification](docs/release-verification.md).
After correcting the verification scripts, all four targets passed actual
automatic discovery, download, replacement and restart against the same
published binaries in
[run 35512568301](https://github.com/arizzi74/Smart-Stage/actions/runs/35512568301).
The checks observed exact published bytes, new process/instance identities,
preserved shows/media/ports, and no autoplay. Both Mac updates also retained
their registered icon and Dock identity without opening Terminal. All six
independently downloaded ZIPs match checksums, architecture and clean source.
Native subprocess checks cover failed-startup and wrong-runtime-version rollback.
The default Mac installer changed to preview 10 at `454324a`; both architectures
passed [run 35512624089](https://github.com/arizzi74/Smart-Stage/actions/runs/35512624089)
without a version override. The unversioned public bootstrap was checked
separately and matched the verified installer bytes. Earlier previews need one
manual upgrade; subsequent launches update automatically.

Preview 8 is source `00f0c659dc01fc94432b4394e703e6b68f2a53b0`.
[Native/browser run 35508597483](https://github.com/arizzi74/Smart-Stage/actions/runs/35508597483)
passed shared checks and all four target builds. On both Macs an independent
AppKit observer found the running core registered with the expected bundle
identity, regular activation policy and matching icon artwork. The rendered
128-pixel RGBA images had zero mean channel difference. Terminal-free launch,
log redirection, same-process Admin reopen and the standard Quit event also
passed; Quit returned exit code 0 and closed both HTTP listeners. These checks
establish Dock eligibility and matching registered artwork, without claiming a
Dock screenshot, menu click or keyboard-shortcut test.
[Tagged run 35508890135](https://github.com/arizzi74/Smart-Stage/actions/runs/35508890135)
passed all 16 jobs: shared checks, four native builds, publication of 36 assets,
four fresh ZIP downloads/startups, four published browser checks and both Mac
installers. All six independently downloaded ZIPs match their checksums,
architectures and clean source metadata. After the installer default changed
to preview 8 at `1c42f55`, both Mac architectures passed
[default-install run 35509117225](https://github.com/arizzi74/Smart-Stage/actions/runs/35509117225).
The unversioned public installer bytes also match the checked source and select
preview 8. Recorded evidence is in
[release verification](docs/release-verification.md).

Preview 7 is source `7ca8c0685ed237849406fbf2371d44a9c500ce8d`. The Mac app
runs without Terminal, saves logs and provides Admin/Quit in the menu bar.
All four release builds and native application/icon checks passed in
[run 35503933513](https://github.com/arizzi74/Smart-Stage/actions/runs/35503933513),
which published the release. All six independently downloaded ZIPs match their
checksums, architectures and clean source metadata. Native Mac checks observed
no controlling terminal, log redirection, same-process reopen and graceful Quit.
The entire tagged workflow passed, including all four published-browser and
fresh-download checks plus both Mac installers. Default preview 7 installation
passed on both Macs in [run 35504365951](https://github.com/arizzi74/Smart-Stage/actions/runs/35504365951).
The installer also repairs Smart Stage's blocked app-firewall rule with
administrator authorization; native rule/cancellation/preservation checks passed
on both Mac architectures. Details and test limits are in
[release verification](docs/release-verification.md).

The Mac app installer passed on Apple Silicon and Intel in
[run 35501797274](https://github.com/arizzi74/Smart-Stage/actions/runs/35501797274).
It downloads the existing preview 6 bundles, verifies them, clears only the app's
quarantine, preserves configuration and unrelated attributes, safely restores
failed/interrupted replacements, and launches the installed app with local Admin.
The [native reports](docs/verification/macos-app-install/) distinguish these
hosted tests from physical and clean-machine acceptance.

All four: macOS ARM64/AMD64, Windows ARM64/AMD64. Windows ARM64 was added by
explicit user request. Preview 6 is source `4aa3529`; its localhost Admin,
automatic browser launch, numeric QR/link pairing, isolated remote listener,
single-executable ZIPs and native playback controls passed on all four targets in
[native/browser run 35500115900](https://github.com/arizzi74/Smart-Stage/actions/runs/35500115900).
[Tagged run 35500115581](https://github.com/arizzi74/Smart-Stage/actions/runs/35500115581)
published the verified release and passed fresh ZIP downloads/startup on all
four target OS/architectures. Browser checks against those published ZIPs also
passed on all four targets, and the complete tagged workflow succeeded.
Independent archive checks confirm one executable,
permissions, checksums, native architecture and clean source metadata. QR decode,
session isolation and spoofed-header denial tests passed. Physical camera,
phone/LAN and event-output acceptance remain open.

Preview 5 is source `9e72b4c`; its icon and packaging
checks passed on all four targets in
[native run 35492226235](https://github.com/arizzi74/Smart-Stage/actions/runs/35492226235).
Windows Shell extracted both icon sizes, and every embedded image matched the
source. Both Mac apps passed signature/icon decoding, binary identity and real
Finder-to-Terminal startup checks from paths with spaces, quotes and Unicode.
The playback implementation is unchanged from preview 4. See
[release verification](docs/release-verification.md) for publication evidence.
The tagged release workflow, fresh-download checks, default curl/irm installers
(including Windows PowerShell 5.1) and browser checks also passed on all four
targets. Those installer results describe preview 5; current distribution uses ZIPs.

Preview 4 is source `505a1e4`.
[Tag run 35479742963](https://github.com/arizzi74/Smart-Stage/actions/runs/35479742963)
passed shared race/vet, all four native build/import/media/HTTP checks,
publication, curl/irm installation and real Admin/Command browser checks on all
four targets. The downloaded files passed SHA-256, architecture, Go/module
version and source-commit checks. After switching the default to preview 4,
[installer run 35480086360](https://github.com/arizzi74/Smart-Stage/actions/runs/35480086360)
and [browser run 35480086365](https://github.com/arizzi74/Smart-Stage/actions/runs/35480086365)
also passed on all four targets without a version override.
The later [installer run 35484067090](https://github.com/arizzi74/Smart-Stage/actions/runs/35484067090)
also verified the built-in Windows PowerShell 5.1 on AMD64 and ARM64: default
per-user installation, correct native binary/version, Command-page startup,
reinstallation with the same checksum and a single user PATH entry all passed.
This does not replace clean-machine testing.

Preview 4 releases the Mac video layer with each cue while retaining the black
stage window. [Memory evidence](docs/soak-results.md) supports the fix for
caption-timer/timebase retention. The exact-source two-hour run completed all
four workloads and restart checks, with 121 samples per target. Mac fitted RSS
trends after minute 15 fell from +8.76/+7.72 to +0.34/+1.08 MiB/hour on
AMD64/ARM64. [Virtual pixel evidence](docs/native-display-results.md) and its
Windows ARM64 limitation are recorded separately.

Earlier preview 3 evidence is retained: tagged workflow
[`35471043955`](https://github.com/arizzi74/Smart-Stage/actions/runs/35471043955)
passed builds, dependency checks, native media checks and real-application
HTTP/native smoke tests, published `v0.1.0-preview.3`, and then verified curl/irm
installation on all four platforms. Each installed binary reported its version
and served the Command page. Downloaded release files also passed SHA-256 and
executable architecture, module version and source commit checks locally.
Default installer run
[`35471309014`](https://github.com/arizzi74/Smart-Stage/actions/runs/35471309014)
also passed on all four platforms after switching the defaults to preview 3.

Real browser run
[`35472402760`](https://github.com/arizzi74/Smart-Stage/actions/runs/35472402760)
also passed against the four published preview 3 binaries. Chromium paired
separate Admin/Command sessions over a real non-loopback HTTP address, selected
four host files, saved labels/order, selected outputs and controlled native
PLAY/STOP/natural completion. No media was sent to the browser. Mac runners
played all four cues; Windows played silent video and showed a recoverable
missing-audio-output error. Screenshots/results were inspected. The browser
ran on each host, not on a physical phone across Wi-Fi.

The current release includes draining native inspection before framework
shutdown, a bounded inspection timeout, IPv4 link-local discovery, a 256 TCP
connection cap per listener, and a save-time configuration size limit. Windows STOP now uses
per-stream channel volume instead of shared session mute; this is implemented
and compiled, but Windows audio playback remains unverified on real hardware.

- Mac CI: all four fixture cues played/stopped through actual AVFoundation, on
  virtual/null audio devices and one virtual display; saved-show restart passed.
- Windows release CI: all four formats natively inspected; silent video
  played/stopped on a Hyper-V display; restart passed. Stock runners have
  **no audio render endpoints**.
  [Capability checks](https://github.com/arizzi74/Smart-Stage/actions/runs/35473613211)
  confirmed running Windows audio services but no installed sound devices on
  either runner. They tested the published preview without changing OS settings.
- A separate [Windows virtual-audio evaluation](docs/windows-audio-results.md)
  installed a signed vendor driver on disposable runners and passed actual
  native audio/video playback/STOP for all four cues on AMD64 and ARM64, plus
  120 seconds of transitions and restart. A later diagnostic observed signal,
  STOP silence and replay across six audio cycles per architecture. Its strict
  isolation check still failed: both endpoints expose driver-provided meters
  with matching readings, while the application session was observed on the
  selected endpoint. Physical sound and exclusive isolation are not claimed.
- [Captured native pixels](docs/native-display-results.md) at source `505a1e4`
  show moving/restarted video and STOP/end blackout on both Macs and Windows
  AMD64. Mac captures retain a small OS indicator. Windows ARM64 captures show
  first-run Windows setup, so its visual test failed. No physical projector,
  sound or latency claim follows from these virtual-desktop checks.
- Unavailable audio/display IDs cause native errors without a playing event on
  all four targets. Detailed harness records are attached to preview 4.
- Linux ARM64: `go test -race ./...`, `go vet ./...`, Chromium browser checks.
  Shared tests also passed on the four target OS runners. Browser checks cover
  widths 320/390/768/844/1280, STOP usability, escaping and reconnect semantics.

## Still open

The user reported that preview 7 now works after the firewall change, followed
by the missing-icon complaint addressed in preview 8. This is a positive
operational report; the structured phone, audio and display test matrix remains
incomplete. The [Mac physical procedure](docs/macos-physical-test.md) now targets
preview 11 on the available Apple Silicon Mac with external audio and a second
monitor/projector.

Physical non-default audio routing, projector/second-monitor blackout, hotplug/
window relocation, mixed DPI, phones on real LANs, timing targets, clean-machine
acceptance, production signing/notarization and full physical two-hour soak.
A two-hour native CI soak of the exact preview 3 source, commit `d70b3e2`,
completed all four loops and restart checks in
[`35471045100`](https://github.com/arizzi74/Smart-Stage/actions/runs/35471045100).
The earlier [`35468888430`](https://github.com/arizzi74/Smart-Stage/actions/runs/35468888430)
at commit `20bcf35` completed all four two-hour loops and restart checks. Its
[resource analysis](docs/soak-results.md) shows continuing Mac RSS growth and
higher Windows handle counts. The preview 3 results also show continuing Mac
growth. Completed 20-minute profiles show native malloc allocations increasing
while the reported live Go heap remains around 1 MiB. A Mac autorelease-pool
change at `67a10d2` passed all four native build/smoke checks but did not reduce
retained allocations in a comparable 20-minute profile. Heap attribution found
accumulating native caption timers/timebases. Releasing the video layer with
its cue at `ae439c8` removed those classes from stopped snapshots on both Macs
and passed all four native regressions. A 20-minute release-style profile at
`505a1e4` returned native allocation counts slightly below their starting levels
after two stopped idle minutes on both Macs. The exact-source two-hour soak
[35478342253](https://github.com/arizzi74/Smart-Stage/actions/runs/35478342253)
completed all four workloads and restart checks at `505a1e4`, with substantially
flatter Mac RSS traces. Windows RSS and handle trends remained positive in
this workload; the raw records and fitted statistics are retained.
Windows per-type diagnostics showed substantial event/thread/I/O
handle cleanup during two stopped idle minutes, with file counts unchanged;
no Windows change was justified by these observations. These measurements
support the Mac renderer fix but do not prove stability for every workload.
None verifies physical A/V drift or independent physical audio routing.

See `docs/release-verification.md` for exact environments/evidence and the
remaining checklist, and `docs/acceptance-audit.md` for a specification-wide
evidence audit. Local final release files are downloaded under
`dist/releases/v0.1.0-preview.8/`; local cross-build outputs are under `dist/`.
