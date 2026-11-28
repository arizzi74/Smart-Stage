# Smart Stage

Live show control for Mac and Windows: play music, video and image cues from your phone or tablet. Build your show in the desktop app, choose your speakers and stage display, then trigger colored cue buttons remotely. Media files stay on your computer.

[Website](https://arizzi74.github.io/Smart-Stage/) · [MIT license](LICENSE) · App in English and Italian, selected automatically from your system language.

| Desktop Admin | Phone / tablet remote |
| --- | --- |
| <img src="docs/screenshots/admin.png" alt="Smart Stage Admin playlist with media selection and button colors" width="780"> | <img src="docs/screenshots/remote.png" alt="Smart Stage phone remote with colored cue buttons and Stage controls" width="300"> |

*Screenshots use sample show data.*

## Install

**Mac — macOS 12 or newer:** paste into Terminal:

```sh
curl -fsSL https://raw.githubusercontent.com/arizzi74/Smart-Stage/main/install.sh | sh
```

**Windows 11:** paste into a normal PowerShell window:

```powershell
irm https://raw.githubusercontent.com/arizzi74/Smart-Stage/main/install.ps1 | iex
```

Both installers detect ARM64 or Intel/AMD64, install the app and open Admin. You can close the terminal afterward. Smart Stage installs updates automatically on launch, before playback starts.

Prefer a ZIP? Download, extract and open the app. See the [manual installation notes](docs/user-guide.md#download-zips) for Mac permissions and Windows prerequisites.

| Mac | Windows |
| --- | --- |
| [Apple Silicon v2.0.0](https://github.com/arizzi74/Smart-Stage/releases/download/v2.0.0/smartstage-darwin-arm64.app.zip) | [ARM64](https://github.com/arizzi74/Smart-Stage/releases/latest/download/smartstage-windows-arm64.zip) |
| [Intel](https://github.com/arizzi74/Smart-Stage/releases/latest/download/smartstage-darwin-amd64.app.zip) | [Intel / AMD64](https://github.com/arizzi74/Smart-Stage/releases/latest/download/smartstage-windows-amd64.zip) |

## Start a show

1. Drop media from Finder or Explorer into Admin, or click **Choose Media…**.
2. Choose your audio output and stage display. Set cue labels, colors and an optional stage background.
3. Wait for the Cloudflare connection, or choose **Public gateway** or **Local network** under **Remote control → Connection settings**.
4. Scan the QR code with your phone or tablet and tap a cue to play. **Escape** stops playback and closes the stage.

Cloudflare is the default when no gateway is configured: no account or server is needed, and the HTTPS link changes when it reconnects. Existing gateway settings are preserved. Windows ARM64 uses gateway or LAN because Cloudflare has no official native helper for it.

## DMX lighting

Smart Stage v2.0.0 for Apple Silicon controls a [DMXino](https://github.com/arizzi74/DMXino) Wi-Fi DMX512 controller. Open **DMX Fixture** in Admin and pair using the controller’s local IP address and pairing code.

Use **Import DMX configuration** to load [base.smartstage-dmx.json](samples/base.smartstage-dmx.json). The sample has three fixture patches starting at channels 1, 9 and 17. Match the addresses and fader assignments to your fixtures.

Save fixture or global presets, then assign them to playlist cues. Global presets can fade their Master channels in and out with separate durations. Enable **Show DMX Section** to recall presets and use **BLACK** from the phone or tablet remote.

## Linux gateway

On your public Linux server (ARM64 or AMD64, with systemd):

```sh
curl -fsSL https://github.com/arizzi74/Smart-Stage/releases/latest/download/install-gateway.sh | sh
```

The installer offers existing nginx HTTPS sites, or Caddy if nginx is absent, and provides the URL and token for Admin. [Gateway setup](docs/gateway-install.md).

[User guide](docs/user-guide.md) · [Releases](https://github.com/arizzi74/Smart-Stage/releases) · [Known limits and verification](docs/release-verification.md)

## License

Smart Stage is licensed under the [MIT License](LICENSE). Third-party components retain their own licenses; see [third-party notices](docs/third-party-notices.md).
