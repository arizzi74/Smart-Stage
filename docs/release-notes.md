Smart Stage v1.9.5 adds BLACK and portable DMX configurations for Apple Silicon Macs.

- **BLACK** sits beside STOP in Admin and beside Close in DMX Fixture. It interrupts running DMX fades and sets the Master channels to zero on fixtures with a Master, preserving their other settings. The other DMX channels are set to zero.
- **Global DMX presets** capture the live levels of every channel assigned to a fixture in the current configuration. Recall restores those levels together. Presets use the saved DMX channel numbers that are still assigned in that configuration.
- **Export DMX configuration** writes the selected layout and its fixture and global presets to a `.smartstage-dmx.json` file. Import opens it as a separate configuration and keeps the local DMXino connection details private.

Quit and reopen Smart Stage to install this Apple Silicon update before playback. DMX behavior was tested with a simulated controller. Physical fixture testing is pending.
