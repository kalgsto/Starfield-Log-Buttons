const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
    expandPath,
    resolveDefaultLogDirectory,
    lineMatchesMarker,
    IncrementalLogReader
} = require("../lib/logTailer");

function makeTempDir() {
    return fs.mkdtempSync(path.join(os.tmpdir(), "starfield-log-buttons-test-"));
}

test("IncrementalLogReader reads incrementally without re-reading previous bytes", () => {
    const dir = makeTempDir();
    const logPath = path.join(dir, "Papyrus.0.log");
    try {
        const reader = new IncrementalLogReader();

        assert.deepEqual(reader.poll(logPath), {
            exists: false,
            isReset: false,
            lines: []
        });

        fs.writeFileSync(logPath, "[00:00:01] error: first\r\n[00:00:02] info: second\r\n", "utf8");
        const first = reader.poll(logPath);
        assert.equal(first.exists, true);
        assert.equal(first.isReset, false);
        assert.deepEqual(first.lines, ["[00:00:01] error: first", "[00:00:02] info: second"]);
        const offsetAfterFirst = reader.offset;
        assert.ok(offsetAfterFirst > 0);

        const idle = reader.poll(logPath);
        assert.deepEqual(idle, { exists: true, isReset: false, lines: [] });
        assert.equal(reader.offset, offsetAfterFirst);

        fs.appendFileSync(logPath, "[00:00:03] warning: third\r\n", "utf8");
        const second = reader.poll(logPath);
        assert.equal(second.exists, true);
        assert.equal(second.isReset, false);
        assert.deepEqual(second.lines, ["[00:00:03] warning: third"]);
        assert.ok(reader.offset > offsetAfterFirst);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("IncrementalLogReader buffers mid-line partial flushes until newline arrives", () => {
    const dir = makeTempDir();
    const logPath = path.join(dir, "Papyrus.0.log");
    try {
        const reader = new IncrementalLogReader();

        fs.writeFileSync(logPath, "[00:01:00] error: complete\n[00:01:01] error: part", "utf8");
        const r1 = reader.poll(logPath);
        assert.deepEqual(r1.lines, ["[00:01:00] error: complete"]);
        assert.equal(reader.remainder, "[00:01:01] error: part");

        fs.appendFileSync(logPath, "ial line finished\r\n", "utf8");
        const r2 = reader.poll(logPath);
        assert.equal(r2.isReset, false);
        assert.deepEqual(r2.lines, ["[00:01:01] error: partial line finished"]);
        assert.equal(reader.remainder, "");
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("IncrementalLogReader decodes multi-byte UTF-8 across chunk and poll boundaries cleanly", () => {
    const dir = makeTempDir();
    const logPath = path.join(dir, "Papyrus.0.log");
    try {
        const reader = new IncrementalLogReader({ chunkSize: 3 });
        const line1 = "[00:02:00] café 日本語 🚀 error: test";
        const line1Buf = Buffer.from(`${line1}\n`, "utf8");

        fs.writeFileSync(logPath, line1Buf);
        const r1 = reader.poll(logPath);
        assert.deepEqual(r1.lines, [line1]);
        assert.equal(r1.lines[0].includes("\uFFFD"), false);

        // Split a 4-byte UTF-8 rocket emoji across two separate polls
        const rocket = Buffer.from("🚀", "utf8");
        assert.equal(rocket.length, 4);
        fs.appendFileSync(logPath, Buffer.concat([Buffer.from("[00:02:01] "), rocket.subarray(0, 2)]));
        const r2 = reader.poll(logPath);
        assert.deepEqual(r2.lines, []);

        fs.appendFileSync(logPath, Buffer.concat([rocket.subarray(2), Buffer.from(" done\n", "utf8")]));
        const r3 = reader.poll(logPath);
        assert.deepEqual(r3.lines, ["[00:02:01] 🚀 done"]);
        assert.equal(r3.lines[0].includes("\uFFFD"), false);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("IncrementalLogReader detects truncation and header replacement resets without false positives on small growth", () => {
    const dir = makeTempDir();
    const logPath = path.join(dir, "Papyrus.0.log");
    try {
        const reader = new IncrementalLogReader();

        // Small initial file (< 128 bytes) growing past 128 bytes must NOT reset
        fs.writeFileSync(logPath, "[00:00:01] start\n", "utf8");
        assert.equal(reader.poll(logPath).isReset, false);

        const filler = "[00:00:02] " + "x".repeat(200) + "\n";
        fs.appendFileSync(logPath, filler, "utf8");
        const grown = reader.poll(logPath);
        assert.equal(grown.isReset, false);
        assert.equal(grown.lines.length, 1);

        // Truncation (new shorter file) triggers reset
        fs.writeFileSync(logPath, "[00:00:01] restarted\n", "utf8");
        const truncated = reader.poll(logPath);
        assert.equal(truncated.isReset, true);
        assert.deepEqual(truncated.lines, ["[00:00:01] restarted"]);

        // Same-or-larger file with different header triggers reset
        fs.writeFileSync(logPath, "[99:99:99] brand new session log line\n", "utf8");
        const replaced = reader.poll(logPath);
        assert.equal(replaced.isReset, true);
        assert.deepEqual(replaced.lines, ["[99:99:99] brand new session log line"]);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("resolveDefaultLogDirectory checks standard Documents first then OneDrive fallbacks", () => {
    const home = path.join("D:", "Profiles", "Player");
    const suffix = path.join("Documents", "My Games", "Starfield", "Logs", "Script");
    const std = path.normalize(path.join(home, suffix));
    const odConsumer = path.normalize(path.join("D:", "ODConsumer", suffix));
    const odGeneric = path.normalize(path.join("D:", "ODGeneric", suffix));
    const odHome = path.normalize(path.join(home, "OneDrive", suffix));

    const env = {
        OneDriveConsumer: path.join("D:", "ODConsumer"),
        OneDrive: path.join("D:", "ODGeneric")
    };

    assert.equal(resolveDefaultLogDirectory(p => p === std, env, home), std);
    assert.equal(resolveDefaultLogDirectory(p => p === odConsumer, env, home), odConsumer);
    assert.equal(resolveDefaultLogDirectory(p => p === odGeneric, env, home), odGeneric);
    assert.equal(resolveDefaultLogDirectory(p => p === odHome, env, home), odHome);
    assert.equal(resolveDefaultLogDirectory(() => false, env, home), std);
});

test("expandPath expands Windows env vars and leading tilde", () => {
    const home = path.join("D:", "Profiles", "Player");
    const env = {
        USERPROFILE: home,
        USERNAME: "Player",
        CUSTOM_LOGS: path.join("E:", "StarfieldLogs")
    };

    assert.equal(
        expandPath("%USERPROFILE%\\Documents\\My Games\\Starfield\\Logs\\Script", env, home),
        path.normalize(path.join(home, "Documents", "My Games", "Starfield", "Logs", "Script"))
    );
    assert.equal(
        expandPath("%USER%\\Logs", env, home),
        path.normalize(path.join(home, "Logs"))
    );
    assert.equal(
        expandPath("%CUSTOM_LOGS%\\%USERNAME%", env, home),
        path.normalize(path.join("E:", "StarfieldLogs", "Player"))
    );
    assert.equal(
        expandPath("~/Documents/Starfield", env, home),
        path.normalize(path.join(home, "Documents", "Starfield"))
    );
    assert.equal(expandPath("", env, home), "");
});

test("lineMatchesMarker matches case-insensitively and ignores empty lines when marker is set", () => {
    assert.equal(lineMatchesMarker("[00:00:01] ERROR: boom", "error:"), true);
    assert.equal(lineMatchesMarker("[00:00:01] Warning: heads up", "WARNING"), true);
    assert.equal(lineMatchesMarker("", "error:"), false);
    assert.equal(lineMatchesMarker("", ""), true);
    assert.equal(lineMatchesMarker("normal line", "error:"), false);
});
