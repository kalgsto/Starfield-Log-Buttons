# Starfield Log Buttons

VS Code extension that live streams and auto-scrolls your Starfield `Papyrus.0.log`, with search filter buttons in the status bar, clickable timestamp links, and Live/Pause autoscroll control.
<img width="2595" height="1946" alt="image" src="https://github.com/user-attachments/assets/07b6c0f6-09df-400b-8a43-ed4531ee3b34" />

---

## Features

- **Manage Filters & Live/Pause Controls**:
  - **Manage Filters** button sits on the left of your status bar
  - **Live/Pause** toggle sits next to Manage Filters and displays current autoscroll status (`$(play) Live` or `$(debug-pause) Paused`)
  - Scrolling up in any view automatically pauses autoscroll so you can inspect log entries without losing your place
  - Clicking the **Live/Pause** button resumes autoscroll and jumps the view back to the bottom
- **Clickable Timestamp Hyperlinks**:
  - Timestamps in filtered views (e.g. `[12:34:56]`) render as clickable document links
  - Clicking a timestamp opens `Papyrus.0.log` and jumps to that exact line and timestamp in the full log
- **Default Filters**:
  - **Error**: Opens a live view showing all lines containing `error:`
  - **Warning**: Opens a live view showing all lines containing `warning`
- **Dynamic Custom Filters**:
  - Add custom log filter searches (e.g. mod tags or script names)
  - Added custom filters automatically receive a distinct color on the status bar
- **Incremental Live Streaming & Auto-Scrolling**:
  - Filtered views load existing matching lines from `Papyrus.0.log`
  - A single shared byte-offset poller tails newly appended bytes every 500ms and fans matching lines out to all open filter views with zero idle polling when no filter tabs are open
- **Portable**:
  - Automatically resolves `%USERPROFILE%\Documents\My Games\Starfield\Logs\Script` and falls back to OneDrive-redirected Documents folders on Windows
  - Configure a custom log folder via **Starfield: Choose Papyrus Log Folder** or the `starfieldLogButtons.logDirectory` setting

---

## Installation

### Option A: Install from `.vsix` Package (Recommended)

1. Download **`starfield-log-buttons-1.2.0.vsix`** from the [Releases](https://github.com/kalgsto/Starfield-Log-Buttons/releases) page
2. In VS Code, open the Extensions view (`Ctrl+Shift+X`)
3. Click the `...` menu in the top-right corner of the Extensions panel and select **Install from VSIX...**
4. Select `starfield-log-buttons-1.2.0.vsix`

### Option B: Install from GitHub Repository Source

1. Clone or download this repository
2. In VS Code, press `Ctrl+Shift+P` and run **Developer: Install Extension from Location...**
3. Select the repository root folder

---

## How to Use

1. Click any filter button in the status bar (**Error**, **Warning**, or your custom buttons)
2. A virtual log view tab (`starfield-log:...`) opens showing filtered log lines
3. As Starfield writes new lines to `Papyrus.0.log`, matching lines appear in real time and the editor auto-scrolls
4. **Click any timestamp** (e.g. `[01:23:45]`) to jump directly to that line inside `Papyrus.0.log`
5. **Scroll up** at any time to pause autoscroll; click the **Live/Pause** button on the status bar to resume live streaming and jump back to the bottom

### Managing Custom Filters

- Click **Manage Filters** on the left side of the status bar
- Choose **Add a custom filter**:
  - Enter the button label (e.g. `MyMod`)
  - Enter the search text to match (e.g. `[MyMod]`)
  - The button is added to the status bar with a distinct color
- Choose **Remove a custom filter** to delete an existing custom filter

---

## License

MIT
