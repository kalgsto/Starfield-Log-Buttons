# Changelog

All notable changes to the "Starfield Log Buttons" extension will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [v1.2.0] - 2026-11-30

### Added
- Extracted incremental byte-offset tail reader (`lib/logTailer.js`) with chunked reads, partial trailing-line buffering, and multi-byte UTF-8 boundary decoding.
- Added OneDrive-redirected Documents fallback detection (`OneDriveConsumer`, `OneDrive`, `~/OneDrive/Documents/...`) for default Starfield log discovery.
- Added Node unit test suite (`test/logTailer.test.js`) covering incremental appends, partial lines, UTF-8 chunk splits, log resets, path expansion, and OneDrive fallbacks.

### Changed
- Replaced per-tab full-file `readFileSync` polling with a single shared 500ms byte-offset poller that stops automatically when no filter tabs are open.
- Removed committed `.vsix` binaries from Git tracking and updated `.gitignore` / `.vscodeignore`.

### Fixed
- Fixed `LiveLogProvider` virtual document content memory leak when closing filter tabs or deactivating the extension.
- Fixed `context.subscriptions` growth when refreshing status bar items or custom filters.
- Removed duplicate `onDidChangeTextEditorSelection` mouse handler so `LogDocumentLinkProvider` alone handles clickable timestamps without firing twice.

## [v1.1.1] - 2026-09-20

### Added
- Added automatic expansion for `%USERPROFILE%`, `%USER%`, `%USERNAME%`, and `~`, plus auto-detection of `...\Logs\Script`.

## [v1.1.0] - 2026-09-20

### Added
- Added clickable timestamp hyperlinks in filtered views to jump directly to the matching line in `Papyrus.0.log`.
- Added Live / Pause autoscroll status bar toggle and automatic pause on manual upward scroll.
- Added automatic distinct status bar colors for custom filters.

### Changed
- Refactored log monitoring to track the active `Papyrus.0.log` with `fs.statSync` polling and automatic game-restart reset handling.

## [v1.0.0] - 2026-09-20

### Added
- Initial release with `Error` and `Warning` status bar filter buttons, live auto-scrolling virtual log views, custom filter management, and configurable log folder selection.
