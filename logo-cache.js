/* logo-cache.js
 *
 * Node-only on-disk cache for team logos. Logos are no longer bundled with the
 * module: the first request for a logo downloads it from the shared logo
 * repository (https://github.com/mrjrask/images, `standard/<folder>/<file>.png`)
 * and every later request is served from `cacheDir` until it is older than
 * `ttlMs`, at which point it is refreshed (a stale copy is still served if the
 * refresh fails, so a GitHub outage never blanks logos that were already seen).
 *
 * `resolve(folder, file)` returns the absolute path of a cached PNG, or null
 * when the logo does not exist remotely (the UI then falls back to text).
 */
"use strict";

const fs = require("fs");
const path = require("path");

const DEFAULT_BASE_URL = "https://raw.githubusercontent.com/mrjrask/images/main/standard";
const DAY_MS = 24 * 60 * 60 * 1000;

// Folders in the logo repository this module reads from.
const LOGO_FOLDERS = ["mlb", "mls", "nba", "nfl", "nhl", "oly", "ncaa"];
// Plain PNG file names only (spaces and & occur: "Chinese Taipei.png", "TA&M.png").
const LOGO_FILE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 _&.-]*\.png$/;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// The logo repository is not consistent about letter case (nfl/ari.png next to
// nfl/AFC.png), so a miss is retried with the lower- and upper-case spellings.
function fileCandidates(file) {
  const base = file.slice(0, -".png".length);
  return Array.from(new Set([file, base.toLowerCase() + ".png", base.toUpperCase() + ".png"]));
}

function isValidLogoRequest(folder, file) {
  return LOGO_FOLDERS.indexOf(folder) !== -1 && typeof file === "string" && LOGO_FILE_PATTERN.test(file);
}

class LogoCache {
  /**
   * @param {Object} options
   * @param {string} options.cacheDir  Directory holding cached files.
   * @param {(url:string) => Promise<{status:number, buffer?:Buffer}>} options.download
   *        Returns the HTTP status and, for 200, the body. Rejects on network errors.
   * @param {string} [options.baseUrl]
   * @param {number} [options.ttlMs]          How long a cached file is fresh.
   * @param {number} [options.missTtlMs]      How long a 404 is remembered.
   * @param {number} [options.errorTtlMs]     How long to wait after a network failure.
   */
  constructor(options) {
    this.cacheDir = options.cacheDir;
    this.download = options.download;
    this.baseUrl = String(options.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.ttlMs = options.ttlMs > 0 ? options.ttlMs : 30 * DAY_MS;
    this.missTtlMs = options.missTtlMs > 0 ? options.missTtlMs : 60 * 60 * 1000;
    this.errorTtlMs = options.errorTtlMs > 0 ? options.errorTtlMs : 60 * 1000;
    this.now = options.now || Date.now;
    this.onError = typeof options.onError === "function" ? options.onError : null;
    this._inflight = new Map();
    this._backoffUntil = new Map();
  }

  cachePathFor(folder, file) {
    return path.join(this.cacheDir, folder, file);
  }

  async resolve(folder, file) {
    if (!isValidLogoRequest(folder, file)) return null;
    const key = `${folder}/${file}`;
    if (!this._inflight.has(key)) {
      const task = this._resolveUncached(folder, file, key).finally(() => this._inflight.delete(key));
      this._inflight.set(key, task);
    }
    return this._inflight.get(key);
  }

  _statFresh(cachePath) {
    try {
      const stat = fs.statSync(cachePath);
      return { exists: true, fresh: this.now() - stat.mtimeMs < this.ttlMs };
    } catch (e) {
      return { exists: false, fresh: false };
    }
  }

  async _resolveUncached(folder, file, key) {
    const cachePath = this.cachePathFor(folder, file);
    const state = this._statFresh(cachePath);
    if (state.fresh) return cachePath;

    // Recently failed or recently missing: serve what we have, don't hammer GitHub.
    const backoff = this._backoffUntil.get(key) || 0;
    if (backoff > this.now()) return state.exists ? cachePath : null;

    try {
      const buffer = await this._downloadFirstMatch(folder, file);
      if (!buffer) {
        this._backoffUntil.set(key, this.now() + this.missTtlMs);
        return state.exists ? cachePath : null;
      }
      this._backoffUntil.delete(key);
      this._writeAtomic(cachePath, buffer);
      return cachePath;
    } catch (error) {
      this._backoffUntil.set(key, this.now() + this.errorTtlMs);
      if (this.onError) {
        this.onError(`${key} could not be downloaded (${error && error.message ? error.message : error})` +
          (state.exists ? "; serving the cached copy" : ""));
      }
      if (state.exists) return cachePath;
      return null;
    }
  }

  // Returns the PNG bytes of the first spelling that exists, or null when all
  // are 404. Any other failure throws so it is treated as transient.
  async _downloadFirstMatch(folder, file) {
    const candidates = fileCandidates(file);
    for (let i = 0; i < candidates.length; i += 1) {
      const url = `${this.baseUrl}/${folder}/${encodeURIComponent(candidates[i])}`;
      const res = await this.download(url);
      if (res.status === 404) continue;
      if (res.status !== 200 || !res.buffer) {
        throw new Error(`logo download ${url} failed with HTTP ${res.status}`);
      }
      if (res.buffer.length < PNG_SIGNATURE.length || !res.buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
        throw new Error(`logo download ${url} was not a PNG`);
      }
      return res.buffer;
    }
    return null;
  }

  _writeAtomic(cachePath, buffer) {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    const tmp = `${cachePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, buffer);
    fs.renameSync(tmp, cachePath);
  }
}

module.exports = {
  LogoCache,
  LOGO_FOLDERS,
  DEFAULT_BASE_URL,
  isValidLogoRequest,
  fileCandidates
};
