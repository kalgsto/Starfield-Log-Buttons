# Change Log

All notable changes to the "Starfield Log Buttons" extension will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.1.1] - 2026-09-20
### Added
- **Environment Variable & Path Flexibility**: Added automatic expansion for `%USERPROFILE%`, `%USER%`, `%USERNAME%`, and `~`, and auto-detection of `...\Logs\Script`.

---

## [1.1.0] - 2026-09-20

### Added
- **Clickable Timestamp Hyperlinks**: Left-click any timestamp (e.g. `[12:34:56]`) in a filtered view to instantly jump directly to that line in `Papyrus.0.log`.
- **Live / Pause Autoscroll Control**: Added status bar toggle (`Live` / `Paused`) immediately next to `Manage Filters`.
- **Manual Scroll Detection**: Scrolling up in any view automatically pauses autoscroll so you don't lose your place.
- **Custom Filter Colors**: Custom filters automatically receive distinct, vibrant status bar colors.

### Changed
- Refactored log monitoring to focus exclusively on active `Papyrus.0.log`.
- High-efficiency `fs.statSync` polling to minimize CPU and battery usage.
- Handled game restart log resets seamlessly.

---

## [1.0.0] - 2026-09-20

### Initial Release
- Status bar buttons for `Error` and `Warning` filters.
- Real-time live log polling and auto-scroll virtual document provider (`starfield-log:` scheme).
- Custom filter management (Add / Remove) via status bar and command palette.
- Configurable log directory with folder picker dialog.
