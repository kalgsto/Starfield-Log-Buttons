const vscode = require("vscode");
const fs = require("fs");
const os = require("os");
const path = require("path");

const LOG_FILE = "Papyrus.0.log";
let customFilterDisposables = [];
let statusBarItems = [];
let livePauseStatusBarItem = null;
let isAutoscrollEnabled = true;
const liveViews = new Map();
const lastProgrammaticScrollTime = new Map();

// Color palette for automatically assigning distinct, vibrant colors to custom filters
const DEFAULT_FILTER_COLORS = ["#ff5555", "#ffd93d"];
const CUSTOM_FILTER_PALETTE = [
    "#50fa7b", // Mint Green
    "#8be9fd", // Sky Cyan
    "#bd93f9", // Purple / Lavender
    "#ff79c6", // Pink / Magenta
    "#59c2ff", // Vivid Blue
    "#ff9e64", // Peach / Tangerine
    "#4ee5c2", // Teal / Turquoise
    "#b3e635", // Lime Green
    "#bb9af7", // Orchid
    "#7dcfff", // Ice Blue
    "#e1acff", // Light Violet
    "#ff8a65", // Coral Orange
    "#2ac3de", // Cyan Blue
    "#7aa2f7"  // Cornflower Blue
];

function assignUniqueColor(existingFilters) {
    const usedColors = new Set([
        ...DEFAULT_FILTER_COLORS.map(c => c.toLowerCase()),
        ...existingFilters.map(f => (f.color || "").toLowerCase()).filter(Boolean)
    ]);
    for (const color of CUSTOM_FILTER_PALETTE) {
        if (!usedColors.has(color.toLowerCase())) {
            return color;
        }
    }
    const index = existingFilters.length;
    const hue = (index * 137.5 + 45) % 360;
    return `hsl(${Math.round(hue)}, 80%, 65%)`;
}

class LiveLogProvider {
    constructor() {
        this.contents = new Map();
        this.emitter = new vscode.EventEmitter();
        this.onDidChange = this.emitter.event;
    }

    provideTextDocumentContent(uri) {
        return this.contents.get(uri.toString()) || "";
    }

    update(uri, content) {
        this.contents.set(uri.toString(), content);
        this.emitter.fire(uri);
    }
}

const liveLogProvider = new LiveLogProvider();

const timestampDecorationType = vscode.window.createTextEditorDecorationType({
    color: "#59c2ff",
    cursor: "pointer",
    textDecoration: "underline dotted #59c2ff66"
});

function applyTimestampDecorations(editor) {
    if (!editor || !editor.document || editor.document.uri.scheme !== "starfield-log") {
        return;
    }
    const doc = editor.document;
    const decorations = [];
    const timestampRegex = /^\s*\[([^\]]*\d{1,2}:\d{2}:\d{2}[^\]]*)\]/;
    const lineCount = doc.lineCount;
    for (let i = 0; i < lineCount; i++) {
        const text = doc.lineAt(i).text;
        const match = timestampRegex.exec(text);
        if (match) {
            const startCol = text.indexOf("[");
            const endCol = text.indexOf("]", startCol) + 1;
            decorations.push(new vscode.Range(i, startCol, i, endCol));
        }
    }
    editor.setDecorations(timestampDecorationType, decorations);
}

function updateDecorationsForUri(uri) {
    for (const editor of vscode.window.visibleTextEditors) {
        if (editor.document.uri.toString() === uri.toString()) {
            applyTimestampDecorations(editor);
        }
    }
}

class LogDocumentLinkProvider {
    provideDocumentLinks(document) {
        if (document.uri.scheme !== "starfield-log") {
            return [];
        }
        const links = [];
        const lineCount = document.lineCount;
        const timestampRegex = /^\s*\[([^\]]*\d{1,2}:\d{2}:\d{2}[^\]]*)\]/;

        for (let i = 0; i < lineCount; i++) {
            const line = document.lineAt(i);
            const text = line.text;
            const match = timestampRegex.exec(text);
            if (match) {
                const startCol = text.indexOf("[");
                const endCol = text.indexOf("]", startCol) + 1;
                const range = new vscode.Range(
                    new vscode.Position(i, startCol),
                    new vscode.Position(i, endCol)
                );
                const timestamp = match[1];
                const fullLineText = text;

                const args = encodeURIComponent(
                    JSON.stringify([
                        {
                            timestamp: `[${timestamp}]`,
                            lineText: fullLineText
                        }
                    ])
                );
                const target = vscode.Uri.parse(
                    `command:starfieldLogButtons.jumpToLog?${args}`
                );
                const link = new vscode.DocumentLink(range, target);
                link.tooltip = `Jump to [${timestamp}] in Papyrus.0.log`;
                links.push(link);
            }
        }
        return links;
    }
}

function expandPath(inputPath) {
    if (!inputPath) {
        return "";
    }
    let expanded = inputPath.replace(/%([^%]+)%/g, (_, name) => {
        const upper = name.toUpperCase();
        if (upper === "USER") {
            return process.env.USERPROFILE || process.env.HOME || os.homedir();
        }
        return process.env[name] || process.env[upper] || `%${name}%`;
    });
    if (expanded.startsWith("~")) {
        expanded = path.join(os.homedir(), expanded.slice(1));
    }
    return path.normalize(expanded);
}

function getLogDirectory() {
    const configuredDirectory = vscode.workspace
        .getConfiguration("starfieldLogButtons")
        .get("logDirectory", "");
    const raw = configuredDirectory.trim();
    if (raw) {
        const expanded = expandPath(raw);
        if (!fs.existsSync(path.join(expanded, LOG_FILE)) && fs.existsSync(path.join(expanded, "Script", LOG_FILE))) {
            return path.join(expanded, "Script");
        }
        return expanded;
    }
    return path.join(
        os.homedir(),
        "Documents",
        "My Games",
        "Starfield",
        "Logs",
        "Script"
    );
}

function readLogDelta(logPath, session) {
    if (!fs.existsSync(logPath)) {
        return { exists: false, content: "", newLines: [] };
    }
    const stat = fs.statSync(logPath);
    if (session.lastMtime === stat.mtimeMs && session.lastSize === stat.size) {
        return { exists: true, content: session.lastContent, newLines: [] };
    }
    session.lastMtime = stat.mtimeMs;
    session.lastSize = stat.size;

    const content = fs.readFileSync(logPath, "utf8");
    const delta = (session.lastContent && content.startsWith(session.lastContent))
        ? content.slice(session.lastContent.length)
        : content;
    const isReset = session.lastContent && !content.startsWith(session.lastContent);
    const newLines = delta.split(/\r?\n/);
    return { exists: true, content, newLines, isReset };
}

function isLogDocument(doc) {
    if (!doc) {
        return false;
    }
    if (doc.uri && doc.uri.scheme === "starfield-log") {
        return true;
    }
    const fileName = doc.fileName || "";
    if (path.basename(fileName).toLowerCase() === LOG_FILE.toLowerCase()) {
        return true;
    }
    return false;
}

function scrollEditorToBottom(editor) {
    if (!editor || !editor.document) {
        return;
    }
    const doc = editor.document;
    const lineCount = doc.lineCount;
    if (lineCount <= 0) {
        return;
    }
    const lastLine = lineCount - 1;
    const lastCol = (doc.lineAt(lastLine).text || "").length;
    const endPosition = new vscode.Position(lastLine, lastCol);
    const range = new vscode.Range(endPosition, endPosition);

    lastProgrammaticScrollTime.set(doc.uri.toString(), Date.now() + 1000);

    editor.revealRange(range, vscode.TextEditorRevealType.Default);

    if (vscode.window.activeTextEditor && vscode.window.activeTextEditor.document.uri.toString() === doc.uri.toString()) {
        editor.selection = new vscode.Selection(endPosition, endPosition);
    }
}

function revealLiveLog(uri, lineCount) {
    if (!isAutoscrollEnabled) {
        return;
    }
    const editor = vscode.window.visibleTextEditors.find(
        candidate => candidate.document.uri.toString() === uri.toString()
    );
    if (editor && lineCount > 0) {
        scrollEditorToBottom(editor);
    }
}

function updateLivePauseButton() {
    if (!livePauseStatusBarItem) {
        return;
    }
    if (isAutoscrollEnabled) {
        livePauseStatusBarItem.text = "$(play) Live";
        livePauseStatusBarItem.tooltip = "Starfield logs: Autoscroll is LIVE (Click to Pause)";
        livePauseStatusBarItem.color = "#50fa7b";
    } else {
        livePauseStatusBarItem.text = "$(debug-pause) Paused";
        livePauseStatusBarItem.tooltip = "Starfield logs: Autoscroll is PAUSED (Click to Resume & Snap to Bottom)";
        livePauseStatusBarItem.color = "#ffd93d";
    }
}

function scrollToBottomAllVisibleViews() {
    for (const editor of vscode.window.visibleTextEditors) {
        if (isLogDocument(editor.document)) {
            scrollEditorToBottom(editor);
        }
    }
}

function setAutoscrollEnabled(enabled) {
    isAutoscrollEnabled = enabled;
    updateLivePauseButton();
    if (isAutoscrollEnabled) {
        scrollToBottomAllVisibleViews();
    }
}

function toggleAutoscroll() {
    setAutoscrollEnabled(!isAutoscrollEnabled);
}

function lineMatchesMarker(line, marker) {
    if (!marker) {
        return true;
    }
    return line.toLowerCase().includes(marker.toLowerCase());
}

async function jumpToLog(arg) {
    let target = arg;
    if (typeof target === "string") {
        try {
            target = JSON.parse(decodeURIComponent(target));
        } catch (_) {
            try {
                target = JSON.parse(target);
            } catch (__) {}
        }
    }
    if (Array.isArray(target)) {
        target = target[0];
    }

    const logDirectory = getLogDirectory();
    const logPath = path.join(logDirectory, LOG_FILE);
    if (!fs.existsSync(logPath)) {
        void vscode.window.showErrorMessage(`Papyrus.0.log not found in ${logDirectory}`);
        return;
    }

    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(logPath));
    const editor = await vscode.window.showTextDocument(doc, { preview: false });

    if (!target) {
        return;
    }

    const timestamp = target.timestamp || "";
    const lineText = target.lineText || "";

    let foundLineIndex = -1;
    const lineCount = doc.lineCount;

    if (lineText) {
        for (let i = 0; i < lineCount; i++) {
            if (doc.lineAt(i).text === lineText) {
                foundLineIndex = i;
                break;
            }
        }
        if (foundLineIndex === -1) {
            const trimmed = lineText.trim();
            for (let i = 0; i < lineCount; i++) {
                if (doc.lineAt(i).text.trim() === trimmed) {
                    foundLineIndex = i;
                    break;
                }
            }
        }
    }

    if (foundLineIndex === -1 && timestamp) {
        for (let i = 0; i < lineCount; i++) {
            if (doc.lineAt(i).text.includes(timestamp)) {
                foundLineIndex = i;
                break;
            }
        }
    }

    if (foundLineIndex !== -1) {
        setAutoscrollEnabled(false);
        const pos = new vscode.Position(foundLineIndex, 0);
        lastProgrammaticScrollTime.set(doc.uri.toString(), Date.now() + 1000);
        editor.selection = new vscode.Selection(pos, pos);
        editor.revealRange(
            new vscode.Range(pos, pos),
            vscode.TextEditorRevealType.InCenter
        );
    } else {
        void vscode.window.showInformationMessage(
            `Could not find timestamp ${timestamp} in Papyrus.0.log.`
        );
    }
}

async function updateLiveView(session, initial) {
    const logDirectory = getLogDirectory();
    const logPath = path.join(logDirectory, LOG_FILE);
    const { exists, content, newLines, isReset } = readLogDelta(logPath, session);
    if (!exists) {
        if (initial) {
            void vscode.window.showErrorMessage(`Papyrus.0.log not found in ${logDirectory}`);
        }
        return false;
    }
    session.lastContent = content;
    if (isReset) {
        session.content = "";
    }
    const matchingLines = newLines.filter(line => lineMatchesMarker(line, session.marker));
    if (matchingLines.length === 0 && !initial && !isReset) {
        return true;
    }
    if (matchingLines.length > 0 || isReset) {
        if (matchingLines.length > 0) {
            session.content += `${matchingLines.join("\r\n")}\r\n`;
        }
        liveLogProvider.update(session.uri, session.content);
        updateDecorationsForUri(session.uri);
        if (isAutoscrollEnabled && matchingLines.length > 0) {
            setTimeout(() => revealLiveLog(session.uri, matchingLines.length), 0);
        }
    }
    return true;
}

async function openFilteredLog(label, marker) {
    const uri = vscode.Uri.parse(
        `starfield-log:${encodeURIComponent(`${label}-${Date.now()}`)}.log`
    );
    const session = {
        uri,
        marker,
        content: "",
        lastContent: "",
        lastSize: -1,
        lastMtime: -1,
        timer: null
    };
    liveViews.set(uri.toString(), session);
    lastProgrammaticScrollTime.set(uri.toString(), Date.now() + 1000);
    if (!await updateLiveView(session, true)) {
        liveViews.delete(uri.toString());
        return;
    }
    const document = await vscode.workspace.openTextDocument(uri);
    const editor = await vscode.window.showTextDocument(document, { preview: false });
    if (editor) {
        applyTimestampDecorations(editor);
        if (isAutoscrollEnabled) {
            scrollEditorToBottom(editor);
            setTimeout(() => scrollEditorToBottom(editor), 100);
        }
    }
    session.timer = setInterval(() => {
        void updateLiveView(session, false);
    }, 500);
}

function getCustomFilters() {
    return vscode.workspace.getConfiguration("starfieldLogButtons").get("customFilters", []);
}

function commandIdForFilter(id) {
    return `starfieldLogButtons.customFilter.${id}`;
}

function registerCustomFilters(context) {
    customFilterDisposables.forEach(disposable => disposable.dispose());
    customFilterDisposables = [];
    for (const filter of getCustomFilters()) {
        customFilterDisposables.push(
            vscode.commands.registerCommand(
                commandIdForFilter(filter.id),
                () => openFilteredLog(filter.name || "Filter", filter.criteria)
            )
        );
    }
    context.subscriptions.push(...customFilterDisposables);
}

function refreshStatusBarItems(context) {
    statusBarItems.forEach(item => item.dispose());
    statusBarItems = [];
    livePauseStatusBarItem = null;

    // Status bar button hierarchy:
    // Manage Filters: Leftmost (1000)
    // Live / Pause: Immediately to the right of Manage Filters (995)
    // Error: (990)
    // Warning: (980)
    // Custom Filters: (970, 960, ...)
    const manageFiltersItem = vscode.window.createStatusBarItem(
        vscode.StatusBarAlignment.Left,
        1000
    );
    manageFiltersItem.text = "$(filter) Manage Filters";
    manageFiltersItem.tooltip = "Starfield: Manage custom log filters";
    manageFiltersItem.command = "starfieldLogButtons.manageFilters";
    manageFiltersItem.show();
    statusBarItems.push(manageFiltersItem);
    context.subscriptions.push(manageFiltersItem);

    livePauseStatusBarItem = vscode.window.createStatusBarItem(
        vscode.StatusBarAlignment.Left,
        995
    );
    livePauseStatusBarItem.command = "starfieldLogButtons.toggleLivePause";
    updateLivePauseButton();
    livePauseStatusBarItem.show();
    statusBarItems.push(livePauseStatusBarItem);
    context.subscriptions.push(livePauseStatusBarItem);

    const standardButtons = [
        {
            label: "Error",
            command: "starfieldLogButtons.error",
            color: "#ff5555",
            tooltip: "Starfield log: Filter 'error:'",
            priority: 990
        },
        {
            label: "Warning",
            command: "starfieldLogButtons.warning",
            color: "#ffd93d",
            tooltip: "Starfield log: Filter 'warning'",
            priority: 980
        }
    ];

    standardButtons.forEach(btn => {
        const item = vscode.window.createStatusBarItem(
            vscode.StatusBarAlignment.Left,
            btn.priority
        );
        item.text = `$(filter) ${btn.label}`;
        item.tooltip = btn.tooltip;
        item.command = btn.command;
        item.color = btn.color;
        item.show();
        statusBarItems.push(item);
        context.subscriptions.push(item);
    });

    const customFilters = getCustomFilters();
    customFilters.forEach((filter, index) => {
        const color = filter.color || CUSTOM_FILTER_PALETTE[index % CUSTOM_FILTER_PALETTE.length];
        const item = vscode.window.createStatusBarItem(
            vscode.StatusBarAlignment.Left,
            970 - (index * 10)
        );
        item.text = `$(filter) ${filter.name}`;
        item.tooltip = `Starfield log: Filter '${filter.criteria}'`;
        item.command = commandIdForFilter(filter.id);
        item.color = color;
        item.show();
        statusBarItems.push(item);
        context.subscriptions.push(item);
    });
}

async function saveCustomFilters(filters) {
    await vscode.workspace.getConfiguration("starfieldLogButtons").update(
        "customFilters",
        filters,
        vscode.ConfigurationTarget.Global
    );
}

async function manageFilters(context) {
    const filters = getCustomFilters();
    const action = await vscode.window.showQuickPick(
        ["Add a custom filter", ...(filters.length ? ["Remove a custom filter"] : [])],
        { placeHolder: "Choose a custom filter action" }
    );
    if (!action) {
        return;
    }

    if (action === "Add a custom filter") {
        const name = await vscode.window.showInputBox({
            prompt: "Button name",
            placeHolder: "For example: DarkStar or Ship repairs",
            validateInput: value => value.trim() ? undefined : "Enter a button name."
        });
        if (!name) {
            return;
        }
        const criteria = await vscode.window.showInputBox({
            prompt: "Text to find in Papyrus.0.log",
            placeHolder: "For example: [DS.TGO] or MyScript",
            validateInput: value => value ? undefined : "Enter search text."
        });
        if (!criteria) {
            return;
        }
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const color = assignUniqueColor(filters);
        const filter = { id, name: name.trim(), criteria, color };
        await saveCustomFilters([...filters, filter]);
        registerCustomFilters(context);
        refreshStatusBarItems(context);
        void vscode.window.showInformationMessage(`Added filter "${filter.name}".`);
        return;
    }

    const selected = await vscode.window.showQuickPick(
        filters.map(filter => ({
            label: filter.name,
            description: `Filter: "${filter.criteria}"`,
            detail: `Color: ${filter.color || "Auto"}`,
            filter
        })),
        { placeHolder: "Choose a custom filter to remove" }
    );
    if (!selected) {
        return;
    }
    await saveCustomFilters(filters.filter(filter => filter.id !== selected.filter.id));
    registerCustomFilters(context);
    refreshStatusBarItems(context);
    void vscode.window.showInformationMessage(`Removed filter "${selected.filter.name}".`);
}

async function chooseLogDirectory() {
    const selected = await vscode.window.showOpenDialog({
        canSelectFiles: false,
        canSelectFolders: true,
        canSelectMany: false,
        openLabel: "Use Papyrus log folder",
        title: "Choose the folder containing Papyrus.0.log"
    });
    if (!selected || selected.length === 0) {
        return;
    }
    await vscode.workspace.getConfiguration("starfieldLogButtons").update(
        "logDirectory",
        selected[0].fsPath,
        vscode.ConfigurationTarget.Global
    );
    void vscode.window.showInformationMessage(`Papyrus log folder set to ${selected[0].fsPath}.`);
}

function activate(context) {
    context.subscriptions.push(
        vscode.workspace.registerTextDocumentContentProvider("starfield-log", liveLogProvider),
        vscode.languages.registerDocumentLinkProvider(
            { scheme: "starfield-log" },
            new LogDocumentLinkProvider()
        ),
        vscode.workspace.onDidCloseTextDocument(doc => {
            const uriStr = doc.uri.toString();
            if (liveViews.has(uriStr)) {
                const session = liveViews.get(uriStr);
                if (session && session.timer) {
                    clearInterval(session.timer);
                }
                liveViews.delete(uriStr);
            }
            lastProgrammaticScrollTime.delete(uriStr);
        }),
        vscode.window.onDidChangeTextEditorVisibleRanges(event => {
            if (!isLogDocument(event.textEditor.document)) {
                return;
            }
            const uriStr = event.textEditor.document.uri.toString();
            const suppressUntil = lastProgrammaticScrollTime.get(uriStr) || 0;
            if (Date.now() < suppressUntil) {
                return;
            }
            if (!event.visibleRanges || event.visibleRanges.length === 0) {
                return;
            }
            const lastVisibleLine = Math.max(...event.visibleRanges.map(r => r.end.line));
            const docLastLine = event.textEditor.document.lineCount - 1;

            // User manually scrolled up away from bottom -> Pause autoscroll
            if (lastVisibleLine < docLastLine - 3) {
                if (isAutoscrollEnabled) {
                    setAutoscrollEnabled(false);
                }
            }
        }),
        vscode.window.onDidChangeTextEditorSelection(event => {
            if (event.textEditor.document.uri.scheme !== "starfield-log") {
                return;
            }
            if (event.kind !== vscode.TextEditorSelectionChangeKind.Mouse) {
                return;
            }
            if (event.selections.length !== 1 || !event.selections[0].isEmpty) {
                return;
            }
            const pos = event.selections[0].active;
            const lineText = event.textEditor.document.lineAt(pos.line).text;
            const timestampRegex = /^\s*\[([^\]]*\d{1,2}:\d{2}:\d{2}[^\]]*)\]/;
            const match = timestampRegex.exec(lineText);
            if (match) {
                const startCol = lineText.indexOf("[");
                const endCol = lineText.indexOf("]", startCol) + 1;
                if (pos.character >= startCol && pos.character <= endCol) {
                    const timestamp = match[1];
                    void jumpToLog({
                        timestamp: `[${timestamp}]`,
                        lineText
                    });
                }
            }
        }),
        vscode.window.onDidChangeVisibleTextEditors(editors => {
            for (const editor of editors) {
                if (editor.document.uri.scheme === "starfield-log") {
                    applyTimestampDecorations(editor);
                }
            }
        }),
        vscode.window.onDidChangeActiveTextEditor(editor => {
            if (editor && editor.document.uri.scheme === "starfield-log") {
                applyTimestampDecorations(editor);
            }
        }),
        new vscode.Disposable(() => {
            liveViews.forEach(session => {
                if (session.timer) {
                    clearInterval(session.timer);
                }
            });
            liveViews.clear();
        })
    );

    registerCustomFilters(context);
    refreshStatusBarItems(context);

    context.subscriptions.push(
        vscode.workspace.onDidChangeConfiguration(event => {
            if (event.affectsConfiguration("starfieldLogButtons.customFilters")) {
                registerCustomFilters(context);
                refreshStatusBarItems(context);
            }
        })
    );

    context.subscriptions.push(
        vscode.commands.registerCommand("starfieldLogButtons.error", () => openFilteredLog("Error", "error:")),
        vscode.commands.registerCommand("starfieldLogButtons.warning", () => openFilteredLog("Warning", "warning")),
        vscode.commands.registerCommand("starfieldLogButtons.manageFilters", () => manageFilters(context)),
        vscode.commands.registerCommand("starfieldLogButtons.chooseLogDirectory", chooseLogDirectory),
        vscode.commands.registerCommand("starfieldLogButtons.toggleLivePause", toggleAutoscroll),
        vscode.commands.registerCommand("starfieldLogButtons.jumpToLog", jumpToLog)
    );
}

function deactivate() {
    liveViews.forEach(session => {
        if (session.timer) {
            clearInterval(session.timer);
        }
    });
    liveViews.clear();
    statusBarItems.forEach(item => item.dispose());
    statusBarItems = [];
    livePauseStatusBarItem = null;
    customFilterDisposables.forEach(d => d.dispose());
    customFilterDisposables = [];
    lastProgrammaticScrollTime.clear();
    timestampDecorationType.dispose();
}

exports.activate = activate;
exports.deactivate = deactivate;
