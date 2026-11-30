const fs = require("fs");
const os = require("os");
const path = require("path");
const { StringDecoder } = require("string_decoder");

const HEADER_SIG_BYTES = 128;
const DEFAULT_CHUNK_SIZE = 65536;

/**
 * Expand Windows environment variables (%USERPROFILE%, %USER%, %USERNAME%, %VAR%)
 * and leading tilde (~) in a configured directory path.
 *
 * @param {string} inputPath
 * @param {Record<string, string | undefined>} [env]
 * @param {string} [homedir]
 * @returns {string}
 */
function expandPath(inputPath, env = process.env, homedir = os.homedir()) {
    if (!inputPath) {
        return "";
    }
    let expanded = inputPath.replace(/%([^%]+)%/g, (_, name) => {
        const upper = name.toUpperCase();
        if (upper === "USER") {
            return env.USERPROFILE || env.HOME || homedir;
        }
        if (env[name]) {
            return env[name];
        }
        if (env[upper]) {
            return env[upper];
        }
        if (upper === "USERPROFILE") {
            return homedir;
        }
        return `%${name}%`;
    });
    if (expanded.startsWith("~")) {
        expanded = path.join(homedir, expanded.slice(1));
    }
    return path.normalize(expanded);
}

/**
 * Resolve the default Starfield Papyrus log directory, checking standard Documents
 * first and falling back to OneDrive-redirected Documents folders on Windows.
 *
 * @param {(p: string) => boolean} [existsFn]
 * @param {Record<string, string | undefined>} [env]
 * @param {string} [homedir]
 * @returns {string}
 */
function resolveDefaultLogDirectory(
    existsFn = fs.existsSync,
    env = process.env,
    homedir = os.homedir()
) {
    const suffix = path.join("Documents", "My Games", "Starfield", "Logs", "Script");
    const standard = path.join(homedir, suffix);
    const candidates = [standard];

    if (env.OneDriveConsumer) {
        candidates.push(path.join(env.OneDriveConsumer, suffix));
    }
    if (env.OneDrive) {
        candidates.push(path.join(env.OneDrive, suffix));
    }
    candidates.push(path.join(homedir, "OneDrive", suffix));

    const seen = new Set();
    for (const candidate of candidates) {
        const normalized = path.normalize(candidate);
        if (seen.has(normalized)) {
            continue;
        }
        seen.add(normalized);
        if (existsFn(normalized)) {
            return normalized;
        }
    }

    return path.normalize(standard);
}

/**
 * Case-insensitive substring match against a log line.
 * Ignores empty lines when marker is non-empty.
 *
 * @param {string} line
 * @param {string} marker
 * @returns {boolean}
 */
function lineMatchesMarker(line, marker) {
    if (!marker) {
        return true;
    }
    if (!line) {
        return false;
    }
    return line.toLowerCase().includes(marker.toLowerCase());
}

/**
 * Incremental byte-offset reader for growing log files.
 * Reads only newly appended bytes in bounded chunks, preserves partial trailing
 * lines across polls, decodes UTF-8 safely across chunk/poll boundaries, and
 * detects log truncation or header replacement on game restart.
 */
class IncrementalLogReader {
    constructor(options = {}) {
        this.chunkSize = Math.max(1, options.chunkSize || DEFAULT_CHUNK_SIZE);
        this.reset();
    }

    reset() {
        this.offset = 0;
        this.headerSig = "";
        this.remainder = "";
        this.decoder = new StringDecoder("utf8");
    }

    /**
     * Poll logPath for new newline-terminated lines.
     *
     * @param {string} logPath
     * @param {number} [maxOffset] Optional upper byte offset cap (used to sync new tabs)
     * @returns {{ exists: boolean, isReset: boolean, lines: string[] }}
     */
    poll(logPath, maxOffset = Infinity) {
        let stat;
        try {
            stat = fs.statSync(logPath);
        } catch (err) {
            if (err && err.code === "ENOENT") {
                return { exists: false, isReset: false, lines: [] };
            }
            throw err;
        }

        const effectiveSize = Math.min(stat.size, maxOffset);
        let isReset = false;

        const fd = fs.openSync(logPath, "r");
        try {
            let currentHeaderSig = "";
            const headerLen = Math.min(HEADER_SIG_BYTES, effectiveSize);
            if (headerLen > 0) {
                const headerBuf = Buffer.allocUnsafe(headerLen);
                const headerBytes = fs.readSync(fd, headerBuf, 0, headerLen, 0);
                currentHeaderSig = headerBuf.subarray(0, headerBytes).toString("latin1");
            }

            const headerChanged =
                this.offset > 0 &&
                this.headerSig.length > 0 &&
                !currentHeaderSig.startsWith(this.headerSig);

            if (effectiveSize < this.offset || headerChanged) {
                isReset = true;
                this.offset = 0;
                this.remainder = "";
                this.decoder = new StringDecoder("utf8");
            }

            this.headerSig = currentHeaderSig;

            if (effectiveSize <= this.offset) {
                return { exists: true, isReset, lines: [] };
            }

            const totalToRead = effectiveSize - this.offset;
            const buf = Buffer.allocUnsafe(Math.min(this.chunkSize, totalToRead));
            let pos = this.offset;
            let decoded = "";

            while (pos < effectiveSize) {
                const toRead = Math.min(buf.length, effectiveSize - pos);
                const bytesRead = fs.readSync(fd, buf, 0, toRead, pos);
                if (bytesRead <= 0) {
                    break;
                }
                decoded += this.decoder.write(buf.subarray(0, bytesRead));
                pos += bytesRead;
            }

            this.offset = pos;

            if (!decoded) {
                return { exists: true, isReset, lines: [] };
            }

            const combined = this.remainder + decoded;
            const parts = combined.split("\n");
            this.remainder = parts.pop();

            const lines = parts.map(line => (line.endsWith("\r") ? line.slice(0, -1) : line));
            return { exists: true, isReset, lines };
        } finally {
            fs.closeSync(fd);
        }
    }
}

module.exports = {
    expandPath,
    resolveDefaultLogDirectory,
    lineMatchesMarker,
    IncrementalLogReader
};
