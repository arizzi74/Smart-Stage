Smart Stage v1.9.4 expands **DMX Fixture** in local Admin on Apple Silicon Macs.

- Smart Stage saves the DMXino address and six-digit pairing code after a successful connection. It tries the saved controller on launch for up to 60 seconds. Afterward, open **DMX Fixture** and press **Connect** to retry with the saved fields.
- Create named fixtures with eight faders each. Set a start channel and label individual faders. Save the current levels as a fixture preset and recall it to apply those levels to its channels.
- In **Edit fixture**, mark the fixture's physical dimmer channel as **Master**. **Fade out** lowers the marked channels to zero, and **Fade in to preset** raises or lowers them to the selected preset's values. Choose a fade duration from 0.1 to 10 seconds.
- Enable **Fade in on recall** or **Fade out on recall** per preset. Recall sets the non-master channels first, then fades increasing or decreasing master channels over one second according to the preset flags.
- The `default` mixer configuration saves your fixtures, channel labels, Master flags and presets. Use **Save configuration as** to copy it to a new name. Switching configurations opens the saved layout. Use Recall or a fade to change the lights.

Quit and reopen Smart Stage to update before playback. DMXino tests use a simulated controller. Physical fixture testing is pending.
