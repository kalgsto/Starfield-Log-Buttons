# Starfield Log Buttons

VS Code extension that live streams and auto-scrolls your Starfield `Papyrus.0.log`, with search filter buttons in the status bar, clickable timestamp links, and Live/Pause autoscroll control.
<img width="2595" height="1946" alt="image" src="https://github.com/user-attachments/assets/07b6c0f6-09df-400b-8a43-ed4531ee3b34" />

---

## Features

- **Manage Filters & Live/Pause Controls**:
  - **Manage Filters** button justifies to the left of your status bar
  - **Live/Pause** next to Manage Filters, toggle which displays current autoscroll status (`$(play) Live` or `$(debug-pause) Paused`)
  - Scrolling up in any view automatically pauses autoscroll so you can inspect logs without being slammed viciously to the bottom
  - Clicking the **Live/Pause** button toggles autoscroll snaps the view back to the bottom when switched to Live
- **Clickable Timestamp Hyperlinks**:
  - Timestamps in filtered views (e.g. `[12:34:56]`) are clickable links- woot!
  - Clicking a timestamp opens `Papyrus.0.log` directly and jumps to that exact line and timestamp in the full log
- **Default Filters**:
  - **Error**: Opens a live view showing all lines with `error:`
  - **Warning**: Opens a live view showing all lines with `warning`
- **Dynamic Custom Filters**:
  - Add custom log filter searches (e.g. `YourMod`, `OtherDudesMod`, mod tags, script names)
  - Added custom filters automatically get a shiny **unique color** on the status bar
- **Live Streaming & Auto-Scrolling**:
  - Filtered views load existing lines from `Papyrus.0.log`
  - After opening, `Papyrus.0.log` is polled every 500ms; new matching lines are streamed in real time and automatically scrolled to the bottom
- **Portable**:
  - Resolves `%USERPROFILE%\Documents\My Games\Starfield\Logs\Script` with your username and drive
  - You can set a custom log folder by using the **Starfield: Choose Papyrus Log Folder** command or `starfieldLogButtons.logDirectory` setting

---

## Installation

### Option A: Install from `.vsix` Package (Recommended)

1. Download the `starfield-log-buttons-1.1.1.vsix` file from the repository releases
2. In VS Code, open the Extensions view (`Ctrl+Shift+X`)
3. Click the `...` menu in the top-right corner of the Extensions panel, select **Install from VSIX...**
4. Select `starfield-log-buttons-1.1.1.vsix`

### Option B: Install from GitHub Repository Source

1. Clone or download this repository
2. In VS Code, press `Ctrl+Shift+P` and run **Developer: Install Extension from Location...**
3. Select the repository root folder

---

## How to Use

1. Click any filter button in the status bar (**Error**, **Warning**, or your custom buttons)
2. A virtual log view tab (`starfield-log:...`) opens showing filtered log lines
3. As Starfield writes new lines to `Papyrus.0.log`, matching lines appear in real time and the editor auto-scrolls
4. **Click any timestamp** (e.g. `[01:23:45]`) to jump straight to that line inside `Papyrus.0.log`.
5. **Scroll up** at any time to pause autoscroll. Click the **Live/Pause** button on the status bar to resume live streaming and snap back to reality. Err, to the bottom

### Managing Custom Filters

- Click **Manage Filters** on the left side of the status bar
- Choose **Add a custom filter**:
  - Enter the button label (e.g., `YourMod`)
  - Enter the search text to match (e.g., `YourMod`)
  - The button is added to the status bar with a unique color, and the button label you entered
- Choose **Remove a custom filter** to remove a custom filter (shocking, I know!)

---

## License

MIT


