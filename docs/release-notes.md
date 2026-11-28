Smart Stage v1.9.3 adds **DMX Fixture** to local Admin on Apple Silicon Macs.

- Enter the DMXino IP address and six-digit pairing code, then choose **Test and connect**. Smart Stage verifies the connection and reads the controller's current levels.
- Adjust eight live faders from 0 to 255. Set **Start channel** to move the faders to the desired channels in the 512-channel universe.
- Smart Stage uses DMXino v2 encrypted commands on the local network. Allow Local Network access if macOS asks. The pairing code is entered again after restarting the app.

Quit and reopen an installed release to update automatically before playback. If you are using the earlier development build, download the [Apple Silicon app ZIP](https://github.com/arizzi74/Smart-Stage/releases/download/v1.9.3/smartstage-darwin-arm64.app.zip) once. Saved shows are preserved. The general downloads for Mac Intel, Windows and the Linux gateway remain on v1.9.2.

Pairing and channel writes were verified against a simulated DMXino. Physical fixture testing is pending.
