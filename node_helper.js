// node_helper.js
const NodeHelper = require("node_helper");
const dns        = require("dns");
const cheerio    = require("cheerio");
const http       = require("http");
const https      = require("https");
const { URL }    = require("url");
const LeagueConfig = require("./shared-league-config");
const ScoreboardNormalizer = require("./scoreboard-normalizer");
const fs = require("fs");
const path = require("path");
const { LogoCache } = require("./logo-cache");
const NFL_TEAM_ABBREVIATIONS = [
  "ARI", "ATL", "BAL", "BUF", "CAR", "CHI", "CIN", "CLE", "DAL", "DEN", "DET",
  "GB", "HOU", "IND", "JAX", "KC", "LAC", "LAR", "LV", "MIA", "MIN", "NE", "NO",
  "NYG", "NYJ", "PHI", "PIT", "SEA", "SF", "TB", "TEN", "WSH"
];
const NFL_MAX_BYE_TEAMS = 8;
const MlbPlayoffData = require("./playoff-data-mlb");
const NhlPlayoffData = require("./playoff-data-nhl");
const NbaPlayoffData = require("./playoff-data-nba");
const MlsPlayoffData = require("./playoff-data-mls");
const NcaafbsPlayoffData = require("./playoff-data-ncaafbs");

function createHttpFetchFallback(maxRedirects = 5) {
  const createAbortError = () => {
    const error = new Error("The operation was aborted");
    error.name = "AbortError";
    return error;
  };

  const requestOnce = (url, options, redirectsLeft) => new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (error) {
      reject(error);
      return;
    }

    const signal = options && options.signal;
    if (signal && signal.aborted) {
      reject(createAbortError());
      return;
    }

    const transport = parsed.protocol === "https:" ? https : http;
    let resRef = null;
    let settled = false;
    let abortHandler = null;

    const cleanup = () => {
      if (signal && abortHandler && typeof signal.removeEventListener === "function") {
        signal.removeEventListener("abort", abortHandler);
      }
      abortHandler = null;
    };

    const settle = (callback, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback(value);
    };

    const req = transport.request(parsed, {
      method: (options && options.method) || "GET",
      headers: (options && options.headers) || {}
    }, (res) => {
      resRef = res;
      const status = Number(res.statusCode) || 0;
      const location = res.headers && res.headers.location;

      if (status >= 300 && status < 400 && location && redirectsLeft > 0) {
        const redirectUrl = new URL(location, parsed).toString();
        res.resume();
        settle(resolve, requestOnce(redirectUrl, options, redirectsLeft - 1));
        return;
      }

      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("error", (error) => settle(reject, error));
      res.on("end", () => {
        const raw = Buffer.concat(chunks);
        const body = raw.toString("utf8");
        const response = {
          ok: status >= 200 && status < 300,
          status,
          statusText: res.statusMessage || "",
          headers: res.headers || {},
          text: async () => body,
          json: async () => JSON.parse(body),
          arrayBuffer: async () => raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)
        };
        settle(resolve, response);
      });
    });

    abortHandler = () => {
      const error = createAbortError();
      if (resRef && typeof resRef.destroy === "function") resRef.destroy(error);
      req.destroy(error);
      settle(reject, error);
    };

    if (signal && typeof signal.addEventListener === "function") {
      signal.addEventListener("abort", abortHandler, { once: true });
    }

    const requestTimeout = Number(options && options.timeout);
    if (Number.isFinite(requestTimeout) && requestTimeout > 0) {
      req.setTimeout(requestTimeout, () => {
        const error = new Error(`Request timed out after ${requestTimeout}ms`);
        error.name = "AbortError";
        req.destroy(error);
        settle(reject, error);
      });
    }

    req.on("error", (error) => settle(reject, error));

    const body = options && options.body;
    if (typeof body !== "undefined" && body !== null) req.write(body);
    req.end();
  });

  return (url, options) => requestOnce(url, options, maxRedirects);
}

const fetch = (typeof global.fetch === "function")
  ? global.fetch.bind(global)
  : createHttpFetchFallback();

const { SUPPORTED_LEAGUES } = LeagueConfig;
const MLB_SCOREBOARD_SPORT_IDS = [1, 51]; // MLB plus explicit international/WBC feeds, split before display
const MLB_INTERNATIONAL_WBC_TEAM_IDS = new Set([
  776, // Brazil
  784, // Canada
  792, // Colombia
  798, // Cuba
  805, // Dominican Republic
  821, // Great Britain
  840, // Israel
  841, // Italy
  867, // Mexico
  878, // Kingdom of the Netherlands
  881, // Nicaragua
  890, // Panama
  897, // Puerto Rico
  940, // United States
  944 // Venezuela
]);
const MLB_INTERNATIONAL_WBC_TEAM_NAMES = new Set([
  "australia",
  "brazil",
  "canada",
  "china",
  "chinese taipei",
  "colombia",
  "cuba",
  "czech republic",
  "czechia",
  "dominican republic",
  "great britain",
  "israel",
  "italy",
  "japan",
  "kingdom of the netherlands",
  "korea",
  "mexico",
  "netherlands",
  "people's republic of china",
  "nicaragua",
  "panama",
  "puerto rico",
  "pr china",
  "republic of korea",
  "south korea",
  "taiwan",
  "team china",
  "united states",
  "united states of america",
  "venezuela"
]);

const DNS_LOOKUP = (dns && dns.promises && typeof dns.promises.lookup === "function")
  ? (host) => dns.promises.lookup(host)
  : (host) => new Promise((resolve, reject) => {
    dns.lookup(host, (err, address, family) => {
      if (err) reject(err);
      else resolve({ address, family });
    });
  });

module.exports = NodeHelper.create({
  start() {
    console.log("🛰️ MMM-Scores helper started");
    this.fetchTimer = null;
    this._nhlStatsDnsStatus = { available: null, checkedAt: 0 };
    this._nhlStatsRestStatus = { available: null, checkedAt: 0, warnedAt: 0 };
    this._providerCache = new Map();
    this._olympicLastGoodByLeague = {};
    this._lastGoodByLeague = {};
    this._logoCache = null;

    // Team logos are not bundled: /MMM-Scores/logo/<folder>/<FILE>.png downloads
    // from the shared logo repository on first use and is served from disk after.
    if (this.expressApp && typeof this.expressApp.get === "function") {
      this.expressApp.get("/MMM-Scores/logo/:folder/:file", (req, res) => this._serveLogo(req, res));
    } else {
      console.warn("⚠️ MMM-Scores: no web server available, team logos cannot be served.");
    }
  },

  _getLogoCache() {
    if (!this._logoCache) {
      const cfg = this.config || {};
      const days = Number(cfg.logoCacheDays);
      this._logoCache = new LogoCache({
        cacheDir: path.resolve(__dirname, cfg.logoCacheDir || ".logo-cache"),
        baseUrl: cfg.logoBaseUrl || undefined,
        ttlMs: Number.isFinite(days) && days > 0 ? days * 24 * 60 * 60 * 1000 : undefined,
        download: (url) => this._downloadLogo(url),
        onError: (message) => console.warn(`⚠️ MMM-Scores logo: ${message}`)
      });
    }
    return this._logoCache;
  },

  async _downloadLogo(url) {
    const timeoutMs = this._requestTimeoutMs();
    let timer = null;
    const options = { timeout: timeoutMs };
    if (typeof AbortController !== "undefined") {
      const controller = new AbortController();
      options.signal = controller.signal;
      timer = setTimeout(() => controller.abort(), timeoutMs);
    }
    try {
      const res = await fetch(url, options);
      if (res.status !== 200) return { status: res.status };
      return { status: 200, buffer: Buffer.from(await res.arrayBuffer()) };
    } finally {
      if (timer) clearTimeout(timer);
    }
  },

  async _serveLogo(req, res) {
    const { folder, file } = req.params || {};
    let buffer = null;
    try {
      const logoPath = await this._getLogoCache().resolve(folder, file);
      // Read the cached PNG ourselves rather than res.sendFile: sendFile's path
      // rules differ between Express 4 and 5 (Express 5 refuses the ".logo-cache"
      // dot-directory, among others) and it failed silently.
      if (logoPath) buffer = await fs.promises.readFile(logoPath);
    } catch (e) {
      console.warn(`⚠️ Logo ${folder}/${file} could not be read:`, e && e.message ? e.message : e);
    }
    if (!buffer) {
      res.set("Cache-Control", "public, max-age=300");
      res.status(404).end();
      return;
    }
    res.set("Content-Type", "image/png");
    res.set("Cache-Control", "public, max-age=86400");
    res.status(200).end(buffer);
  },

  stop() {
    clearInterval(this.fetchTimer);
    this.fetchTimer = null;
  },

  socketNotificationReceived(notification, payload) {
    if (notification === "LOGO_DIAGNOSTIC") {
      const p = payload || {};
      const text = `MMM-Scores logo ${p.kind || "?"}${p.src ? " " + p.src : ""}: ${p.detail || ""} [league ${p.league || "?"}, page ${p.page || "?"}]`;
      if (p.kind === "ok") console.log(`🖼️ ${text}`);
      else console.warn(`⚠️ ${text}`);
      return;
    }
    if (notification === "INIT") {
      this.config = payload || {};
      this._logoCache = null; // pick up logoBaseUrl / logoCacheDays changes
      this.leagues = this._resolveConfiguredLeagues();
      if (!Array.isArray(this.leagues) || this.leagues.length === 0) {
        this.leagues = [this._getLeague()];
      }

      if (this.fetchTimer) {
        clearInterval(this.fetchTimer);
        this.fetchTimer = null;
      }

      this._fetchGames();

      const scoreInterval = Math.max(10 * 1000, this.config.updateIntervalScores || (60 * 1000));
      this.fetchTimer = setInterval(() => this._fetchGames(), scoreInterval);
    }
  },


  _requestTimeoutMs() {
    const raw = Number(this.config && this.config.requestTimeoutMs);
    return Number.isFinite(raw) && raw > 0 ? raw : 15000;
  },

  async _fetchResponse(url, options = {}, label = url) {
    const timeoutMs = this._requestTimeoutMs();
    const started = Date.now();
    let timer = null;
    let controller = null;
    const requestOptions = Object.assign({}, options || {});
    if (typeof requestOptions.timeout === "undefined") {
      requestOptions.timeout = timeoutMs;
    }

    if (typeof AbortController !== "undefined") {
      controller = new AbortController();
      requestOptions.signal = controller.signal;
      timer = setTimeout(() => controller.abort(), timeoutMs);
    }

    try {
      const res = await fetch(url, requestOptions);
      const elapsedMs = Date.now() - started;
      if (!res || !res.ok) {
        const status = res && typeof res.status !== "undefined" ? res.status : "?";
        const statusText = res && res.statusText ? res.statusText : "";
        throw new Error(`${label} failed with HTTP ${status} ${statusText} (${elapsedMs}ms)`);
      }
      return res;
    } catch (err) {
      if (err && err.name === "AbortError") {
        throw new Error(`${label} timed out after ${timeoutMs}ms`);
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  },

  async _fetchJson(url, options = {}, label = url) {
    const res = await this._fetchResponse(url, options, label);
    return res.json();
  },

  async _fetchText(url, options = {}, label = url) {
    const res = await this._fetchResponse(url, options, label);
    return res.text();
  },
  async _fetchGames() {
    if (this._fetchInFlight) return;
    this._fetchInFlight = true;
    try {
      const leagues = Array.isArray(this.leagues) && this.leagues.length > 0
        ? this.leagues
        : [this._getLeague()];

      // League fetches are intentionally independent so one slow provider does not
      // block the entire MagicMirror rotation.
      const unique = Array.from(new Set(leagues.map((league) => league === "wbc" ? "mlb" : league)));
      const tasks = unique.map((league) => this._fetchLeagueGames(league));
      const results = await Promise.allSettled(tasks);

      results.forEach((result, index) => {
        if (result.status === "rejected") {
          const league = unique[index];
          console.error(`🚨 ${league} fetch loop failed:`, result.reason);
          this._notifyGamesWithFallback(league, [], { errorMessage: result.reason && result.reason.message });
        }
      });
    } finally {
      this._fetchInFlight = false;
    }
  },

  async _fetchLeagueGames(league) {
    if (league === "nhl") return this._fetchNhlGames();
    if (league === "olympic_mhockey") return this._fetchOlympicHockeyGames("olympic_mhockey");
    if (league === "olympic_whockey") return this._fetchOlympicHockeyGames("olympic_whockey");
    if (league === "nfl") return this._fetchNflGames();
    if (league === "nba") return this._fetchNbaGames();
    if (league === "worldcup") return this._fetchWorldCupGames();
    if (league === "mls") return this._fetchMlsGames();
    if (league === "ncaafbs" || league === "ncaafbs_bowls") return this._fetchNcaafbsGames(league);
    if (league === "mlb_playoffs") return this._fetchMlbPlayoffs();
    if (league === "nhl_playoffs") return this._fetchNhlPlayoffsScreen();
    if (league === "nba_playoffs") return this._fetchNbaPlayoffsScreen();
    if (league === "mls_playoffs") return this._fetchMlsPlayoffsScreen();
    if (league === "ncaafbs_playoffs") return this._fetchNcaafbsPlayoffsScreen();
    return this._fetchMlbGames();
  },

  // ----------------- Playoff bracket screens -----------------
  //
  // Each league's data module (playoff-data-{mlb,nhl,nba,mls,ncaafbs}.js) fetches and
  // normalizes that league's postseason feed (spec: playoff screens spec,
  // §3-4). Here we just cache the result in memory (120s, or 30s while any
  // series is live, per spec §2) and hand it to the front end as `extras`
  // on the existing GAMES notification, with an empty `games` array since
  // there's no per-game list to paginate for a bracket screen.

  _hasLivePlayoffSeries(data) {
    if (!data) return false;
    const isLive = (s) => !!(s && s.live);
    // MLS keeps its one-match Wild Card round in a separate `wildcard` list.
    return (Array.isArray(data.series) && data.series.some(isLive))
      || (Array.isArray(data.wildcard) && data.wildcard.some(isLive));
  },

  async _getCachedPlayoffData(league, fetchFn) {
    if (!this._playoffCache) this._playoffCache = {};
    const cached = this._playoffCache[league];
    const now = Date.now();
    if (cached) {
      const ttlMs = this._hasLivePlayoffSeries(cached.data) ? 30 * 1000 : 120 * 1000;
      if (now - cached.fetchedAt < ttlMs) return cached.data;
    }
    const data = await fetchFn();
    this._playoffCache[league] = { data, fetchedAt: now };
    return data;
  },

  async _fetchMlbPlayoffs() {
    try {
      const data = await this._getCachedPlayoffData(
        "mlb_playoffs",
        () => MlbPlayoffData.fetchMlbPostseason({ fetchJson: this._fetchJson.bind(this) })
      );
      console.log(`🏆 Sending MLB playoffs to front-end: ${(data.series || []).length} series.`);
      this._notifyGames("mlb_playoffs", [], { playoffs: data });
    } catch (e) {
      console.error("🚨 MLB playoffs fetch failed:", e);
      this._notifyGamesWithFallback("mlb_playoffs", [], { errorMessage: e.message });
    }
  },

  async _fetchNhlPlayoffsScreen() {
    try {
      const data = await this._getCachedPlayoffData(
        "nhl_playoffs",
        () => NhlPlayoffData.fetchNhlPlayoffs({ fetchJson: this._fetchJson.bind(this) })
      );
      console.log(`🏆 Sending NHL playoffs to front-end: ${(data.series || []).length} series.`);
      this._notifyGames("nhl_playoffs", [], { playoffs: data });
    } catch (e) {
      console.error("🚨 NHL playoffs fetch failed:", e);
      this._notifyGamesWithFallback("nhl_playoffs", [], { errorMessage: e.message });
    }
  },

  async _fetchNbaPlayoffsScreen() {
    try {
      const data = await this._getCachedPlayoffData(
        "nba_playoffs",
        () => NbaPlayoffData.fetchNbaPlayoffs({ fetchJson: this._fetchJson.bind(this) })
      );
      console.log(`🏆 Sending NBA playoffs to front-end: ${(data.series || []).length} series.`);
      this._notifyGames("nba_playoffs", [], { playoffs: data });
    } catch (e) {
      console.error("🚨 NBA playoffs fetch failed:", e);
      this._notifyGamesWithFallback("nba_playoffs", [], { errorMessage: e.message });
    }
  },

  async _fetchMlsPlayoffsScreen() {
    try {
      const data = await this._getCachedPlayoffData(
        "mls_playoffs",
        () => MlsPlayoffData.fetchMlsPlayoffs({ fetchJson: this._fetchJson.bind(this) })
      );
      console.log(`🏆 Sending MLS playoffs to front-end: ${(data.series || []).length} series.`);
      this._notifyGames("mls_playoffs", [], { playoffs: data });
    } catch (e) {
      console.error("🚨 MLS playoffs fetch failed:", e);
      this._notifyGamesWithFallback("mls_playoffs", [], { errorMessage: e.message });
    }
  },

  async _fetchNcaafbsPlayoffsScreen() {
    try {
      const data = await this._getCachedPlayoffData(
        "ncaafbs_playoffs",
        () => NcaafbsPlayoffData.fetchNcaafbsPlayoffs({ fetchJson: this._fetchJson.bind(this) })
      );
      console.log(`🏆 Sending College Football Playoff to front-end: ${(data.series || []).length} games.`);
      this._notifyGames("ncaafbs_playoffs", [], { playoffs: data });
    } catch (e) {
      console.error("🚨 College Football Playoff fetch failed:", e);
      this._notifyGamesWithFallback("ncaafbs_playoffs", [], { errorMessage: e.message });
    }
  },

  async _fetchMlbGames() {
    try {
      const context = this._getScoreboardDateContext();
      const dateIso = context.scoreboardDateIso;
      const gamesByPk = new Map();
      const scheduleByPk = new Map();

      const displayGamesFlat = await this._fetchMlbGamesForDate(dateIso);
      displayGamesFlat.forEach((game) => {
        const gamePk = Number(game && game.gamePk);
        if (Number.isFinite(gamePk)) gamesByPk.set(gamePk, game);
      });

      if (context.beforeUpdateCutoff) {
        const scheduleGamesFlat = await this._fetchMlbGamesForDate(context.todayIso);
        scheduleGamesFlat.forEach((game) => {
          const gamePk = Number(game && game.gamePk);
          if (Number.isFinite(gamePk)) scheduleByPk.set(gamePk, game);
        });
      }

      const games = Array.from(gamesByPk.values()).sort((a, b) => {
        const tierDiff = this._getMlbGameSortTier(a) - this._getMlbGameSortTier(b);
        if (tierDiff !== 0) return tierDiff;

        const aDate = Date.parse((a && a.gameDate) || "") || 0;
        const bDate = Date.parse((b && b.gameDate) || "") || 0;
        return aDate - bDate;
      });

      const displayGames = context.beforeUpdateCutoff ? this._finalGamesOnly(games) : games;
      const separatedGames = this._splitMlbAndWbcGames(displayGames);
      const separatedSchedule = context.beforeUpdateCutoff
        ? this._splitMlbAndWbcGames(Array.from(scheduleByPk.values()).sort((a, b) => {
          const aDate = Date.parse((a && a.gameDate) || "") || 0;
          const bDate = Date.parse((b && b.gameDate) || "") || 0;
          return aDate - bDate;
        }))
        : { mlb: [], wbc: [] };

      console.log(`⚾️ Sending ${separatedGames.mlb.length} MLB games to front-end.`);
      this._notifyGames("mlb", separatedGames.mlb, { scheduleGames: separatedSchedule.mlb, showingPreviousFinals: context.beforeUpdateCutoff });
      this._notifyGames("wbc", separatedGames.wbc, { scheduleGames: separatedSchedule.wbc, showingPreviousFinals: context.beforeUpdateCutoff });
    } catch (e) {
      console.error("🚨 MLB fetchGames failed:", e);
      this._notifyGamesWithFallback("mlb", [], { errorMessage: e.message });
      this._notifyGamesWithFallback("wbc", [], { errorMessage: e.message });
    }
  },



  _splitMlbAndWbcGames(games) {
    const mlb = [];
    const wbc = [];

    for (let i = 0; i < games.length; i += 1) {
      const game = games[i];
      if (this._isInternationalMlbGame(game)) wbc.push(game);
      else mlb.push(game);
    }

    return { mlb, wbc };
  },

  _isInternationalMlbGame(game) {
    return this._countInternationalWbcTeams(game) > 0;
  },

  async _fetchMlbGamesBySport(dateIso, sportId) {
    const url = `https://statsapi.mlb.com/api/v1/schedule/games?sportId=${sportId}&date=${dateIso}&hydrate=linescore`;
    const json = await this._fetchJson(url, {}, `MLB sportId=${sportId}`);
    const games = [];
    const dates = Array.isArray(json && json.dates) ? json.dates : [];

    for (let i = 0; i < dates.length; i += 1) {
      const dateBucket = dates[i];
      if (!dateBucket || !Array.isArray(dateBucket.games)) continue;
      for (let j = 0; j < dateBucket.games.length; j += 1) {
        games.push(dateBucket.games[j]);
      }
    }

    return games;
  },

  // Fetches every configured MLB sportId independently so that a failure on
  // one feed (e.g. the international/WBC sportId, which is far more prone to
  // empty or erroring responses) never wipes out a successful fetch of the
  // primary MLB sportId. Only a failure of the primary sportId is fatal.
  async _fetchMlbGamesForDate(dateIso) {
    const primarySportId = MLB_SCOREBOARD_SPORT_IDS[0];
    const settled = await Promise.allSettled(
      MLB_SCOREBOARD_SPORT_IDS.map((sportId) => this._fetchMlbGamesBySport(dateIso, sportId))
    );

    const games = [];
    settled.forEach((result, index) => {
      const sportId = MLB_SCOREBOARD_SPORT_IDS[index];
      if (result.status === "fulfilled") {
        games.push(...result.value);
        return;
      }

      console.warn(`⚠️ MLB sportId=${sportId} fetch failed for ${dateIso}:`, result.reason && result.reason.message);
      if (sportId === primarySportId) throw result.reason;
    });

    return games;
  },

  _getMlbGameSortTier(game) {
    const internationalTeams = this._countInternationalWbcTeams(game);
    if (internationalTeams <= 0) return 0; // MLB vs MLB
    if (internationalTeams === 1) return 1; // MLB vs WBC
    return 2; // WBC vs WBC
  },

  _countInternationalWbcTeams(game) {
    if (!game || !game.teams) return 0;

    let count = 0;
    const awayTeam = game.teams?.away?.team;
    const homeTeam = game.teams?.home?.team;

    if (this._isInternationalWbcTeam(awayTeam)) count += 1;
    if (this._isInternationalWbcTeam(homeTeam)) count += 1;

    return count;
  },

  _isInternationalWbcTeam(team) {
    const teamId = Number(team?.id);
    if (MLB_INTERNATIONAL_WBC_TEAM_IDS.has(teamId)) return true;

    const normalizedName = String(
      team?.shortDisplayName
      || team?.displayName
      || team?.teamName
      || team?.name
      || ""
    ).trim().toLowerCase();

    return MLB_INTERNATIONAL_WBC_TEAM_NAMES.has(normalizedName);
  },

  async _fetchNhlGames() {
    const context = this._getScoreboardDateContext();
    const dateIso = context.dateIso;
    const targetDate = context.scoreboardDateIso;
    let scheduleGames = [];
    if (context.beforeUpdateCutoff) {
      try {
        scheduleGames = await this._fetchNhlScoreboardGames(context.todayIso);
      } catch (scheduleError) {
        console.warn(`⚠️ NHL current-day schedule fetch failed for ${context.todayIso}:`, scheduleError.message || scheduleError);
      }
    }

    let delivered = false;
    let sent = false;

    let statsApiAvailable = false;
    try {
      statsApiAvailable = await this._nhlStatsApiAvailable();
    } catch (availabilityError) {
      console.warn("⚠️ Unable to verify NHL stats API availability:", availabilityError);
    }

    if (statsApiAvailable) {
      try {
        const statsGames = await this._fetchNhlStatsGames(targetDate);
        const games = Array.isArray(statsGames) ? statsGames : [];
        const count = games.length;

        this._notifyGames("nhl", context.beforeUpdateCutoff ? this._finalGamesOnly(games) : games, { scheduleGames, showingPreviousFinals: context.beforeUpdateCutoff });
        sent = true;

        if (count > 0) {
          console.log(`🏒 Sending ${count} NHL games to front-end (stats API).`);
          delivered = true;
        } else {
          console.info(`ℹ️ NHL stats API returned no games for ${targetDate}; trying scoreboard API.`);
        }
      } catch (statsError) {
        console.error("🚨 NHL stats API fetchGames failed:", statsError);
        console.info(`ℹ️ Attempting NHL scoreboard API for ${targetDate}`);
      }
    } else {
      console.info("ℹ️ NHL stats API appears unreachable; using scoreboard fallback.");
    }

    if (!delivered) {
      try {
        const scoreboardGames = await this._fetchNhlScoreboardGames(targetDate);
        const games = Array.isArray(scoreboardGames) ? scoreboardGames : [];
        const count = games.length;

        this._notifyGames("nhl", context.beforeUpdateCutoff ? this._finalGamesOnly(games) : games, { scheduleGames, showingPreviousFinals: context.beforeUpdateCutoff });
        sent = true;

        if (count > 0) {
          console.log(`🏒 Sending ${count} NHL games to front-end (scoreboard API).`);
          delivered = true;
        } else {
          console.info(`ℹ️ NHL scoreboard API returned no games for ${targetDate}; trying stats REST fallback.`);
        }
      } catch (scoreboardError) {
        console.error("🚨 NHL scoreboard API fetchGames failed:", scoreboardError);
        console.info(`ℹ️ Attempting NHL stats REST fallback for ${targetDate}`);
      }
    }

    if (!delivered) {
      try {
        const restGames = await this._fetchNhlStatsRestGames(targetDate);
        if (restGames.length > 0) {
          console.log(`🏒 Sending ${restGames.length} NHL games to front-end (stats REST fallback).`);
          this._notifyGames("nhl", context.beforeUpdateCutoff ? this._finalGamesOnly(restGames) : restGames, { scheduleGames, showingPreviousFinals: context.beforeUpdateCutoff });
          delivered = true;
          sent = true;
        } else {
          console.warn(`⚠️ NHL stats REST fallback returned no games for ${targetDate}.`);
        }
      } catch (restError) {
        console.error("🚨 NHL stats REST fallback failed:", restError);
      }
    }

    if (!delivered && !sent) {
      console.warn(`⚠️ Unable to fetch NHL games for ${targetDate}; sending empty schedule to front-end.`);
      this._notifyGamesWithFallback("nhl", [], { errorMessage: "Unable to fetch NHL games" });
    }
  },

  async _nhlStatsApiAvailable() {
    const status = this._nhlStatsDnsStatus || {};
    const now = Date.now();
    const ttl = 5 * 60 * 1000; // cache DNS reachability for 5 minutes
    if (status.checkedAt && (now - status.checkedAt) < ttl && typeof status.available === "boolean") {
      return status.available;
    }

    const host = "statsapi.web.nhl.com";
    const deadline = now + 4000;
    let available = false;
    let lastError = null;

    while (!available && Date.now() < deadline) {
      try {
        await DNS_LOOKUP(host);
        available = true;
      } catch (err) {
        lastError = err;
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
    }

    if (!available && lastError) {
      console.debug(`🔍 DNS lookup for ${host} failed:`, lastError.message || lastError);
    }

    this._nhlStatsDnsStatus = { available, checkedAt: now };
    return available;
  },

  async _fetchNhlStatsGames(dateIso) {
    const url = `https://statsapi.web.nhl.com/api/v1/schedule?date=${dateIso}&expand=schedule.linescore,schedule.teams`;
    const json = await this._fetchJson(url, { headers: this._nhlRequestHeaders() }, "NHL stats API");
    const dates = Array.isArray(json.dates) ? json.dates : [];
    const games = [];
    for (let i = 0; i < dates.length; i += 1) {
      const bucket = dates[i];
      if (!bucket || !Array.isArray(bucket.games)) continue;
      for (let j = 0; j < bucket.games.length; j += 1) {
        games.push(bucket.games[j]);
      }
    }

    return this._hydrateNhlGames(games);
  },

  async _fetchNhlScoreboardGames(dateIso) {
    const headers = this._nhlRequestHeaders({
      "x-nhl-stats-origin": "https://www.nhl.com",
      "x-nhl-stats-referer": "https://www.nhl.com"
    });

    const urls = [
      `https://api-web.nhle.com/v1/scoreboard/${dateIso}?site=en_nhl`,
      `https://api-web.nhle.com/v1/scoreboard/now?site=en_nhl`
    ];

    for (let u = 0; u < urls.length; u += 1) {
      const fallbackUrl = urls[u];
      try {
        const json = await this._fetchJson(fallbackUrl, { headers }, `NHL scoreboard API ${u + 1}`);
        const rawGames = this._collectNhlScoreboardGames(json, dateIso);
        const normalized = [];

        for (let i = 0; i < rawGames.length; i += 1) {
          const mapped = this._normalizeNhlScoreboardGame(rawGames[i]);
          if (mapped) normalized.push(mapped);
        }

        const hydrated = this._hydrateNhlGames(normalized);
        if (hydrated.length > 0 || u === urls.length - 1) {
          return hydrated;
        }
      } catch (err) {
        if (u === urls.length - 1) throw err;
      }
    }

    return [];
  },

  _collectNhlScoreboardGames(json, dateIso) {
    if (!json) return [];

    const targetDate = (dateIso || "").slice(0, 10);
    const games = [];
    const seen = new Set();

    const normalizeDate = (value) => {
      if (!value) return null;
      if (value instanceof Date && !Number.isNaN(value.getTime())) {
        return value.toISOString().slice(0, 10);
      }
      const str = String(value).trim();
      if (!str) return null;
      if (str.includes("T")) {
        return str.split("T", 1)[0];
      }
      if (str.length >= 10) {
        return str.slice(0, 10);
      }
      return str;
    };

    const pushGame = (game) => {
      if (!game) return;

      if (targetDate) {
        const gameDate = normalizeDate(
          game.gameDate || game.startTimeUTC || game.startTime || game.gameDateTime || game.startTimeLocal
        );
        if (gameDate && gameDate !== targetDate) return;
      }

      const key = game.id || game.gamePk || game.gameId;
      const keyStr = (key != null) ? String(key) : null;
      if (keyStr && seen.has(keyStr)) return;
      if (keyStr) seen.add(keyStr);

      games.push(game);
    };

    const pushGames = (entries) => {
      if (!Array.isArray(entries)) return;
      for (let i = 0; i < entries.length; i += 1) {
        pushGame(entries[i]);
      }
    };

    const processBucket = (bucket, fallbackDate) => {
      if (!bucket) return;

      if (Array.isArray(bucket)) {
        pushGames(bucket);
        return;
      }

      const bucketObj = (typeof bucket === "object") ? bucket : {};
      const bucketDate = normalizeDate(
        fallbackDate
        || bucketObj.date
        || bucketObj.gameDate
        || bucketObj.day
      );
      if (targetDate && bucketDate && bucketDate !== targetDate) return;

      if (Array.isArray(bucketObj.games)) {
        pushGames(bucketObj.games);
        return;
      }

      const possibleLists = ["items", "events", "matchups"];
      for (let i = 0; i < possibleLists.length; i += 1) {
        const list = bucketObj[possibleLists[i]];
        if (Array.isArray(list)) {
          pushGames(list);
        }
      }

      const values = Object.values(bucketObj);
      for (let j = 0; j < values.length; j += 1) {
        if (Array.isArray(values[j])) {
          pushGames(values[j]);
        }
      }
    };

    const processBuckets = (buckets) => {
      if (!buckets) return;

      if (Array.isArray(buckets)) {
        for (let i = 0; i < buckets.length; i += 1) {
          processBucket(buckets[i]);
        }
        return;
      }

      if (typeof buckets === "object") {
        const keys = Object.keys(buckets);
        for (let i = 0; i < keys.length; i += 1) {
          const key = keys[i];
          processBucket(buckets[key], normalizeDate(key));
        }
      }
    };

    if (Array.isArray(json.games)) {
      pushGames(json.games);
    }

    processBuckets(json.gameWeek);
    processBuckets(json.dates);
    processBuckets(json.gamesByDate);
    processBuckets(json.gamesByDay);
    processBuckets(json.gamesByDateV2);

    if (json.scoreboard && typeof json.scoreboard === "object" && json.scoreboard !== json) {
      const nested = this._collectNhlScoreboardGames(json.scoreboard, dateIso);
      pushGames(nested);
    }

    return games;
  },

  _nhlRequestHeaders(extra) {
    const base = {
      "User-Agent": "Mozilla/5.0 (MMM-Scores)",
      Accept: "application/json",
      "Accept-Language": "en-US,en;q=0.9",
      Referer: "https://www.nhl.com/",
      Origin: "https://www.nhl.com",
      Pragma: "no-cache",
      "Cache-Control": "no-cache"
    };

    if (!extra) return base;
    return Object.assign({}, base, extra);
  },

  async _fetchNhlStatsRestGames(dateIso) {
    if (!this._nhlStatsRestAvailable()) {
      return [];
    }

    const restUrl = `https://api.nhle.com/stats/rest/en/schedule?cayenneExp=gameDate=%22${dateIso}%22`;
    let json;
    try {
      json = await this._fetchJson(restUrl, { headers: this._nhlRequestHeaders({
        "x-nhl-stats-origin": "https://www.nhl.com",
        "x-nhl-stats-referer": "https://www.nhl.com"
      }) }, "NHL stats REST API");
    } catch (err) {
      if (/HTTP 404/.test(String(err && err.message))) this._markNhlStatsRestUnavailable();
      throw err;
    }
    const rawGames = Array.isArray(json.data) ? json.data : [];
    const normalized = [];

    for (let i = 0; i < rawGames.length; i += 1) {
      const mapped = this._normalizeNhlStatsRestGame(rawGames[i]);
      if (mapped) normalized.push(mapped);
    }

    return this._hydrateNhlGames(normalized);
  },

  _nhlStatsRestAvailable() {
    const status = this._nhlStatsRestStatus || {};
    const now = Date.now();
    const ttl = 24 * 60 * 60 * 1000;
    if (status.checkedAt && (now - status.checkedAt) < ttl && status.available === false) {
      if (!status.warnedAt || (now - status.warnedAt) > ttl) {
        console.info("ℹ️ NHL stats REST endpoint previously returned 404; skipping REST fallback.");
        this._nhlStatsRestStatus.warnedAt = now;
      }
      return false;
    }

    return true;
  },

  _markNhlStatsRestUnavailable() {
    this._nhlStatsRestStatus = {
      available: false,
      checkedAt: Date.now(),
      warnedAt: Date.now()
    };
    console.info("ℹ️ NHL stats REST endpoint returned 404; disabling REST fallback for 24 hours.");
  },

  _hydrateNhlGames(games) {
    if (!Array.isArray(games)) return [];

    const hydrated = [];
    for (let i = 0; i < games.length; i += 1) {
      const game = this._hydrateNhlGame(games[i]);
      if (game) hydrated.push(game);
    }

    hydrated.sort((a, b) => {
      const dateA = this._firstDate(
        a && a.startTimeUTC,
        a && a.gameDate,
        a && a.startTime,
        a && a.gameDateTime,
        a && a.startTimeLocal
      );
      const dateB = this._firstDate(
        b && b.startTimeUTC,
        b && b.gameDate,
        b && b.startTime,
        b && b.gameDateTime,
        b && b.startTimeLocal
      );

      if (dateA && dateB) return dateA - dateB;
      if (dateA) return -1;
      if (dateB) return 1;
      return 0;
    });

    return hydrated;
  },


  _hydrateNhlGame(game) {
    if (!game || typeof game !== "object") return null;

    const normalized = Object.assign({}, game);

    const startDate = this._firstDate(
      normalized && normalized.startTimeUTC,
      normalized && normalized.gameDate,
      normalized && normalized.startTime,
      normalized && normalized.gameDateTime,
      normalized && normalized.startTimeLocal
    );

    if (startDate) {
      const iso = startDate.toISOString();
      if (!normalized.gameDate) normalized.gameDate = iso;
      if (!normalized.startTimeUTC) normalized.startTimeUTC = iso;
    }

    const status = (normalized && typeof normalized.status === "object") ? normalized.status : {};
    normalized.status = Object.assign({
      abstractGameState: "Preview",
      detailedState: (status && status.detailedState) || ""
    }, status);

    const linescore = (normalized && typeof normalized.linescore === "object") ? normalized.linescore : {};
    const lsTeams = (linescore && typeof linescore.teams === "object") ? linescore.teams : {};
    linescore.teams = {
      away: this._hydrateNhlLinescoreTeam(lsTeams.away),
      home: this._hydrateNhlLinescoreTeam(lsTeams.home)
    };

    if (Object.prototype.hasOwnProperty.call(linescore, "currentPeriod")) {
      const cp = this._asNumberOrNull(linescore.currentPeriod);
      if (cp != null) linescore.currentPeriod = cp;
    } else {
      linescore.currentPeriod = null;
    }

    if (typeof linescore.currentPeriodTimeRemaining === "string") {
      linescore.currentPeriodTimeRemaining = linescore.currentPeriodTimeRemaining.trim();
    }

    normalized.linescore = Object.assign({
      currentPeriod: linescore.currentPeriod,
      currentPeriodOrdinal: linescore.currentPeriodOrdinal || "",
      currentPeriodTimeRemaining: linescore.currentPeriodTimeRemaining || "",
      teams: linescore.teams
    }, linescore);

    const teams = (normalized && typeof normalized.teams === "object") ? normalized.teams : {};
    normalized.teams = {
      away: this._hydrateNhlGameTeam(teams.away),
      home: this._hydrateNhlGameTeam(teams.home)
    };

    return normalized;
  },

  _hydrateNhlGameTeam(entry) {
    const teamEntry = Object.assign({}, entry || {});
    const team = Object.assign({}, teamEntry.team || {});

    if (team.abbreviation && typeof team.abbreviation === "string") {
      team.abbreviation = team.abbreviation.toUpperCase();
    }
    if (team.teamAbbreviation && typeof team.teamAbbreviation === "string") {
      team.teamAbbreviation = team.teamAbbreviation.toUpperCase();
    }
    if (!team.teamAbbreviation && team.abbreviation) {
      team.teamAbbreviation = team.abbreviation;
    }

    teamEntry.team = team;

    if (Object.prototype.hasOwnProperty.call(teamEntry, "score")) {
      const score = this._asNumberOrNull(teamEntry.score);
      teamEntry.score = (score != null) ? score : teamEntry.score;
    }

    const shotCandidates = [
      teamEntry.shotsOnGoal,
      teamEntry.sog,
      teamEntry.shots,
      teamEntry.shotsTotal,
      teamEntry.totalShots,
      teamEntry.shotsOnGoalTotal
    ];

    const nestedShotSources = [
      teamEntry.stats,
      teamEntry.teamStats,
      teamEntry.statistics,
      teamEntry.teamSkaterStats,
      teamEntry.skaterStats
    ];

    for (let ns = 0; ns < nestedShotSources.length; ns += 1) {
      const source = nestedShotSources[ns];
      if (source && typeof source === "object") {
        shotCandidates.push(
          source.shotsOnGoal,
          source.sog,
          source.shots,
          source.shotsTotal,
          source.totalShots
        );

        if (source.teamSkaterStats && typeof source.teamSkaterStats === "object") {
          shotCandidates.push(
            source.teamSkaterStats.shotsOnGoal,
            source.teamSkaterStats.sog,
            source.teamSkaterStats.shots
          );
        }
      }
    }
    let shots = null;
    for (let i = 0; i < shotCandidates.length; i += 1) {
      const val = this._asNumberOrNull(shotCandidates[i]);
      if (val != null) {
        shots = val;
        break;
      }
    }
    if (shots != null) teamEntry.shotsOnGoal = shots;
    else if (!Object.prototype.hasOwnProperty.call(teamEntry, "shotsOnGoal")) teamEntry.shotsOnGoal = null;

    return teamEntry;
  },

  _hydrateNhlLinescoreTeam(entry) {
    const team = Object.assign({}, entry || {});
    const shotKeys = [
      "shotsOnGoal",
      "sog",
      "shots",
      "shotsTotal",
      "totalShots",
      "shotsOnGoalTotal"
    ];

    let sog = null;
    for (let i = 0; i < shotKeys.length; i += 1) {
      const key = shotKeys[i];
      if (Object.prototype.hasOwnProperty.call(team, key)) {
        sog = this._asNumberOrNull(team[key]);
        if (sog != null) break;
      }
    }

    if (sog == null) {
      const nestedSources = [team.stats, team.teamStats, team.statistics, team.teamSkaterStats, team.skaterStats];
      for (let j = 0; j < nestedSources.length; j += 1) {
        const src = nestedSources[j];
        if (src && typeof src === "object") {
          const nestedCandidates = [
            src.shotsOnGoal,
            src.sog,
            src.shots,
            src.shotsTotal,
            src.totalShots
          ];
          for (let nk = 0; nk < nestedCandidates.length; nk += 1) {
            const candidate = this._asNumberOrNull(nestedCandidates[nk]);
            if (candidate != null) {
              sog = candidate;
              break;
            }
          }
        }
        if (sog != null) break;
      }
    }

    team.shotsOnGoal = (sog != null) ? sog : null;
    return team;
  },

  _normalizeNhlScoreboardGame(game) {
    if (!game) return null;

    const periodDescriptor = game.periodDescriptor || {};
    const status = this._nhlScoreboardStatus(game, periodDescriptor);

    const awayTeam = this._normalizeNhlScoreboardTeam(game.awayTeam);
    const homeTeam = this._normalizeNhlScoreboardTeam(game.homeTeam);

    const periodRemainingText = this._nhlScoreboardText(periodDescriptor.periodTimeRemaining || "");
    const clockText = this._nhlScoreboardText(game.clock || "");
    const currentPeriodTimeRemaining = periodRemainingText || clockText;

    const linescore = {
      currentPeriod: this._asNumberOrNull(periodDescriptor.number),
      currentPeriodOrdinal: this._nhlScoreboardPeriodOrdinal(periodDescriptor),
      currentPeriodTimeRemaining,
      teams: {
        away: { shotsOnGoal: this._asNumberOrNull(awayTeam.shotsOnGoal) },
        home: { shotsOnGoal: this._asNumberOrNull(homeTeam.shotsOnGoal) }
      }
    };

    return {
      gamePk: game.id || game.gamePk,
      gameDate: game.startTimeUTC || game.gameDate || null,
      startTimeUTC: game.startTimeUTC || null,
      season: game.season,
      status: status,
      linescore: linescore,
      teams: {
        away: { team: awayTeam.team, score: awayTeam.score },
        home: { team: homeTeam.team, score: homeTeam.score }
      }
    };
  },

  _normalizeNhlStatsRestGame(game) {
    if (!game) return null;

    const periodDescriptor = {
      number: this._asNumberOrNull(game.period),
      periodType: game.periodType,
      periodTimeRemaining: game.gameClock
    };

    const status = this._nhlScoreboardStatus({
      gameState: game.gameState,
      gameScheduleState: game.gameScheduleState,
      clock: game.gameClock
    }, periodDescriptor);

    const away = this._normalizeNhlStatsRestTeam(game, "away");
    const home = this._normalizeNhlStatsRestTeam(game, "home");

    const linescore = {
      currentPeriod: this._asNumberOrNull(game.period),
      currentPeriodOrdinal: this._nhlScoreboardPeriodOrdinal(periodDescriptor),
      currentPeriodTimeRemaining: this._nhlScoreboardText(game.gameClock || ""),
      teams: {
        away: { shotsOnGoal: away.shotsOnGoal },
        home: { shotsOnGoal: home.shotsOnGoal }
      }
    };

    const gamePk = this._asNumberOrNull(game.gamePk || game.gameId || game.id);
    const gameDate = game.gameDate || game.startTimeUTC || null;

    return {
      gamePk: gamePk != null ? gamePk : (game.gamePk || game.gameId || game.id),
      gameDate,
      startTimeUTC: game.startTimeUTC || gameDate || null,
      season: game.seasonId || game.season || null,
      status,
      linescore,
      teams: {
        away: { team: away.team, score: away.score },
        home: { team: home.team, score: home.score }
      }
    };
  },

  _normalizeNhlStatsRestTeam(game, side) {
    const prefix = side === "home" ? "home" : "away";

    const abbr = this._nhlScoreboardText(
      game[`${prefix}TeamAbbrev`]
        || game[`${prefix}TeamAbbreviation`]
        || game[`${prefix}TeamTriCode`]
        || game[`${prefix}TeamShortName`]
        || ""
    ).toUpperCase();

    const location = this._nhlScoreboardText(
      game[`${prefix}TeamPlaceName`]
        || game[`${prefix}TeamLocation`]
        || game[`${prefix}TeamCity`]
        || game[`${prefix}TeamMarket`]
        || ""
    );

    const name = this._nhlScoreboardText(
      game[`${prefix}TeamCommonName`]
        || game[`${prefix}TeamName`]
        || game[`${prefix}TeamNickName`]
        || game[`${prefix}TeamFullName`]
        || ""
    );

    const shortName = this._nhlScoreboardText(game[`${prefix}TeamShortName`] || name || abbr || "");

    const display = (location && name) ? `${location} ${name}`.trim() : (name || location || abbr || "");

    const shotKeys = [
      `${prefix}TeamShotsOnGoal`,
      `${prefix}TeamSOG`,
      `${prefix}TeamSoG`,
      `${prefix}TeamShots`,
      `${prefix}ShotsOnGoal`,
      `${prefix}Shots`
    ];
    let shots = null;
    for (let i = 0; i < shotKeys.length; i += 1) {
      shots = this._asNumberOrNull(game[shotKeys[i]]);
      if (shots != null) break;
    }

    const id = this._asNumberOrNull(game[`${prefix}TeamId`] || game[`${prefix}TeamID`] || game[`${prefix}Team`]);

    const scoreKeys = [
      `${prefix}TeamScore`,
      `${prefix}Score`
    ];
    let score = null;
    for (let j = 0; j < scoreKeys.length; j += 1) {
      score = this._asNumberOrNull(game[scoreKeys[j]]);
      if (score != null) break;
    }

    return {
      team: {
        id: id != null ? id : undefined,
        name: display,
        teamName: name || display,
        locationName: location,
        abbreviation: abbr,
        teamAbbreviation: abbr,
        shortName
      },
      score,
      shotsOnGoal: shots
    };
  },

  _normalizeNhlScoreboardTeam(team) {
    if (!team) {
      return {
        team: {},
        score: null,
        shotsOnGoal: null
      };
    }

    const abbrRaw = this._nhlScoreboardText(team.teamAbbrev || team.abbrev || team.triCode || team.teamCode || team.shortName || "");
    const abbr = abbrRaw ? abbrRaw.toUpperCase() : "";
    const place = this._nhlScoreboardText(team.placeName || team.locationName || team.city || team.market || "");
    const name = this._nhlScoreboardText(team.teamName || team.nickName || team.name || "");
    const shortName = this._nhlScoreboardText(team.shortName || name || abbr || "");
    const display = (place && name) ? `${place} ${name}`.trim() : (name || place || abbr || "");

    return {
      team: {
        id: (typeof team.id !== "undefined") ? team.id : undefined,
        name: display,
        teamName: name || display,
        locationName: place,
        abbreviation: abbr,
        teamAbbreviation: abbr,
        shortName: shortName
      },
      score: this._asNumberOrNull((typeof team.score !== "undefined") ? team.score : team.goals),
      shotsOnGoal: this._asNumberOrNull(team.sog != null ? team.sog : team.shotsOnGoal)
    };
  },

  _nhlScoreboardText(value) {
    if (value == null) return "";
    if (typeof value === "string") return value.trim();
    if (typeof value === "number" || typeof value === "boolean") {
      return String(value);
    }

    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i += 1) {
        const text = this._nhlScoreboardText(value[i]);
        if (text) return text;
      }
      return "";
    }

    if (typeof value === "object") {
      const preferredKeys = ["default", "en", "en_US", "en-us", "english", "text", "name"]; // scoreboard locales vary
      for (let i = 0; i < preferredKeys.length; i += 1) {
        const key = preferredKeys[i];
        if (Object.prototype.hasOwnProperty.call(value, key)) {
          const text = this._nhlScoreboardText(value[key]);
          if (text) return text;
        }
      }

      const keys = Object.keys(value);
      for (let j = 0; j < keys.length; j += 1) {
        const text = this._nhlScoreboardText(value[keys[j]]);
        if (text) return text;
      }
      return "";
    }

    return String(value);
  },

  _nhlScoreboardStatus(game, periodDescriptor) {
    const stateRaw = (game && game.gameState) ? this._nhlScoreboardText(game.gameState) : "";
    const state = stateRaw.toUpperCase();
    const scheduleRaw = (game && game.gameScheduleState) ? this._nhlScoreboardText(game.gameScheduleState) : "";
    const schedule = scheduleRaw.toUpperCase();
    const clockRaw = (game && game.clock) ? this._nhlScoreboardText(game.clock) : "";
    const periodRemainingRaw = (periodDescriptor && periodDescriptor.periodTimeRemaining)
      ? this._nhlScoreboardText(periodDescriptor.periodTimeRemaining)
      : "";
    const timeRemainingRaw = periodRemainingRaw || clockRaw;

    let abstract = "Preview";
    let detailed = "";

    if (state === "LIVE" || state === "CRIT" || state === "CRIT_NONOT") {
      abstract = "Live";
      const ord = this._nhlScoreboardPeriodOrdinal(periodDescriptor);
      const remaining = (timeRemainingRaw || "").trim();
      if (remaining && remaining.toUpperCase() === "END") {
        detailed = ((ord ? ord + " " : "") + "End").trim();
      } else {
        const parts = [];
        if (ord) parts.push(ord);
        if (remaining) parts.push(remaining);
        detailed = parts.join(" ").trim();
      }
      if (!detailed) detailed = "Live";
    } else if (state === "FINAL" || state === "OFF" || state === "COMPLETE" || state === "COMPLETED") {
      abstract = "Final";
      detailed = this._nhlScoreboardFinalDetail(periodDescriptor);
    } else if (state === "POSTPONED" || schedule === "PPD") {
      abstract = "Preview";
      detailed = "Postponed";
    } else if (state === "SUSP" || schedule === "SUSP") {
      abstract = "Preview";
      detailed = "Suspended";
    } else if (state === "FUT" || state === "PRE" || state === "SCHEDULED") {
      abstract = "Preview";
      detailed = "Scheduled";
    } else if (state === "CANCELLED" || state === "CNCL") {
      abstract = "Preview";
      detailed = "Cancelled";
    }

    if (!detailed) {
      if (scheduleRaw) detailed = scheduleRaw;
      else detailed = stateRaw;
    }

    return {
      abstractGameState: abstract,
      detailedState: detailed
    };
  },

  _nhlScoreboardPeriodOrdinal(periodDescriptor) {
    const number = this._asNumberOrNull(periodDescriptor && periodDescriptor.number);
    const type = ((periodDescriptor && periodDescriptor.periodType) || "").toString().toUpperCase();

    if (!Number.isFinite(number)) return "";

    if (type === "SO") return "SO";
    if (type === "OT") {
      if (number <= 4) return "OT";
      return `${number - 3}OT`;
    }

    if (number === 1) return "1st";
    if (number === 2) return "2nd";
    if (number === 3) return "3rd";
    return `${number}th`;
  },

  _nhlScoreboardFinalDetail(periodDescriptor) {
    const type = ((periodDescriptor && periodDescriptor.periodType) || "").toString().toUpperCase();
    const number = this._asNumberOrNull(periodDescriptor && periodDescriptor.number);

    if (type === "SO") return "Final/SO";
    if (type === "OT") {
      if (number && number > 4) {
        return `Final/${number - 3}OT`;
      }
      return "Final/OT";
    }
    return "Final";
  },

  _asNumberOrNull(value) {
    if (value == null) return null;
    if (typeof value === "number" && Number.isFinite(value)) return value;

    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;

    const intVal = parseInt(value, 10);
    return Number.isFinite(intVal) ? intVal : null;
  },



  async _fetchOlympicHockeyGames(league) {
    const leagueKey = league === "olympic_whockey" ? "olympic_whockey" : "olympic_mhockey";
    const providerPlans = leagueKey === "olympic_whockey"
      ? [
        { name: "espn_womens_olympics", fetcher: (dateIso, dateCompact) => this.fetchOlympicScoreboardWomen(dateIso, dateCompact) },
        { name: "olympics_com", fetcher: (dateIso) => this._fetchOlympicsComFallback(leagueKey, dateIso) },
        { name: "iihf", fetcher: (dateIso) => this._fetchIihfFallback(leagueKey, dateIso) },
        { name: "thesportsdb", fetcher: (dateIso) => this._fetchTheSportsDbFallback(leagueKey, dateIso) },
        { name: "wikipedia", fetcher: (dateIso) => this._fetchWikipediaFinalsFallback(leagueKey, dateIso) }
      ]
      : [
        { name: "espn_mens_olympics", fetcher: (dateIso, dateCompact) => this.fetchOlympicScoreboardMen(dateIso, dateCompact) },
        { name: "olympics_com", fetcher: (dateIso) => this._fetchOlympicsComFallback(leagueKey, dateIso) },
        { name: "iihf", fetcher: (dateIso) => this._fetchIihfFallback(leagueKey, dateIso) },
        { name: "thesportsdb", fetcher: (dateIso) => this._fetchTheSportsDbFallback(leagueKey, dateIso) },
        { name: "wikipedia", fetcher: (dateIso) => this._fetchWikipediaFinalsFallback(leagueKey, dateIso) }
      ];

    try {
      const context = this._getScoreboardDateContext({ previousDayCutoffMinutes: 3 * 60 });
      const { dateIso, dateCompact } = context;
      let normalizedGames = [];
      let scheduleGames = [];
      if (context.beforeUpdateCutoff) {
        try {
          const scheduleCandidate = await providerPlans[0].fetcher(context.todayIso, context.todayCompact);
          scheduleGames = this._normalizedGamesToLegacyEvents(Array.isArray(scheduleCandidate) ? scheduleCandidate : []);
        } catch (scheduleError) {
          console.warn(`⚠️ ${leagueKey} current-day schedule fetch failed for ${context.todayIso}:`, scheduleError.message || scheduleError);
        }
      }
      let providerUsed = "none";

      for (let i = 0; i < providerPlans.length; i += 1) {
        const provider = providerPlans[i];
        try {
          const cached = this._getProviderCache(provider.name, leagueKey, dateIso);
          if (cached) {
            normalizedGames = cached;
            providerUsed = `${provider.name} (cache)`;
            break;
          }

          const candidate = await provider.fetcher(dateIso, dateCompact);
          const games = Array.isArray(candidate) ? candidate : [];
          if (games.length > 0) {
            normalizedGames = games;
            providerUsed = provider.name;
            this._setProviderCache(provider.name, leagueKey, dateIso, games);
            break;
          }
          console.info(`ℹ️ ${leagueKey} provider ${provider.name} returned 0 games, trying fallback.`);
        } catch (providerError) {
          console.warn(`⚠️ ${leagueKey} provider ${provider.name} failed, trying fallback:`, providerError.message || providerError);
        }
      }

      if (normalizedGames.length === 0) {
        const resultPageEvents = await this._fetchOlympicResultsPageGames(leagueKey, dateIso);
        const resultsFallbackGames = this._normalizedOlympicGamesFromEvents(resultPageEvents, leagueKey, "espn_results_page");
        if (resultsFallbackGames.length > 0) {
          normalizedGames = resultsFallbackGames;
          providerUsed = "espn_results_page";
        }
      }

      if (normalizedGames.length > 0) {
        this._olympicLastGoodByLeague[leagueKey] = normalizedGames;
      } else if (Array.isArray(this._olympicLastGoodByLeague[leagueKey]) && this._olympicLastGoodByLeague[leagueKey].length > 0) {
        normalizedGames = this._olympicLastGoodByLeague[leagueKey];
        providerUsed = "last_good_cache";
      }

      const events = this._normalizedGamesToLegacyEvents(normalizedGames);
      const displayEvents = context.beforeUpdateCutoff ? this._finalGamesOnly(events) : events;
      console.log(`🥅 Sending ${displayEvents.length} ${leagueKey} games for ${dateIso} to front-end via ${providerUsed}.`);
      this._notifyGames(leagueKey, displayEvents, {
        scheduleGames,
        showingPreviousFinals: context.beforeUpdateCutoff,
        olympicDiagnostics: {
          providerUsed,
          fetchedAtUTC: new Date().toISOString(),
          gameCount: events.length,
          dateIso
        }
      });
    } catch (e) {
      console.error(`🚨 ${leagueKey} fetchGames failed:`, e);
      const fallbackGames = Array.isArray(this._olympicLastGoodByLeague[leagueKey]) ? this._olympicLastGoodByLeague[leagueKey] : [];
      this._notifyGamesWithFallback(leagueKey, this._normalizedGamesToLegacyEvents(fallbackGames), { errorMessage: e.message });
    }
  },

  async fetchOlympicScoreboardMen(dateIso, dateCompact) {
    const url = `https://site.api.espn.com/apis/site/v2/sports/hockey/mens-olympics/scoreboard?dates=${dateCompact || String(dateIso || "").replace(/-/g, "")}`;
    const json = await this._fetchJson(url, {}, "Olympic men's ESPN scoreboard");
    return this.normalizeEspnOlympicResponse(json, "olympic_mhockey", "espn_mens_olympics");
  },

  async fetchOlympicScoreboardWomen(dateIso, dateCompact) {
    const url = `https://site.api.espn.com/apis/site/v2/sports/hockey/womens-olympics/scoreboard?dates=${dateCompact || String(dateIso || "").replace(/-/g, "")}`;
    const json = await this._fetchJson(url, {}, "Olympic women's ESPN scoreboard");
    return this.normalizeEspnOlympicResponse(json, "olympic_whockey", "espn_womens_olympics");
  },

  normalizeEspnOlympicResponse(json, leagueKey, providerName) {
    const events = this._collectEspnScoreboardEvents(json);
    return this._normalizedOlympicGamesFromEvents(events, leagueKey, providerName);
  },

  _normalizedOlympicGamesFromEvents(events, leagueKey, providerName) {
    const fetchedAtUTC = new Date().toISOString();
    const normalized = [];
    const eventList = Array.isArray(events) ? events : [];
    for (let i = 0; i < eventList.length; i += 1) {
      const event = eventList[i] || {};
      const competition = event && Array.isArray(event.competitions)
        ? event.competitions[0]
        : (event.competition && typeof event.competition === "object" ? event.competition : null);
      const competitors = competition && Array.isArray(competition.competitors) ? competition.competitors : [];
      if (competitors.length < 2) continue;
      const homeCompetitor = competitors.find((item) => item && item.homeAway === "home") || competitors[0] || {};
      const awayCompetitor = competitors.find((item) => item && item.homeAway === "away") || competitors[1] || {};
      const status = this._normalizeOlympicStatus(event.status || (competition && competition.status) || {});

      const homeTeam = this._normalizeOlympicTeam(homeCompetitor);
      const awayTeam = this._normalizeOlympicTeam(awayCompetitor);
      if (!homeTeam || !awayTeam) continue;

      normalized.push({
        leagueKey,
        gameId: String(event.id || (competition && competition.id) || `${leagueKey}-${i}`),
        startTimeUTC: this._firstString(
          event.date,
          event.startDate,
          competition && (competition.date || competition.startDate),
          ""
        ),
        status: status.status,
        period: status.period,
        clock: status.clock,
        home: homeTeam,
        away: awayTeam,
        venue: competition && competition.venue ? (competition.venue.fullName || competition.venue.name || "") : "",
        source: { providerName, fetchedAtUTC }
      });
    }

    normalized.sort((a, b) => {
      const da = this._firstDate(a.startTimeUTC);
      const db = this._firstDate(b.startTimeUTC);
      if (da && db) return da - db;
      if (da) return -1;
      if (db) return 1;
      return 0;
    });

    return normalized;
  },

  _normalizeOlympicStatus(statusObj) {
    const rawType = (((statusObj || {}).type || {}).state || "").toString().toLowerCase();
    const detailed = (((statusObj || {}).type || {}).description || (statusObj || {}).detail || "").toString();
    const period = (((statusObj || {}).type || {}).shortDetail || "").toString();
    const clock = ((statusObj || {}).displayClock || "").toString();

    let status = "pre";
    if (rawType === "in" || rawType === "live") status = "live";
    else if (rawType === "post" || rawType === "final") status = "final";

    return { status, detailed, period, clock };
  },

  _normalizeOlympicTeam(competitor) {
    const team = (competitor && competitor.team) || {};
    const name = team.displayName || team.shortDisplayName || team.name || competitor.displayName || "";
    const code3 = String(team.abbreviation || team.shortDisplayName || "").trim().toUpperCase().slice(0, 3);
    if (!name && !code3) return null;
    return {
      code3,
      name,
      score: competitor && competitor.score != null ? String(competitor.score) : ""
    };
  },

  _normalizedGamesToLegacyEvents(games) {
    const list = Array.isArray(games) ? games : [];
    return list.map((game) => {
      const statusObj = this._legacyStatusFromNormalized(game);
      return {
        id: game.gameId,
        date: game.startTimeUTC,
        competitions: [{
          date: game.startTimeUTC,
          competitors: [
            { homeAway: "away", score: game.away && game.away.score, team: { abbreviation: game.away && game.away.code3, displayName: game.away && game.away.name } },
            { homeAway: "home", score: game.home && game.home.score, team: { abbreviation: game.home && game.home.code3, displayName: game.home && game.home.name } }
          ],
          venue: { fullName: game.venue || "" },
          status: statusObj
        }],
        status: statusObj
      };
    });
  },

  _legacyStatusFromNormalized(game) {
    const state = (game && game.status) || "pre";
    const isLive = state === "live";
    const isFinal = state === "final";
    return {
      abstractGameState: isLive ? "Live" : (isFinal ? "Final" : "Preview"),
      detailedState: isLive
        ? (game.period || game.clock || "In Progress")
        : (isFinal ? "Final" : "Scheduled"),
      displayClock: (game && game.clock) || "",
      period: (game && game.period) || "",
      type: {
        state: isLive ? "in" : (isFinal ? "post" : "pre"),
        description: isLive ? "In Progress" : (isFinal ? "Final" : "Scheduled"),
        shortDetail: (game && game.period) || (isFinal ? "Final" : "Scheduled")
      }
    };
  },

  _getProviderCache(providerName, leagueKey, dateIso) {
    const ttlMs = Math.max(15000, Number(this.config && this.config.providerCacheMs) || 20000);
    const key = `${providerName}|${leagueKey}|${dateIso}`;
    const entry = this._providerCache.get(key);
    if (!entry) return null;
    if ((Date.now() - entry.savedAtMs) > ttlMs) {
      this._providerCache.delete(key);
      return null;
    }
    return Array.isArray(entry.games) ? entry.games : null;
  },

  _setProviderCache(providerName, leagueKey, dateIso, games) {
    const key = `${providerName}|${leagueKey}|${dateIso}`;
    this._providerCache.set(key, {
      savedAtMs: Date.now(),
      games: Array.isArray(games) ? games : []
    });
  },

  async _fetchOlympicsComFallback(_leagueKey, _dateIso) {
    // TODO: olympics.com HTML/JSON discovery provider integration.
    return [];
  },

  async _fetchIihfFallback(_leagueKey, _dateIso) {
    // TODO: IIHF Olympic schedule/results provider integration.
    return [];
  },

  async _fetchTheSportsDbFallback(_leagueKey, _dateIso) {
    // TODO: TheSportsDB free community API provider integration.
    return [];
  },

  async _fetchWikipediaFinalsFallback(_leagueKey, _dateIso) {
    // TODO: Wikipedia/Wikidata completed-game finals fallback integration.
    return [];
  },

  async _fetchOlympicResultsPageGames(league, dateIso) {
    const urls = [
      "https://www.espn.com/olympics/winter/2026/results",
      "https://www.espn.com/olympics/winter/_/year/2026/results"
    ];

    for (let i = 0; i < urls.length; i += 1) {
      const url = urls[i];
      try {
        const html = await this._fetchText(url, {
          headers: {
            "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "accept-language": "en-US,en;q=0.9"
          }
        }, "Olympic ESPN results page");
        const roots = this._extractEspnPageStatePayloads(html);
        const rawGames = [];

        for (let r = 0; r < roots.length; r += 1) {
          this._collectOlympicResultsCandidates(roots[r], rawGames);
        }

        const normalized = [];
        for (let g = 0; g < rawGames.length; g += 1) {
          const candidate = rawGames[g] || {};
          if (!this._resultCandidateMatchesLeague(candidate, league)) continue;

          const normalizedGame = this._normalizeOlympicResultsGame(candidate.game);
          if (!normalizedGame) continue;

          const gameDate = this._firstDate(
            normalizedGame.date,
            normalizedGame.competitions && normalizedGame.competitions[0] && normalizedGame.competitions[0].date
          );
          const gameDateIso = gameDate ? gameDate.toISOString().slice(0, 10) : "";
          if (dateIso && gameDateIso && gameDateIso !== dateIso) continue;

          normalized.push(normalizedGame);
        }

        if (normalized.length > 0) {
          return this._dedupeEspnEvents(normalized);
        }
      } catch (err) {
        console.warn(`⚠️ ${league} results-page fallback failed at ${url}:`, err.message || err);
      }
    }

    return [];
  },

  _extractEspnPageStatePayloads(html) {
    if (!html || typeof html !== "string") return [];
    const payloads = [];

    const parseAndPush = (jsonText) => {
      if (!jsonText || typeof jsonText !== "string") return;
      try {
        payloads.push(JSON.parse(jsonText));
      } catch (_err) {
        // ignore malformed payloads
      }
    };

    const nextDataMatch = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
    if (nextDataMatch && nextDataMatch[1]) parseAndPush(nextDataMatch[1].trim());

    const fittMatch = html.match(/window\[['"]__espnfitt__['"]\]\s*=\s*([\s\S]*?);\s*<\/script>/i);
    if (fittMatch && fittMatch[1]) parseAndPush(fittMatch[1].trim());

    const initialStateMatch = html.match(/window\.__INITIAL_STATE__\s*=\s*([\s\S]*?);\s*(?:window\.|<\/script>)/i);
    if (initialStateMatch && initialStateMatch[1]) parseAndPush(initialStateMatch[1].trim());

    return payloads;
  },

  _collectOlympicResultsCandidates(value, out, depth = 0, seen = null, context = null) {
    if (!value || depth > 14) return;
    if (!seen) seen = new Set();
    if (!context) context = { sport: null, division: null };

    if (typeof value === "object") {
      if (seen.has(value)) return;
      seen.add(value);
    }

    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i += 1) {
        this._collectOlympicResultsCandidates(value[i], out, depth + 1, seen, context);
      }
      return;
    }

    if (typeof value !== "object") return;

    const label = this._extractOlympicSectionLabel(value);
    const nextContext = {
      sport: context.sport,
      division: context.division
    };

    if (label) {
      if (this._labelMentionsIceHockey(label)) nextContext.sport = "ice_hockey";
      const division = this._extractOlympicDivisionFromText(label);
      if (division) nextContext.division = division;
    }

    const competitors = Array.isArray(value.competitors)
      ? value.competitors
      : (value.competition && Array.isArray(value.competition.competitors) ? value.competition.competitors : null);
    const hasCompetitionShape = competitors && competitors.length >= 2 && (value.date || value.startDate || value.status || value.competition);
    if (hasCompetitionShape) {
      const rawDivision = this._extractOlympicDivisionFromText(JSON.stringify(value));
      const division = rawDivision || nextContext.division;
      const sport = nextContext.sport || (this._labelMentionsIceHockey(JSON.stringify(value)) ? "ice_hockey" : null);

      out.push({
        game: value,
        sport,
        division
      });
    }

    const keys = Object.keys(value);
    for (let k = 0; k < keys.length; k += 1) {
      this._collectOlympicResultsCandidates(value[keys[k]], out, depth + 1, seen, nextContext);
    }
  },

  _extractOlympicSectionLabel(value) {
    if (!value || typeof value !== "object") return "";

    const candidates = [
      value.header,
      value.title,
      value.name,
      value.shortName,
      value.displayName,
      value.description,
      value.text,
      value.label
    ];

    for (let i = 0; i < candidates.length; i += 1) {
      const entry = candidates[i];
      if (typeof entry === "string" && entry.trim()) return entry;
      if (entry && typeof entry === "object") {
        const nested = [entry.text, entry.label, entry.displayName, entry.name, entry.shortText];
        for (let n = 0; n < nested.length; n += 1) {
          if (typeof nested[n] === "string" && nested[n].trim()) return nested[n];
        }
      }
    }

    return "";
  },

  _extractOlympicDivisionFromText(text) {
    if (!text || typeof text !== "string") return null;
    const lower = text.toLowerCase();
    if (/women\b|women's|womens/.test(lower)) return "women";
    if (/men\b|men's|mens/.test(lower)) return "men";
    return null;
  },

  _labelMentionsIceHockey(text) {
    if (!text || typeof text !== "string") return false;
    return text.toLowerCase().includes("ice hockey");
  },

  _resultCandidateMatchesLeague(candidate, league) {
    if (!candidate || typeof candidate !== "object") return false;
    if (candidate.sport !== "ice_hockey") return false;

    if (league === "olympic_whockey") return candidate.division === "women";
    if (league === "olympic_mhockey") return candidate.division === "men";
    return true;
  },

  _normalizeOlympicResultsGame(raw) {
    if (!raw || typeof raw !== "object") return null;
    const source = raw.competition && typeof raw.competition === "object" ? raw.competition : raw;
    const competitors = Array.isArray(source.competitors) ? source.competitors : [];
    if (competitors.length < 2) return null;

    const normalizedCompetitors = [];
    for (let i = 0; i < competitors.length; i += 1) {
      const entry = competitors[i] || {};
      const team = entry.team || entry.athlete || entry.participant || {};
      const name = team.displayName || team.shortDisplayName || team.name || entry.displayName || entry.name;
      const abbr = team.abbreviation || entry.abbreviation || team.shortName || (name ? String(name).slice(0, 3).toUpperCase() : "");
      if (!name && !abbr) continue;

      normalizedCompetitors.push({
        homeAway: entry.homeAway || (i === 0 ? "home" : "away"),
        score: entry.score != null ? String(entry.score) : null,
        winner: !!entry.winner,
        team: {
          abbreviation: abbr,
          displayName: name || abbr,
          shortDisplayName: team.shortDisplayName || name || abbr,
          logo: team.logo || team.logos || null
        }
      });
    }

    if (normalizedCompetitors.length < 2) return null;

    const name = source.name || raw.name || source.shortName || raw.shortName || "Olympic Ice Hockey";
    const status = source.status || raw.status || {};

    return {
      id: source.id || raw.id || raw.uid || null,
      uid: source.uid || raw.uid || null,
      name,
      shortName: source.shortName || raw.shortName || name,
      date: source.date || source.startDate || raw.date || raw.startDate || null,
      status,
      competitions: [
        {
          id: source.id || raw.id || null,
          date: source.date || source.startDate || raw.date || raw.startDate || null,
          status,
          competitors: normalizedCompetitors
        }
      ]
    };
  },

  _dedupeEspnEvents(events) {
    const map = new Map();
    for (let i = 0; i < events.length; i += 1) {
      const event = events[i];
      if (!event) continue;
      const key = event.id || event.uid || `${event.shortName || "evt"}-${event.date || i}`;
      if (!map.has(key)) map.set(key, event);
    }
    return Array.from(map.values());
  },

  async _fetchNbaGames() {
    try {
      const context = this._getScoreboardDateContext();
      const { dateIso, dateCompact } = context;
      const url = `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${dateCompact}`;
      const json = await this._fetchJson(url, {}, "NBA ESPN scoreboard");
      const events = this._collectEspnScoreboardEvents(json);

      events.sort((a, b) => {
        const dateA = this._firstDate(
          a && a.date,
          a && a.startDate,
          a && a.startTimeUTC,
          a && a.competitions && a.competitions[0] && (a.competitions[0].date || a.competitions[0].startDate || a.competitions[0].startTimeUTC)
        );
        const dateB = this._firstDate(
          b && b.date,
          b && b.startDate,
          b && b.startTimeUTC,
          b && b.competitions && b.competitions[0] && (b.competitions[0].date || b.competitions[0].startDate || b.competitions[0].startTimeUTC)
        );

        if (dateA && dateB) return dateA - dateB;
        if (dateA) return -1;
        if (dateB) return 1;
        return 0;
      });

      let scheduleGames = [];
      if (context.beforeUpdateCutoff) {
        const scheduleUrl = `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${context.todayCompact}`;
        try {
          scheduleGames = ScoreboardNormalizer.normalizeEspnNbaEvents(
            this._collectEspnScoreboardEvents(await this._fetchJson(scheduleUrl, {}, scheduleUrl))
          );
        } catch (scheduleError) {
          console.warn(`⚠️ Schedule fetch failed for ${context.todayIso}:`, scheduleError.message || scheduleError);
        }
      }
      const games = ScoreboardNormalizer.normalizeEspnNbaEvents(events);
      const displayEvents = context.beforeUpdateCutoff ? this._finalGamesOnly(games) : games;
      console.log(`🏀 Sending ${displayEvents.length} NBA games for ${dateIso} to front-end.`);
      this._notifyGames("nba", displayEvents, { scheduleGames, showingPreviousFinals: context.beforeUpdateCutoff });
    } catch (e) {
      console.error("🚨 NBA fetchGames failed:", e);
      this._notifyGamesWithFallback("nba", [], { errorMessage: e.message });
    }
  },

  _collectEspnScoreboardEvents(json) {
    if (!json || typeof json !== "object") return [];
    const collected = [];

    const pushEvents = (value) => {
      if (!Array.isArray(value)) return;
      for (let i = 0; i < value.length; i += 1) {
        if (value[i]) collected.push(value[i]);
      }
    };

    pushEvents(json.events);
    pushEvents(json.games);

    if (json.content && typeof json.content === "object") {
      pushEvents(json.content.events);
      if (json.content.schedule && typeof json.content.schedule === "object") {
        pushEvents(json.content.schedule.events);
        pushEvents(json.content.schedule.items);
      }
    }

    if (json.scoreboard && typeof json.scoreboard === "object") {
      pushEvents(json.scoreboard.events);
    }

    return collected;
  },

  _worldCupFinalRoundWindow(todayIso) {
    const date = String(todayIso || "");
    const windows = [
      {
        key: "quarterfinals",
        label: "Quarterfinals",
        fetchStartIso: "2026-07-08",
        fetchEndIso: "2026-07-11",
        displayStartIso: "2026-07-08",
        displayEndIso: "2026-07-12"
      },
      {
        key: "semifinals",
        label: "Semifinals",
        fetchStartIso: "2026-07-14",
        fetchEndIso: "2026-07-15",
        displayStartIso: "2026-07-13",
        displayEndIso: "2026-07-16"
      },
      {
        key: "finals",
        label: "Finals",
        fetchStartIso: "2026-07-18",
        fetchEndIso: "2026-07-19",
        displayStartIso: "2026-07-17",
        displayEndIso: "2026-07-20"
      }
    ];

    for (let i = 0; i < windows.length; i += 1) {
      const window = windows[i];
      if (date >= window.displayStartIso && date <= window.displayEndIso) return window;
    }

    return null;
  },

  _worldCupRoundDateCompact(window) {
    if (!window) return null;
    const start = String(window.fetchStartIso || "").replace(/-/g, "");
    const end = String(window.fetchEndIso || "").replace(/-/g, "");
    if (!start || !end) return null;
    return start === end ? start : `${start}-${end}`;
  },

  _annotateWorldCupFinalRoundEvents(events, window) {
    if (!Array.isArray(events) || !window) return events;
    return events.map((event) => {
      if (!event || typeof event !== "object") return event;
      return Object.assign({}, event, { worldCupRoundLabel: window.label, worldCupRoundKey: window.key });
    });
  },

  _worldCupFinalsDisplayWeight(event) {
    const text = [
      event && event.name,
      event && event.shortName,
      event && event.season && event.season.displayName,
      event && event.competitions && event.competitions[0] && event.competitions[0].notes && event.competitions[0].notes[0] && event.competitions[0].notes[0].headline
    ].filter(Boolean).join(" ").toLowerCase();

    if (/third|3rd|third-place|3rd-place|bronze/.test(text)) return 1;
    if (/final|championship/.test(text)) return 0;
    return 0;
  },

  _worldCupEventDate(event) {
    return this._firstDate(
      event && event.date,
      event && event.startDate,
      event && event.startTimeUTC,
      event && event.competitions && event.competitions[0] && (event.competitions[0].date || event.competitions[0].startDate || event.competitions[0].startTimeUTC)
    );
  },

  _orderWorldCupFinalRoundEvents(events, window) {
    if (!Array.isArray(events) || !window || !/^(quarterfinals|semifinals|finals)$/.test(window.key || "")) return events;
    return events.slice().sort((a, b) => {
      const finalA = this._isFinalGame(a);
      const finalB = this._isFinalGame(b);
      if (finalA !== finalB) return finalA ? 1 : -1;

      if (window.key === "finals" && finalA && finalB) {
        const weightA = this._worldCupFinalsDisplayWeight(a);
        const weightB = this._worldCupFinalsDisplayWeight(b);
        if (weightA !== weightB) return weightA - weightB;
      }

      const dateA = this._worldCupEventDate(a);
      const dateB = this._worldCupEventDate(b);
      if (dateA && dateB) return dateA - dateB;
      if (dateA) return -1;
      if (dateB) return 1;

      if (window.key === "finals") {
        const weightA = this._worldCupFinalsDisplayWeight(a);
        const weightB = this._worldCupFinalsDisplayWeight(b);
        if (weightA !== weightB) return weightA - weightB;
      }

      return 0;
    });
  },

  async _fetchWorldCupGames() {
    try {
      const context = this._getScoreboardDateContext();
      const roundWindow = this._worldCupFinalRoundWindow(context.todayIso);
      const { dateIso, dateCompact } = context;
      const worldCupDates = this._worldCupRoundDateCompact(roundWindow) || dateCompact;
      const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/fifa.world/scoreboard?dates=${worldCupDates}`;
      const json = await this._fetchJson(url, {}, url);
      const events = this._annotateWorldCupFinalRoundEvents(this._collectEspnScoreboardEvents(json), roundWindow);

      events.sort((a, b) => {
        const dateA = this._firstDate(
          a && a.date,
          a && a.startDate,
          a && a.startTimeUTC,
          a && a.competitions && a.competitions[0] && (a.competitions[0].date || a.competitions[0].startDate || a.competitions[0].startTimeUTC)
        );
        const dateB = this._firstDate(
          b && b.date,
          b && b.startDate,
          b && b.startTimeUTC,
          b && b.competitions && b.competitions[0] && (b.competitions[0].date || b.competitions[0].startDate || b.competitions[0].startTimeUTC)
        );

        if (dateA && dateB) return dateA - dateB;
        if (dateA) return -1;
        if (dateB) return 1;
        return 0;
      });

      let scheduleGames = [];
      if (!roundWindow && context.beforeUpdateCutoff) {
        const scheduleUrl = `https://site.api.espn.com/apis/site/v2/sports/soccer/fifa.world/scoreboard?dates=${context.todayCompact}`;
        try {
          scheduleGames = this._collectEspnScoreboardEvents(await this._fetchJson(scheduleUrl, {}, scheduleUrl));
        } catch (scheduleError) {
          console.warn(`⚠️ Schedule fetch failed for ${context.todayIso}:`, scheduleError.message || scheduleError);
        }
      }
      const roundEvents = this._orderWorldCupFinalRoundEvents(events, roundWindow);
      const displayEvents = (!roundWindow && context.beforeUpdateCutoff) ? this._finalGamesOnly(roundEvents) : roundEvents;
      const extras = { scheduleGames, showingPreviousFinals: !roundWindow && context.beforeUpdateCutoff };
      if (roundWindow) {
        extras.worldCupRoundKey = roundWindow.key;
        extras.worldCupRoundLabel = roundWindow.label;
      }
      console.log(`⚽ Sending ${displayEvents.length} World Cup games for ${roundWindow ? worldCupDates : dateIso} to front-end.`);
      this._notifyGames("worldcup", displayEvents, extras);
    } catch (e) {
      console.error("🚨 World Cup fetchGames failed:", e);
      this._notifyGamesWithFallback("worldcup", [], { errorMessage: e.message });
    }
  },

  _espnEventDate(event) {
    return this._firstDate(
      event && event.date,
      event && event.startDate,
      event && event.startTimeUTC,
      event && event.competitions && event.competitions[0] && (event.competitions[0].date || event.competitions[0].startDate || event.competitions[0].startTimeUTC)
    );
  },

  _sortEspnEventsByDate(events) {
    return (Array.isArray(events) ? events.slice() : []).sort((a, b) => {
      const dateA = this._espnEventDate(a);
      const dateB = this._espnEventDate(b);
      if (dateA && dateB) return dateA - dateB;
      if (dateA) return -1;
      if (dateB) return 1;
      return 0;
    });
  },

  async _fetchMlsGames() {
    const baseUrl = "https://site.api.espn.com/apis/site/v2/sports/soccer/usa.1/scoreboard";
    try {
      const context = this._getScoreboardDateContext();
      const { dateIso, dateCompact } = context;
      const url = `${baseUrl}?dates=${dateCompact}`;
      const json = await this._fetchJson(url, {}, url);
      const events = this._sortEspnEventsByDate(this._collectEspnScoreboardEvents(json));

      let scheduleGames = [];
      if (context.beforeUpdateCutoff) {
        const scheduleUrl = `${baseUrl}?dates=${context.todayCompact}`;
        try {
          scheduleGames = this._sortEspnEventsByDate(
            this._collectEspnScoreboardEvents(await this._fetchJson(scheduleUrl, {}, scheduleUrl))
          );
        } catch (scheduleError) {
          console.warn(`⚠️ MLS schedule fetch failed for ${context.todayIso}:`, scheduleError.message || scheduleError);
        }
      }

      const displayEvents = context.beforeUpdateCutoff ? this._finalGamesOnly(events) : events;
      console.log(`⚽ Sending ${displayEvents.length} MLS games for ${dateIso} to front-end.`);
      this._notifyGames("mls", displayEvents, { scheduleGames, showingPreviousFinals: context.beforeUpdateCutoff });
    } catch (e) {
      console.error("🚨 MLS fetchGames failed:", e);
      this._notifyGamesWithFallback("mls", [], { errorMessage: e.message });
    }
  },

  // ESPN groups=80 is FBS. The regular-season board ("ncaafbs") and the bowl board
  // ("ncaafbs_bowls") read the same daily feed and split it by postseason status, so
  // a bowl or CFP game never shows up on both.
  _ncaafbsEventHeadline(event) {
    const competition = event && event.competitions && event.competitions[0];
    const notes = (competition && Array.isArray(competition.notes) && competition.notes)
      || (event && Array.isArray(event.notes) && event.notes)
      || [];
    for (let i = 0; i < notes.length; i += 1) {
      const text = notes[i] && (notes[i].headline || notes[i].text);
      if (text) return String(text);
    }
    return "";
  },

  _isNcaafbsPostseasonEvent(event) {
    if (!event) return false;
    const headline = this._ncaafbsEventHeadline(event);
    const bowlOrPlayoff = /\bbowl\b|college football playoff|\bcfp\b|national championship/i.test(headline);
    const season = event.season || {};
    const seasonType = season.type == null || season.type === "" ? NaN : Number(season.type);
    if (Number.isFinite(seasonType)) {
      // Rivalry games such as the Iron Bowl are regular season, so season type wins
      // over the headline. A postseason-typed game whose headline names neither a
      // bowl nor the playoff (e.g. Army-Navy) stays on the regular board.
      return seasonType === 3 && (!headline || bowlOrPlayoff);
    }
    return String(season.slug || "").toLowerCase() === "post-season" ? (!headline || bowlOrPlayoff) : false;
  },

  _fetchNcaafbsFeed(url) {
    // Both college boards can be configured at once; share one request per poll.
    if (!this._ncaafbsFeedMemo) this._ncaafbsFeedMemo = new Map();
    const hit = this._ncaafbsFeedMemo.get(url);
    if (hit && Date.now() - hit.at < 5000) return hit.promise;
    const promise = this._fetchJson(url, {}, url);
    this._ncaafbsFeedMemo.set(url, { at: Date.now(), promise });
    promise.catch(() => this._ncaafbsFeedMemo.delete(url));
    return promise;
  },

  async _fetchNcaafbsGames(league) {
    const baseUrl = "https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?groups=80&limit=300";
    const wantPostseason = league === "ncaafbs_bowls";
    const select = (json) => this._sortEspnEventsByDate(this._collectEspnScoreboardEvents(json))
      .filter((event) => this._isNcaafbsPostseasonEvent(event) === wantPostseason);
    const label = wantPostseason ? "NCAA FBS bowl" : "NCAA FBS";
    try {
      const context = this._getScoreboardDateContext();
      const { dateIso, dateCompact } = context;
      const events = select(await this._fetchNcaafbsFeed(`${baseUrl}&dates=${dateCompact}`));

      let scheduleGames = [];
      if (context.beforeUpdateCutoff) {
        const scheduleUrl = `${baseUrl}&dates=${context.todayCompact}`;
        try {
          scheduleGames = select(await this._fetchNcaafbsFeed(scheduleUrl));
        } catch (scheduleError) {
          console.warn(`⚠️ ${label} schedule fetch failed for ${context.todayIso}:`, scheduleError.message || scheduleError);
        }
      }

      const displayEvents = context.beforeUpdateCutoff ? this._finalGamesOnly(events) : events;
      console.log(`🏈 Sending ${displayEvents.length} ${label} games for ${dateIso} to front-end.`);
      this._notifyGames(league, displayEvents, { scheduleGames, showingPreviousFinals: context.beforeUpdateCutoff });
    } catch (e) {
      console.error(`🚨 ${label} fetchGames failed:`, e);
      this._notifyGamesWithFallback(league, [], { errorMessage: e.message });
    }
  },

  async _fetchNflGames() {
    try {
      const context = this._getScoreboardDateContext();
      if (context.beforeUpdateCutoff) {
        const previousResults = await this._fetchNflWeekGames([context.previousDateIso]);
        const todayResults = await this._fetchNflWeekGames([context.todayIso]);
        if (previousResults.failedRequests > 0 || todayResults.failedRequests > 0) {
          throw new Error("NFL scoreboard date fetch was incomplete");
        }
        const games = this._finalGamesOnly(previousResults.games);
        console.log(`🏈 Sending ${games.length} NFL final games for ${context.previousDateIso} plus ${todayResults.games.length} scheduled games for ${context.todayIso}.`);
        this._notifyGames("nfl", games, {
          // A single day of games cannot show who is idle for the week.
          teamsOnBye: [],
          scheduleGames: todayResults.games,
          showingPreviousFinals: true
        });
        return;
      }

      const weekRange = this._getNflWeekDateRange();
      let results = await this._fetchNflWeekGames(weekRange.dateIsos);

      // A rejected date request makes the aggregate incomplete even when some
      // other dates succeeded. Prefer ESPN's whole-week response in that case,
      // and let an error reach the last-good fallback rather than publishing a
      // transient empty/partial scoreboard.
      if (results.games.length === 0 || results.failedRequests > 0) {
        let fallbackResults;
        try {
          fallbackResults = await this._fetchNflDefaultWeekGames();
        } catch (fallbackError) {
          if (results.failedRequests > 0) throw fallbackError;
          console.warn("⚠️ NFL default scoreboard fetch failed; keeping complete empty date-range result:", fallbackError.message || fallbackError);
        }
        if (fallbackResults && fallbackResults.games.length > 0) {
          console.info("ℹ️ NFL date-range fetch was empty or incomplete; using default scoreboard feed.");
          results = fallbackResults;
        } else if (results.failedRequests > 0) {
          throw new Error("NFL scoreboard feeds were incomplete");
        }
      }

      if (this._shouldAdvanceNflPlayoffWeek(results.games)) {
        const nextWeekRange = this._getNflWeekDateRange(1);
        results = await this._fetchNflWeekGames(nextWeekRange.dateIsos);
        if (results.failedRequests > 0) {
          throw new Error("NFL next-week scoreboard date fetch was incomplete");
        }
        results.range = nextWeekRange;
      }

      const games = results.games;
      games.sort((a, b) => {
        const dateA = this._firstDate(
          a && a.date,
          a && a.startDate,
          a && a.startTimeUTC,
          a && a.competitions && a.competitions[0] && (a.competitions[0].date || a.competitions[0].startDate || a.competitions[0].startTimeUTC)
        );
        const dateB = this._firstDate(
          b && b.date,
          b && b.startDate,
          b && b.startTimeUTC,
          b && b.competitions && b.competitions[0] && (b.competitions[0].date || b.competitions[0].startDate || b.competitions[0].startTimeUTC)
        );

        if (dateA && dateB) return dateA - dateB;
        if (dateA) return -1;
        if (dateB) return 1;
        return 0;
      });

      const byeList = this._computeNflByeTeams(games);
      const range = results.range || weekRange;

      const extras = { teamsOnBye: byeList };

      console.log(`🏈 Sending ${games.length} NFL games (${range.startIso} → ${range.endIso}) to front-end.${byeList.length ? ` ${byeList.length} teams on bye.` : ""}`);
      this._notifyGames("nfl", games, extras);
    } catch (e) {
      console.error("🚨 NFL fetchGames failed:", e);
      this._notifyGamesWithFallback("nfl", [], { errorMessage: e.message });
    }
  },

  async _fetchNflWeekGames(dateIsos) {
    const aggregated = new Map();
    const byeTeams = new Map();

    const results = await Promise.allSettled(dateIsos.map(async (dateIso) => {
      const dateCompact = dateIso.replace(/-/g, "");
      const url = `https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=${dateCompact}`;
      return { dateIso, json: await this._fetchJson(url, {}, `NFL scoreboard ${dateIso}`) };
    }));

    let successfulRequests = 0;
    let failedRequests = 0;
    results.forEach((result) => {
      if (result.status === "fulfilled") {
        successfulRequests += 1;
        this._mergeNflScoreboardResponse(result.value.json, aggregated, byeTeams, result.value.dateIso);
      } else {
        failedRequests += 1;
        console.error("🚨 NFL fetchGames failed for one date:", result.reason);
      }
    });

    return Object.assign(this._finalizeNflWeekResults(aggregated, byeTeams), {
      successfulRequests,
      failedRequests
    });
  },

  async _fetchNflDefaultWeekGames() {
    const aggregated = new Map();
    const byeTeams = new Map();
    const url = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard";

    const json = await this._fetchJson(url, {}, "NFL default scoreboard");
    this._mergeNflScoreboardResponse(json, aggregated, byeTeams, "current");

    return this._finalizeNflWeekResults(aggregated, byeTeams);
  },

  _mergeNflScoreboardResponse(json, aggregated, byeTeams, keyPrefix) {
    if (!json || typeof json !== "object") return;
    const events = this._collectNflScoreboardEvents(json);
    const teamsOnBye = this._collectNflScoreboardByes(json);

    for (let j = 0; j < events.length; j += 1) {
      const event = events[j];
      if (!event) continue;
      const key = event.id || event.uid || `${keyPrefix || "event"}-${j}`;
      if (!aggregated.has(key)) aggregated.set(key, event);
    }

    for (let b = 0; b < teamsOnBye.length; b += 1) {
      const bye = this._normalizeNflByeTeam(teamsOnBye[b]);
      if (bye) byeTeams.set(bye.abbreviation, bye);
    }
  },

  _finalizeNflWeekResults(aggregated, byeTeams) {
    const games = Array.from(aggregated.values()).filter((game) => !this._isNflProBowl(game));
    const byeList = Array.from(byeTeams.values());
    byeList.sort((a, b) => a.abbreviation.localeCompare(b.abbreviation));

    return {
      games,
      byes: byeList
    };
  },

  // ESPN does not publish which teams are on bye, so derive it from the week's
  // schedule: every team that has no game. Empty outside the regular season
  // (preseason, playoffs) and when the games look like a partial week.
  _computeNflByeTeams(games) {
    const aliases = { WAS: "WSH", LA: "LAR", JAC: "JAX", OAK: "LV", SD: "LAC", STL: "LAR" };
    const playing = new Set();
    let count = 0;

    for (const game of Array.isArray(games) ? games : []) {
      if (!game || typeof game !== "object") continue;
      // ESPN season types: 1 preseason, 2 regular season, 3 postseason.
      const seasonType = Number(game.season && game.season.type);
      if (seasonType === 1 || seasonType === 3) return [];
      count += 1;
      const competition = game.competitions && game.competitions[0];
      const competitors = (competition && competition.competitors) || [];
      for (const competitor of competitors) {
        const team = (competitor && competitor.team) || {};
        const raw = String(team.abbreviation || "").trim().toUpperCase();
        if (raw) playing.add(aliases[raw] || raw);
      }
    }

    if (count === 0) return [];
    for (const abbr of playing) {
      if (!NFL_TEAM_ABBREVIATIONS.includes(abbr)) return [];
    }

    const byes = NFL_TEAM_ABBREVIATIONS.filter((abbr) => !playing.has(abbr));
    // A regular-season week never idles more than a handful of teams; more
    // means a partial schedule or the playoffs.
    if (byes.length > NFL_MAX_BYE_TEAMS) return [];
    return byes.map((abbr) => ({ id: abbr, abbreviation: abbr, displayName: abbr, shortDisplayName: null }));
  },

  _isNflProBowl(game) {
    if (!game || typeof game !== "object") return false;
    const tokens = [];
    const pushToken = (val) => {
      if (val == null) return;
      if (typeof val === "string" || typeof val === "number") {
        const str = String(val).toLowerCase().trim();
        if (str) tokens.push(str);
      }
    };

    pushToken(game.name);
    pushToken(game.shortName);
    pushToken(game.description);
    pushToken(game.headline);

    const competitions = Array.isArray(game.competitions) ? game.competitions : [];
    for (let i = 0; i < competitions.length; i += 1) {
      const comp = competitions[i];
      if (!comp) continue;
      pushToken(comp.name);
      pushToken(comp.shortName);
      pushToken(comp.description);
      pushToken(comp.headline);

      const competitors = Array.isArray(comp.competitors) ? comp.competitors : [];
      for (let j = 0; j < competitors.length; j += 1) {
        const entry = competitors[j] || {};
        const team = entry.team || {};
        pushToken(entry.displayName);
        pushToken(entry.shortDisplayName);
        pushToken(team.displayName);
        pushToken(team.shortDisplayName);
        pushToken(team.name);
        pushToken(team.abbreviation);
      }
    }

    if (tokens.length === 0) return false;
    const combined = tokens.join(" ");
    if (combined.includes("pro bowl")) return true;
    if (combined.includes("pro-bowl")) return true;
    if (combined.includes("nfc vs afc")) return true;
    if (combined.includes("afc vs nfc")) return true;
    return false;
  },

  _shouldAdvanceNflPlayoffWeek(games) {
    if (!Array.isArray(games) || games.length === 0) return false;
    const tz = this.config && this.config.timeZone ? this.config.timeZone : "America/Chicago";
    const { dateIso, dayOfWeek, minutes, now } = this._getLocalDateParts(tz);

    if (!this._nflPlayoffRulesActive(dateIso)) return false;

    const threshold = this._nflWeekCutoffThreshold(games.length);
    if (!threshold) return false;

    const hasUpcomingGame = games.some((game) => {
      const gameDate = this._firstDate(
        game && game.date,
        game && game.startDate,
        game && game.startTimeUTC,
        game && game.competitions && game.competitions[0] && (
          game.competitions[0].date || game.competitions[0].startDate || game.competitions[0].startTimeUTC
        )
      );
      return gameDate && gameDate.getTime() > now.getTime();
    });

    if (hasUpcomingGame) return false;

    if (dayOfWeek > threshold.dayOfWeek) return true;
    return dayOfWeek === threshold.dayOfWeek && minutes >= threshold.minutes;
  },


  _firstDate(...values) {
    for (let i = 0; i < values.length; i += 1) {
      const value = values[i];
      if (!value) continue;
      const dt = new Date(value);
      if (!Number.isNaN(dt.getTime())) return dt;
    }
    return null;
  },

  _firstString(...values) {
    for (let i = 0; i < values.length; i += 1) {
      const value = values[i];
      if (value == null) continue;
      const text = String(value).trim();
      if (text) return text;
    }
    return "";
  },

  _getLeague() {
    if (Array.isArray(this.leagues) && this.leagues.length > 0) {
      return this.leagues[0];
    }
    const cfg = this.config || {};
    const source = (typeof cfg.leagues !== "undefined") ? cfg.leagues : cfg.league;
    const leagues = this._coerceLeagueArray(source);
    if (leagues.length > 0) return leagues[0];
    return "mlb";
  },

  _normalizeNflByeTeam(team) {
    if (!team) return null;

    const abbreviationSource =
      team.abbreviation || team.shortDisplayName || team.name || team.location || "";
    const abbreviation = String(abbreviationSource).trim();
    if (!abbreviation) return null;

    const normalizedAbbr = abbreviation.toUpperCase();
    const nameSource =
      team.displayName || team.name || team.shortDisplayName || team.location || normalizedAbbr;
    const displayName = String(nameSource).trim() || normalizedAbbr;

    return {
      id: team.id || team.uid || normalizedAbbr,
      abbreviation: normalizedAbbr,
      displayName,
      shortDisplayName: team.shortDisplayName || null
    };
  },

  _collectNflScoreboardEvents(json) {
    if (!json || typeof json !== "object") return [];
    const collected = [];

    const pushEvents = (value) => {
      if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i += 1) {
          if (value[i]) collected.push(value[i]);
        }
      }
    };

    pushEvents(json.events);
    pushEvents(json.games);

    if (json.content && typeof json.content === "object") {
      pushEvents(json.content.events);
      if (json.content.schedule && typeof json.content.schedule === "object") {
        pushEvents(json.content.schedule.events);
        pushEvents(json.content.schedule.items);
      }
    }

    if (json.scoreboard && typeof json.scoreboard === "object") {
      pushEvents(json.scoreboard.events);
    }

    return collected;
  },

  _collectNflScoreboardByes(json) {
    if (!json || typeof json !== "object") return [];
    const candidates = [];

    const pushByes = (value) => {
      if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i += 1) {
          if (value[i]) candidates.push(value[i]);
        }
      }
    };

    if (json.week && typeof json.week === "object") {
      pushByes(json.week.teamsOnBye);
    }

    if (json.content && typeof json.content === "object") {
      if (json.content.week && typeof json.content.week === "object") {
        pushByes(json.content.week.teamsOnBye);
      }
      if (json.content.schedule && typeof json.content.schedule === "object") {
        if (json.content.schedule.week && typeof json.content.schedule.week === "object") {
          pushByes(json.content.schedule.week.teamsOnBye);
        }
      }
    }

    return candidates;
  },

  _notifyGames(league, games, extras = null) {
    const normalizedLeague = this._normalizeLeagueKey(league) || this._getLeague();
    let normalizedGames;
    if (Array.isArray(games)) normalizedGames = games;
    else if (games && typeof games === "object" && Array.isArray(games.games)) {
      normalizedGames = games.games;
    } else {
      normalizedGames = [];
    }

    const payload = {
      league: normalizedLeague,
      games: normalizedGames,
      fetchedAt: new Date().toISOString()
    };

    if (extras && typeof extras === "object") {
      Object.keys(extras).forEach((key) => {
        payload[key] = extras[key];
      });
    }

    if (!payload.isStale && !payload.errorMessage) {
      if (!this._lastGoodByLeague) this._lastGoodByLeague = {};
      this._lastGoodByLeague[normalizedLeague] = Object.assign({}, payload, {
        games: normalizedGames.slice(),
        scheduleGames: Array.isArray(payload.scheduleGames) ? payload.scheduleGames.slice() : payload.scheduleGames,
        lastUpdatedAt: payload.fetchedAt
      });
    }

    this.sendSocketNotification("GAMES", payload);
  },

  _notifyGamesWithFallback(league, games = [], extras = null) {
    const normalizedLeague = this._normalizeLeagueKey(league) || this._getLeague();
    const cache = this._lastGoodByLeague && this._lastGoodByLeague[normalizedLeague];
    const ttlRaw = Number(this.config && this.config.lastGoodCacheMs);
    const ttlMs = Number.isFinite(ttlRaw) && ttlRaw > 0 ? ttlRaw : 6 * 60 * 60 * 1000;
    if (cache && cache.lastUpdatedAt && (Date.now() - Date.parse(cache.lastUpdatedAt)) <= ttlMs) {
      const payload = Object.assign({}, cache, extras || {}, {
        league: normalizedLeague,
        isStale: true,
        fallbackUsed: true,
        staleReason: extras && extras.errorMessage ? extras.errorMessage : "Using last successful scoreboard response",
        fetchedAt: new Date().toISOString(),
        games: Array.isArray(cache.games) ? cache.games.slice() : []
      });
      this.sendSocketNotification("GAMES", payload);
      return;
    }
    this._notifyGames(normalizedLeague, games, extras);
  },

  _normalizeLeagueKey(value) {
    return LeagueConfig.normalizeLeagueKey(value);
  },

  _coerceLeagueArray(input) {
    return LeagueConfig.coerceLeagueArray(input);
  },

  _resolveConfiguredLeagues() {
    return LeagueConfig.resolveConfiguredLeagues(this.config || {}, this._todayIsoInTimeZone());
  },

  _expandMlbLeagueFamily(leagues) {
    return LeagueConfig.expandMlbLeagueFamily(leagues);
  },

  _todayIsoInTimeZone() {
    const tz = this.config && this.config.timeZone ? this.config.timeZone : "America/Chicago";
    return new Date().toLocaleDateString("en-CA", { timeZone: tz });
  },

  _isNhlBreakWindow(dateIso) {
    return LeagueConfig.isNhlBreakWindow(dateIso, this.config || {});
  },

  _hideOlympicScoreboards(dateIso) {
    return LeagueConfig.hideOlympicScoreboards(dateIso, this.config || {});
  },

  _filterSeasonalLeagues(leagues) {
    return LeagueConfig.filterSeasonalLeagues(leagues, this.config || {}, this._todayIsoInTimeZone());
  },

  _getTargetDate(options) {
    const context = this._getScoreboardDateContext(options);
    return {
      dateIso: context.scoreboardDateIso,
      dateCompact: context.scoreboardDateIso.replace(/-/g, "")
    };
  },

  _getScoreboardDateContext(options) {
    const opts = options && typeof options === "object" ? options : {};
    const usePreviousDayEarly = opts.usePreviousDayEarly !== false;
    const cutoffMinutes = Number.isFinite(opts.previousDayCutoffMinutes)
      ? opts.previousDayCutoffMinutes
      : ((Number.isFinite(opts.previousDayCutoffHour) ? opts.previousDayCutoffHour * 60 : 9 * 60 + 30));
    const tz = this.config && this.config.timeZone ? this.config.timeZone : "America/Chicago";
    const now = new Date();
    const todayIso = now.toLocaleDateString("en-CA", { timeZone: tz });
    const timeStr = now.toLocaleTimeString("en-GB", {
      timeZone: tz,
      hour12: false,
      hour: "2-digit",
      minute: "2-digit"
    });
    const [hStr, mStr] = timeStr.split(":");
    const h = parseInt(hStr, 10);
    const m = parseInt(mStr, 10);
    const currentMinutes = (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
    const beforeUpdateCutoff = usePreviousDayEarly && currentMinutes < cutoffMinutes;
    const previousDateIso = this._addDaysIso(todayIso, -1);
    const scoreboardDateIso = beforeUpdateCutoff ? previousDateIso : todayIso;

    return {
      todayIso,
      previousDateIso,
      scoreboardDateIso,
      beforeUpdateCutoff,
      cutoffMinutes,
      dateIso: scoreboardDateIso,
      dateCompact: scoreboardDateIso.replace(/-/g, ""),
      todayCompact: todayIso.replace(/-/g, "")
    };
  },

  _addDaysIso(dateIso, days) {
    const dt = new Date(`${dateIso}T00:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() + days);
    return dt.toISOString().slice(0, 10);
  },

  _isFinalGame(game) {
    if (!game || typeof game !== "object") return false;
    const status = game.status || {};
    const statusType = status.type || {};
    const abstractState = String(status.abstractGameState || "").toLowerCase();
    const detailedState = String(status.detailedState || "").toLowerCase();
    const codedState = String(status.codedGameState || status.statusCode || "").toLowerCase();
    if (abstractState === "final" || detailedState.indexOf("final") !== -1 || codedState === "f") return true;
    if (statusType.completed === true || status.completed === true) return true;
    const typeName = String(statusType.name || statusType.state || statusType.type || "").toLowerCase();
    const description = String(statusType.description || statusType.detail || statusType.shortDetail || "").toLowerCase();
    return typeName === "post" || typeName === "final" || description.indexOf("final") !== -1;
  },

  _finalGamesOnly(games) {
    if (!Array.isArray(games)) return [];
    return games.filter((game) => this._isFinalGame(game));
  },

  _getNhlScoreboardDate() {
    const tz = this.config && this.config.timeZone ? this.config.timeZone : "America/Chicago";
    const now = new Date();
    let dateIso = now.toLocaleDateString("en-CA", { timeZone: tz });
    const timeStr = now.toLocaleTimeString("en-GB", {
      timeZone: tz,
      hour12: false,
      hour: "2-digit",
      minute: "2-digit"
    });
    const [hStr, mStr] = timeStr.split(":");
    const hour = parseInt(hStr, 10);
    const minute = parseInt(mStr, 10);

    if (hour < 9 || (hour === 9 && minute < 30)) {
      const dt = new Date(dateIso);
      dt.setDate(dt.getDate() - 1);
      dateIso = dt.toISOString().slice(0, 10);
    }

    return dateIso;
  },

  _getLocalDateParts(tz) {
    const now = new Date();
    const dateIso = now.toLocaleDateString("en-CA", { timeZone: tz });
    const timeStr = now.toLocaleTimeString("en-GB", {
      timeZone: tz,
      hour12: false,
      hour: "2-digit",
      minute: "2-digit"
    });
    const [hStr, mStr] = timeStr.split(":");
    const hour = parseInt(hStr, 10);
    const minute = parseInt(mStr, 10);
    const minutes = (Number.isFinite(hour) ? hour : 0) * 60 + (Number.isFinite(minute) ? minute : 0);
    const localMidnight = new Date(`${dateIso}T00:00:00Z`);
    const dayOfWeek = localMidnight.getUTCDay();

    return {
      now,
      dateIso,
      dayOfWeek,
      minutes
    };
  },

  _nflWeekStartForDate(dateIso) {
    const localMidnight = new Date(`${dateIso}T00:00:00Z`);
    const dayOfWeek = localMidnight.getUTCDay();
    const offset = (dayOfWeek - 3 + 7) % 7; // 3 === Wednesday
    const weekStart = new Date(localMidnight);
    weekStart.setUTCDate(weekStart.getUTCDate() - offset);
    return weekStart;
  },

  _nflWeekDatesFromStart(weekStart) {
    const dateIsos = [];
    const cursor = new Date(weekStart);
    // ESPN occasionally assigns an early international or special-event game
    // to Wednesday. Fetch the entire NFL scoreboard window through Monday so
    // those games cannot fall just outside the weekly aggregate.
    for (let i = 0; i < 6; i += 1) {
      dateIsos.push(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    return dateIsos;
  },

  _nflRegularWeekStart(dateIso, dayOfWeek, minutes) {
    const weekStart = this._nflWeekStartForDate(dateIso);
    // Keep the completed week visible through Wednesday morning, then roll to
    // the window beginning that Wednesday. This preserves the existing 09:00
    // weekly rollover while expanding the fetched range by one day.
    if (dayOfWeek === 3 && minutes < (9 * 60)) {
      weekStart.setUTCDate(weekStart.getUTCDate() - 7);
    }
    return weekStart;
  },

  _nflPlayoffRulesActive(dateIso) {
    const [, monthStr] = String(dateIso || "").split("-");
    const month = parseInt(monthStr, 10);
    return month === 1 || month === 2;
  },

  _nflWeekCutoffThreshold(gameCount) {
    if (gameCount === 6) {
      return { dayOfWeek: 2, minutes: 15 * 60 }; // Tuesday 3:00 PM
    }
    if (gameCount === 4 || gameCount === 2) {
      return { dayOfWeek: 1, minutes: (15 * 60) + 15 }; // Monday 3:15 PM
    }
    return null;
  },

  _getNflWeekDateRange(weekOffset = 0) {
    const tz = this.config && this.config.timeZone ? this.config.timeZone : "America/Chicago";
    const { dateIso, dayOfWeek, minutes } = this._getLocalDateParts(tz);
    let weekStart = this._nflRegularWeekStart(dateIso, dayOfWeek, minutes);

    if (Number.isFinite(weekOffset) && weekOffset !== 0) {
      weekStart.setUTCDate(weekStart.getUTCDate() + (weekOffset * 7));
    }

    const dateIsos = this._nflWeekDatesFromStart(weekStart);

    return {
      startIso: weekStart.toISOString().slice(0, 10),
      endIso: dateIsos[dateIsos.length - 1],
      dateIsos
    };
  }
});
