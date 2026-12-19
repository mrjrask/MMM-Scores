/* MMM-Scores.js */
/* global Module */

(function () {
  "use strict";

  var MLB_ABBREVIATIONS = {
    "Chicago Cubs": "CUBS","Atlanta Braves": "ATL","Miami Marlins": "MIA",
    "New York Mets": "NYM","Philadelphia Phillies": "PHI","Washington Nationals": "WAS",
    "Cincinnati Reds": "CIN","Milwaukee Brewers": "MIL","Pittsburgh Pirates": "PIT",
    "St. Louis Cardinals": "STL","Arizona Diamondbacks": "ARI","Colorado Rockies": "COL",
    "Los Angeles Dodgers": "LAD","San Diego Padres": "SD","San Francisco Giants": "SF",
    "Baltimore Orioles": "BAL","Boston Red Sox": "BOS","New York Yankees": "NYY",
    "Tampa Bay Rays": "TB","Toronto Blue Jays": "TOR","Chicago White Sox": "SOX",
    "Cleveland Guardians": "CLE","Detroit Tigers": "DET","Kansas City Royals": "KC",
    "Minnesota Twins": "MIN","Houston Astros": "HOU","Los Angeles Angels": "LAA",
    "Athletics": "ATH","Seattle Mariners": "SEA","Texas Rangers": "TEX"
  };

  var MLB_ABBREVIATION_STOP_WORDS = {
    "and": true,
    "at": true,
    "college": true,
    "of": true,
    "the": true,
    "university": true,
    "vs": true
  };

  var MLB_ALL_STAR_ABBREVIATIONS_BY_NAME = {
    "al": "AL",
    "al all-stars": "AL",
    "al all stars": "AL",
    "american league": "AL",
    "american league all-stars": "AL",
    "american league all stars": "AL",
    "nl": "NL",
    "nl all-stars": "NL",
    "nl all stars": "NL",
    "national league": "NL",
    "national league all-stars": "NL",
    "national league all stars": "NL"
  };

  var MLB_INTERNATIONAL_ABBREVIATIONS_BY_TEAM_ID = {
    784: "CAN",
    792: "COL",
    878: "NED",
    881: "NCA",
    890: "PAN",
    897: "PUR",
    840: "ISR",
    805: "DOM",
    776: "BRA",
    798: "CUB",
    867: "MEX",
    821: "GBR",
    841: "ITA",
    940: "USA",
    944: "VEN"
  };

  var MLB_INTERNATIONAL_LOGO_FILES_BY_TEAM_ID = {
    784: "Canada",
    792: "Colombia",
    878: "Kingdom of the Netherlands",
    881: "Nicaragua",
    890: "Panama",
    897: "Puerto Rico",
    840: "Israel",
    805: "Dominican Republic",
    776: "Brazil",
    798: "Cuba",
    867: "Mexico",
    821: "Great Britain",
    841: "Italy",
    940: "United States",
    944: "Venezuela"
  };

  var MLB_INTERNATIONAL_ABBREVIATIONS_BY_COUNTRY_NAME = {
    "australia": "AUS",
    "brazil": "BRA",
    "canada": "CAN",
    "chinese taipei": "TPE",
    "colombia": "COL",
    "cuba": "CUB",
    "czech republic": "CZE",
    "czechia": "CZE",
    "dominican republic": "DOM",
    "great britain": "GBR",
    "israel": "ISR",
    "italy": "ITA",
    "japan": "JPN",
    "kingdom of the netherlands": "NED",
    "korea": "KOR",
    "mexico": "MEX",
    "netherlands": "NED",
    "nicaragua": "NCA",
    "panama": "PAN",
    "puerto rico": "PUR",
    "south korea": "KOR",
    "taiwan": "TPE",
    "united states": "USA",
    "united states of america": "USA",
    "venezuela": "VEN"
  };

  // Maps ESPN (and other common) MLS abbreviations to the file names in the "mls" logo folder.
  var MLS_LOGO_FILE_ALIASES = {
    NY: "RBNY", NYRB: "RBNY", RBNY: "RBNY",
    AUS: "ATX", LAG: "LA", NER: "NE", MON: "MTL", CFM: "MTL",
    SDFC: "SD", NSC: "NSH", KC: "SKC", SLC: "RSL", MNUFC: "MIN",
    CHA: "CLT", CLB: "CLB", CMB: "CLB", DCU: "DC", SJE: "SJ",
    SEA: "SEA", STL: "STL", VAN: "VAN", TOR: "TOR"
  };

  // Bump to make every browser fetch logos afresh (see _logoUrl).
  var LOGO_URL_VERSION = "2";

  // Abbreviations whose file in the shared logo repository has a different name.
  var LOGO_FILE_ALIASES = {
    mlb: { WAS: "WSH" },
    ncaa: { IND: "IU", BAMA: "ALA", TAMU: "TA&M", OLE: "MISS", BOISE: "BOIS" },
    nba: { BKN: "BRK", WAS: "WSH" },
    oly: { ALG: "DZA", HAI: "HTI" }
  };

  // WBC teams use IOC country codes, the same names the shared logo repository's
  // "oly" flag folder uses, so they show that folder's flags. Keyed by every code
  // the feeds use for a country; the value is the "oly" file name.
  var WBC_FLAG_CODES = {
    AUS: "AUS", BRA: "BRA", CAN: "CAN", COL: "COL", CUB: "CUB", CZE: "CZE",
    DOM: "DOM", GBR: "GBR", ISR: "ISR", ITA: "ITA", JPN: "JPN", KOR: "KOR",
    MEX: "MEX", NCA: "NCA", NED: "NED", PAN: "PAN", PUR: "PUR", TPE: "TPE",
    TWN: "TPE", USA: "USA", VEN: "VEN"
  };



  var OLYMPIC_COUNTRY_ABBREVIATIONS = {
    "canada": "CAN",
    "united states": "USA",
    "united states of america": "USA",
    "finland": "FIN",
    "sweden": "SWE",
    "germany": "GER",
    "switzerland": "SUI",
    "czechia": "CZE",
    "czech republic": "CZE",
    "slovakia": "SVK",
    "latvia": "LAT",
    "denmark": "DEN",
    "france": "FRA",
    "italy": "ITA",
    "japan": "JPN"
  };

  var NBA_ABBREVIATION_OVERRIDES = {
    // Atlanta Hawks
    "Atlanta Hawks": "ATL",
    "Hawks": "ATL",
    // Brooklyn Nets
    "Brooklyn Nets": "BKN",
    "Nets": "BKN",
    // Boston Celtics
    "Boston Celtics": "BOS",
    "Celtics": "BOS",
    // Charlotte Hornets
    "Charlotte Hornets": "CHA",
    "Hornets": "CHA",
    // Chicago Bulls
    "Chicago Bulls": "CHI",
    "Bulls": "CHI",
    // Cleveland Cavaliers
    "Cleveland Cavaliers": "CLE",
    "Cavaliers": "CLE",
    "Cavs": "CLE",
    // Dallas Mavericks
    "Dallas Mavericks": "DAL",
    "Mavericks": "DAL",
    "Mavs": "DAL",
    // Denver Nuggets
    "Denver Nuggets": "DEN",
    "Nuggets": "DEN",
    "DEM": "DEN",
    // Detroit Pistons
    "Detroit Pistons": "DET",
    "Pistons": "DET",
    // Golden State Warriors
    "Golden State Warriors": "GS",
    "Warriors": "GS",
    "GSW": "GS",
    // Houston Rockets
    "Houston Rockets": "HOU",
    "Rockets": "HOU",
    // Indiana Pacers
    "Indiana Pacers": "IND",
    "Pacers": "IND",
    // LA Clippers
    "LA Clippers": "LAC",
    "Los Angeles Clippers": "LAC",
    "Clippers": "LAC",
    // LA Lakers
    "LA Lakers": "LAL",
    "Los Angeles Lakers": "LAL",
    "Lakers": "LAL",
    // Memphis Grizzlies
    "Memphis Grizzlies": "MEM",
    "Grizzlies": "MEM",
    // Miami Heat
    "Miami Heat": "MIA",
    "Heat": "MIA",
    // Milwaukee Bucks
    "Milwaukee Bucks": "MIL",
    "Bucks": "MIL",
    // Minnesota Timberwolves
    "Minnesota Timberwolves": "MIN",
    "Timberwolves": "MIN",
    "T-Wolves": "MIN",
    // New Orleans Pelicans
    "New Orleans Pelicans": "NO",
    "Pelicans": "NO",
    "NOP": "NO",
    // New York Knicks
    "New York Knicks": "NY",
    "Knicks": "NY",
    "NYK": "NY",
    // Oklahoma City Thunder
    "Oklahoma City Thunder": "OKC",
    "Thunder": "OKC",
    // Orlando Magic
    "Orlando Magic": "ORL",
    "Magic": "ORL",
    // Philadelphia 76ers
    "Philadelphia 76ers": "PHI",
    "76ers": "PHI",
    "Sixers": "PHI",
    // Phoenix Suns
    "Phoenix Suns": "PHX",
    "Suns": "PHX",
    // Portland Trail Blazers
    "Portland Trail Blazers": "POR",
    "Trail Blazers": "POR",
    "Blazers": "POR",
    // Sacramento Kings
    "Sacramento Kings": "SAC",
    "Kings": "SAC",
    // San Antonio Spurs
    "San Antonio Spurs": "SA",
    "Spurs": "SA",
    "SAS": "SA",
    // Toronto Raptors
    "Toronto Raptors": "TOR",
    "Raptors": "TOR",
    // Utah Jazz
    "Utah Jazz": "UTA",
    "Jazz": "UTA",
    "UTAH": "UTA",
    // Washington Wizards
    "Washington Wizards": "WAS",
    "Wizards": "WAS"
  };

  // Scoreboard layout defaults (can be overridden via config)
  var DEFAULT_SCOREBOARD_COLUMNS        = 2;
  var DEFAULT_SCOREBOARD_COLUMNS_PRO    = 4;
  var DEFAULT_GAMES_PER_COLUMN          = 4;
  var DEFAULT_GAMES_PER_COLUMN_PRO      = 4;

  var SCOREBOARD_CARD_WIDTH_BASE        = 320;
  var SCOREBOARD_CARD_WIDTH_BASE_COMPACT = 170;
  var MATRIX_GAP_BASE                   = 12;
  var PLAYOFF_WIDTH_IN_NFL_CELLS        = 3;

  var CONFIG_KEY_ALIASES = {
    gamesPerColumn: ["scoreboardRows", "rowsPerColumn"]
  };

  var EXTENDED_LAYOUT_LEAGUES = { nfl: true, nhl: true, nba: true, worldcup: true, mls: true, ncaafbs: true, ncaafbs_bowls: true, olympic_mhockey: true, olympic_whockey: true };

  var SUPPORTED_LEAGUES = ["mlb", "wbc", "nhl", "nfl", "nba", "worldcup", "mls", "ncaafbs", "olympic_mhockey", "olympic_whockey"];
  // Valid league tokens that "all" does not expand to (see shared-league-config.js).
  var OPT_IN_LEAGUES = ["ncaafbs_bowls"];
  var PLAYOFF_LEAGUES = ["mlb_playoffs", "nhl_playoffs", "nba_playoffs", "mls_playoffs", "ncaafbs_playoffs"];
  var ALL_LEAGUE_TOKENS = SUPPORTED_LEAGUES.concat(OPT_IN_LEAGUES, PLAYOFF_LEAGUES);
  // Rotation entries dropped once their (loaded) feed has nothing to show, so an
  // off-season college board doesn't take a "No games" slot in the "all" rotation.
  var SKIP_WHEN_EMPTY_LEAGUES = { ncaafbs: true, ncaafbs_bowls: true };
  var SCHEDULE_HEADER_NAMES = {
    mlb: "MLB", wbc: "WBC", nhl: "NHL", nfl: "NFL", nba: "NBA", worldcup: "World Cup", mls: "MLS",
    ncaafbs: "NCAA FBS", ncaafbs_bowls: "NCAA FBS Bowl",
    olympic_mhockey: "Men's Olympic Hockey", olympic_whockey: "Women's Olympic Hockey"
  };
  var MLB_MAX_GAMES_PER_PAGE = 8;
  var MLB_MAX_COLUMNS        = 2;

  Module.register("MMM-Scores", {
    defaults: {
      updateIntervalScores:            60 * 1000,
      scoreboardColumns:               null,
      gamesPerColumn:                  null,
      gamesPerPage:                      null,
      league:                        "mlb",
      layoutScale:                     1.0,
      rotateIntervalScores:           15 * 1000,
      timeZone:               "America/Chicago",
      highlightedTeams_mlb:             [],
      highlightedTeams_nhl:             [],
      highlightedTeams_nfl:             [],
      highlightedTeams_nba:             [],
      highlightedTeams_worldcup:        [],
      highlightedTeams_mls:             [],
      highlightedTeams_ncaafbs:         [],
      highlightedTeams_ncaafbs_bowls:   [],
      highlightedTeams_olympic_mhockey: [],
      highlightedTeams_olympic_whockey: [],
      highlightedTeams_oly_mhockey:     [],
      highlightedTeams_oly_whockey:     [],
      showTitle:                        true,
      useTimesSquareFont:               true,
      requestTimeoutMs:              15000,
      lastGoodCacheMs:         6 * 60 * 60 * 1000,
      seasonalFiltering:                true,
      hideNhlDuringOlympics:            true,
      hideNhlFrom:              "2026-02-06",
      hideNhlUntil:             "2026-02-24",
      hideOlympicsAfterEnd:             true,
      hideOlympicsFrom:         "2026-02-24",
      showProviderStatus:              false,

      // Width cap so it behaves in middle_center
      maxWidth:                      "800px"
    },

    getHeader: function () {
      if (!this.config.showTitle) return null;
      var league = this._getLeague();
      // Schedule pages carry their label in the header instead of an extra body
      // line, so they stay the same height as the scoreboard pages.
      if (this._isSchedulePage()) {
        var scheduleName = SCHEDULE_HEADER_NAMES[league];
        if (scheduleName) return "Today's " + scheduleName + " Schedule";
      }
      if (league === "mlb") return "MLB Scoreboard";
      if (league === "wbc") return "WBC Scoreboard";
      if (league === "nhl") return "NHL Scoreboard";
      if (league === "nfl") return "NFL Scoreboard";
      if (league === "nba") return "NBA Scoreboard";
      if (league === "worldcup") return "World Cup Scoreboard";
      if (league === "mls") return "MLS Scoreboard";
      if (league === "ncaafbs") return "NCAA FBS Scoreboard";
      if (league === "ncaafbs_bowls") return "NCAA FBS Bowl Scoreboard";
      if (league === "olympic_mhockey") return "Men's Olympic Hockey Scoreboard";
      if (league === "olympic_whockey") return "Women's Olympic Hockey Scoreboard";
      if (league === "mlb_playoffs") return "MLB Playoffs";
      if (league === "nhl_playoffs") return "NHL Playoffs";
      if (league === "nba_playoffs") return "NBA Playoffs";
      if (league === "mls_playoffs") return "MLS Cup Playoffs";
      if (league === "ncaafbs_playoffs") return "College Football Playoff";
      return "Scoreboard";
    },

    _isSchedulePage: function () {
      var league = this._getLeague();
      var scheduleGames = (this.scheduleGamesByLeague && Array.isArray(this.scheduleGamesByLeague[league]))
        ? this.scheduleGamesByLeague[league]
        : [];
      if (scheduleGames.length === 0) return false;
      var scoreboardPages = this._scoreboardPageCount || 0;
      var screen = this.currentScreen || 0;
      if (screen < scoreboardPages) return false;
      var perPage = this._gamesPerPage || 0;
      if (perPage <= 0) return false;
      return (screen - scoreboardPages) * perPage < scheduleGames.length;
    },

    getScripts: function () {
      // MagicMirror already provides moment-timezone globally; avoid loading our own copy to
      // prevent clobbering other modules (e.g., the Calendar module relies on moment.tz).
      return ["shared-league-config.js", "playoff-bracket-shared.js"];
    },

    getStyles: function () {
      return ["MMM-Scores.css", "playoff-bracket.css"];
    },

    start: function () {
      this.games       = [];
      this.loadedGames = false;
      this.gamesByLeague   = {};
      this.loadedLeagues   = {};
      this.extrasByLeague  = {};
      this.currentExtras   = null;
      this.scheduleGamesByLeague = {};

      this._leagueRotation    = this._resolveConfiguredLeagues();
      if (!Array.isArray(this._leagueRotation) || this._leagueRotation.length === 0) {
        this._leagueRotation = ["mlb"];
      }
      this._activeLeagueIndex = 0;

      this._scoreboardColumns = this._defaultColumnsForLeague();
      this._scoreboardRows    = this._defaultRowsForLeague();
      this._gamesPerPage      = this._scoreboardColumns * this._scoreboardRows;
      this._layoutScale       = 1;

      this.totalGamePages = 1;
      this.currentScreen  = 0;
      this._scoreboardPageCount = 0;
      this.rotateTimer    = null;
      this._headerStyleInjectedFor = null;
      this._rightPlacement = this._detectRightPlacement(false);
      this._placementAlignment = this._detectPlacementAlignment(false);
      this._placementCheckTimer = null;
      this._lastRenderedDom = null;
      this._activeWidthSyncTimer = null;
      this._activeWidthSyncAttempts = 0;

      this._applyActiveLeagueState();

      var self = this;
      var sendInit = function () { self.sendSocketNotification("INIT", self._buildHelperConfig()); };
      sendInit();

      this._scheduleRotate();
    },

    notificationReceived: function (notification) {
      if (notification === "MODULE_DOM_CREATED" || notification === "DOM_OBJECTS_CREATED") {
        this._schedulePlacementCheck(100);
      }
    },

    // ---------- helpers ----------
    _toCssSize: function (v, fallback) {
      if (fallback == null) fallback = "800px";
      if (v == null) return fallback;
      if (typeof v === "number") return v + "px";
      var s = String(v).trim();
      if (/^\d+$/.test(s)) return s + "px";
      return s;
    },

    _formatPixelValue: function (value) {
      if (typeof value !== "number" || !isFinite(value) || value <= 0) return null;
      var str = value.toFixed(2);
      if (str.indexOf(".") !== -1) {
        str = str.replace(/\.00$/, "").replace(/(\.[0-9])0$/, "$1");
      }
      return str + "px";
    },

    _getLeague: function () {
      if (Array.isArray(this._leagueRotation) && this._leagueRotation.length > 0) {
        var idx = (typeof this._activeLeagueIndex === "number") ? this._activeLeagueIndex : 0;
        if (idx < 0 || idx >= this._leagueRotation.length) idx = 0;
        return this._leagueRotation[idx];
      }
      var leagues = this._resolveConfiguredLeagues();
      if (leagues.length > 0) return leagues[0];
      return "mlb";
    },

    _leagueConfig: function () {
      return (typeof window !== "undefined" && window.MmmScoresLeagueConfig) ? window.MmmScoresLeagueConfig : null;
    },

    _normalizeLeagueKey: function (value) {
      var shared = this._leagueConfig();
      if (shared) return shared.normalizeLeagueKey(value);
      if (value == null) return null;
      var str = String(value).trim().toLowerCase();
      return ALL_LEAGUE_TOKENS.indexOf(str) !== -1 ? str : null;
    },

    _isPlayoffLeague: function (league) {
      return PLAYOFF_LEAGUES.indexOf(league) !== -1;
    },

    _coerceLeagueArray: function (input) {
      var shared = this._leagueConfig();
      if (shared) return shared.coerceLeagueArray(input);
      var tokens = [];
      var collect = function (entry) {
        if (entry == null) return;
        if (Array.isArray(entry)) { for (var i = 0; i < entry.length; i++) collect(entry[i]); return; }
        String(entry).trim().split(/[\s,]+/).forEach(function (part) { if (part) tokens.push(part); });
      };
      collect(input);
      var out = [], seen = {};
      for (var k = 0; k < tokens.length; k++) {
        var lower = String(tokens[k]).toLowerCase();
        var matches = lower === "all" ? SUPPORTED_LEAGUES : (ALL_LEAGUE_TOKENS.indexOf(lower) !== -1 ? [lower] : []);
        for (var m = 0; m < matches.length; m++) {
          if (!seen[matches[m]]) { out.push(matches[m]); seen[matches[m]] = true; }
        }
      }
      return out;
    },

    _extractModulePosition: function () {
      if (this.data && typeof this.data.position === "string") {
        var pos = this.data.position.trim();
        if (pos) return pos;
      }
      if (this.config && typeof this.config.position === "string") {
        var cfgPos = this.config.position.trim();
        if (cfgPos) return cfgPos;
      }
      if (this.data && this.data.config && typeof this.data.config.position === "string") {
        var dataPos = this.data.config.position.trim();
        if (dataPos) return dataPos;
      }
      return null;
    },

    _detectRightPlacement: function (allowDom) {
      var alignment = this._detectPlacementAlignment(allowDom);
      if (alignment === "right") return true;
      if (alignment === "left" || alignment === "center") return false;
      return null;
    },

    _detectPlacementAlignment: function (allowDom) {
      var pos = this._extractModulePosition();
      if (pos) {
        if (pos.indexOf("_right") !== -1 || /(^|_|-)right$/i.test(pos)) return "right";
        if (pos.indexOf("_left") !== -1 || /(^|_|-)left$/i.test(pos)) return "left";
        if (pos.indexOf("_center") !== -1 || /(^|_|-)center$/i.test(pos)) return "center";
      }

      if (allowDom !== false && typeof document !== "undefined" && document.getElementById) {
        var dom = document.getElementById(this.identifier);
        if (!dom && this._lastRenderedDom) dom = this._lastRenderedDom;

        var node = dom;
        while (node) {
          if (node.classList && node.classList.contains("region")) {
            if (node.classList.contains("right")) return "right";
            if (node.classList.contains("left")) return "left";
            if (node.classList.contains("center")) return "center";
            return null;
          }
          node = node.parentElement;
        }
      }

      return null;
    },

    _shouldUseRightPlacement: function () {
      if (typeof this._rightPlacement === "boolean") return this._rightPlacement;
      var detected = this._detectRightPlacement(false);
      if (typeof detected === "boolean") {
        this._rightPlacement = detected;
        return detected;
      }
      return false;
    },

    _schedulePlacementCheck: function (delay) {
      if (typeof delay !== "number" || !isFinite(delay) || delay < 0) delay = 200;
      if (this._placementCheckTimer != null) return;

      var self = this;
      this._placementCheckTimer = setTimeout(function () {
        self._placementCheckTimer = null;
        self._verifyPlacementFromDom();
      }, delay);
    },

    _verifyPlacementFromDom: function () {
      var alignment = this._detectPlacementAlignment(true);
      if (alignment) {
        var detected = alignment === "right";
        if (alignment !== this._placementAlignment || detected !== this._rightPlacement) {
          this._placementAlignment = alignment;
          this._rightPlacement = detected;
          this.updateDom();
        }
      } else {
        this._schedulePlacementCheck(500);
      }
    },

    _resolveConfiguredLeagues: function () {
      var shared = this._leagueConfig();
      if (shared) return shared.resolveConfiguredLeagues(this.config || {}, this._todayIsoInTimeZone());
      var cfg = this.config || {};
      var source = (typeof cfg.leagues !== "undefined") ? cfg.leagues : cfg.league;
      return this._filterSeasonalLeagues(this._expandMlbLeagueFamily(this._coerceLeagueArray(source)));
    },

    _expandMlbLeagueFamily: function (leagues) {
      var shared = this._leagueConfig();
      if (shared) return shared.expandMlbLeagueFamily(leagues);
      return Array.isArray(leagues) ? leagues.slice() : [];
    },

    _rebuildLeagueRotation: function (preferredLeague) {
      var configured = this._resolveConfiguredLeagues();
      if (!Array.isArray(configured) || configured.length === 0) configured = ["mlb"];

      var nextRotation = [];
      for (var i = 0; i < configured.length; i++) {
        var league = configured[i];
        if (league === "wbc") {
          var wbcGames = (this.gamesByLeague && Array.isArray(this.gamesByLeague.wbc))
            ? this.gamesByLeague.wbc
            : [];
          if (wbcGames.length === 0) continue;
        }
        if (SKIP_WHEN_EMPTY_LEAGUES[league] && this._isLeagueLoadedAndEmpty(league)) continue;
        nextRotation.push(league);
      }

      if (nextRotation.length === 0) nextRotation = [configured[0]];

      this._leagueRotation = nextRotation;

      var desiredLeague = this._normalizeLeagueKey(preferredLeague) || this._getLeague();
      var nextIndex = this._leagueRotation.indexOf(desiredLeague);
      if (nextIndex === -1) nextIndex = 0;
      this._activeLeagueIndex = nextIndex;
    },

    _isLeagueLoadedAndEmpty: function (league) {
      if (!this.loadedLeagues || !this.loadedLeagues[league]) return false;
      // A failed fetch also marks the league loaded; keep it so its error stays visible.
      var extras = this.extrasByLeague && this.extrasByLeague[league];
      if (extras && (extras.errorMessage || extras.isStale)) return false;
      var games = this.gamesByLeague && this.gamesByLeague[league];
      var schedule = this.scheduleGamesByLeague && this.scheduleGamesByLeague[league];
      return (!Array.isArray(games) || games.length === 0) && (!Array.isArray(schedule) || schedule.length === 0);
    },

    _todayIsoInTimeZone: function () {
      var tz = (this.config && this.config.timeZone) ? this.config.timeZone : "America/Chicago";
      return new Date().toLocaleDateString("en-CA", { timeZone: tz });
    },

    _isNhlBreakWindow: function (dateIso) {
      var shared = this._leagueConfig();
      if (shared) return shared.isNhlBreakWindow(dateIso, this.config || {});
      return dateIso >= (this.config.hideNhlFrom || "2026-02-06") && dateIso <= (this.config.hideNhlUntil || "2026-02-24");
    },

    _hideOlympicScoreboards: function (dateIso) {
      var shared = this._leagueConfig();
      if (shared) return shared.hideOlympicScoreboards(dateIso, this.config || {});
      return dateIso >= (this.config.hideOlympicsFrom || "2026-02-24");
    },

    _filterSeasonalLeagues: function (leagues) {
      var shared = this._leagueConfig();
      if (shared) return shared.filterSeasonalLeagues(leagues, this.config || {}, this._todayIsoInTimeZone());
      var dateIso = this._todayIsoInTimeZone();
      var hideNhl = this.config.seasonalFiltering !== false && this._isNhlBreakWindow(dateIso);
      var hideOlympics = this.config.seasonalFiltering !== false && this._hideOlympicScoreboards(dateIso);

      return leagues.filter(function (league) {
        if (hideNhl && league === "nhl") return false;
        if (hideOlympics && (league === "olympic_mhockey" || league === "olympic_whockey")) return false;
        return true;
      });
    },

    _buildHelperConfig: function () {
      var leagues = this._resolveConfiguredLeagues();
      if (!Array.isArray(leagues) || leagues.length === 0) leagues = ["mlb"];
      var payload = Object.assign({}, this.config);
      payload.leagues = leagues.slice();
      payload.league  = leagues[0];
      payload.activeLeague = this._getLeague();
      return payload;
    },

    _applyActiveLeagueState: function () {
      this._syncScoreboardLayout();
      var league = this._getLeague();
      var byLeague = this.gamesByLeague || {};
      var storedGames = byLeague[league];
      this.games = Array.isArray(storedGames) ? storedGames : [];
      var loaded = this.loadedLeagues || {};
      this.loadedGames = !!loaded[league];
      var extrasStore = this.extrasByLeague || {};
      if (Object.prototype.hasOwnProperty.call(extrasStore, league)) {
        this.currentExtras = extrasStore[league];
      } else {
        this.currentExtras = null;
      }

      var scoreboardPages = (this.games.length > 0)
        ? Math.ceil(this._scoreboardGames().length / this._gamesPerPage)
        : 0;
      this._scoreboardPageCount = scoreboardPages;

      var scheduleGames = (this.scheduleGamesByLeague && Array.isArray(this.scheduleGamesByLeague[league]))
        ? this.scheduleGamesByLeague[league]
        : [];
      var schedulePages = (scheduleGames.length > 0)
        ? Math.ceil(scheduleGames.length / this._gamesPerPage)
        : 0;

      var totalPages = scoreboardPages + schedulePages;
      if (totalPages === 0) totalPages = 1;

      this.totalGamePages = totalPages;
      if (this.currentScreen >= this.totalGamePages) this.currentScreen = 0;
    },

    // Games for the scoreboard pages. In NFL, a final "bye week" cell follows
    // the games when any teams are on bye for the displayed week.
    _scoreboardGames: function () {
      var games = Array.isArray(this.games) ? this.games : [];
      if (games.length === 0 || this._getLeague() !== "nfl") return games;
      var extras = this.currentExtras;
      var byeTeams = extras && Array.isArray(extras.teamsOnBye) ? extras.teamsOnBye : [];
      var abbrs = [];
      for (var i = 0; i < byeTeams.length; i++) {
        var entry = byeTeams[i];
        if (!entry) continue;
        var abbr = entry.abbreviation || entry.abbr || entry.teamAbbr || entry.uid || entry.id;
        if (!abbr) continue;
        abbr = String(abbr).toUpperCase();
        if (abbrs.indexOf(abbr) === -1) abbrs.push(abbr);
      }
      if (abbrs.length === 0) return games;
      abbrs.sort();
      return games.concat([{ nflByeCell: true, teams: abbrs }]);
    },

    _getHighlightedTeamsConfig: function () {
      var league = this._getLeague();
      if (league === "nhl") return this.config.highlightedTeams_nhl;
      if (league === "nfl") return this.config.highlightedTeams_nfl;
      if (league === "nba") return this.config.highlightedTeams_nba;
      if (league === "worldcup") return this.config.highlightedTeams_worldcup;
      if (league === "mls") return this.config.highlightedTeams_mls;
      if (league === "ncaafbs") return this.config.highlightedTeams_ncaafbs;
      if (league === "ncaafbs_bowls") {
        // Bowl games share the regular NCAA FBS favorites unless overridden.
        return this._pickFirstHighlightConfig([
          this.config.highlightedTeams_ncaafbs_bowls,
          this.config.highlightedTeams_ncaafbs
        ]);
      }
      if (league === "olympic_mhockey") {
        return this._pickFirstHighlightConfig([
          this.config.highlightedTeams_olympic_mhockey,
          this.config.highlightedTeams_oly_mhockey
        ]);
      }
      if (league === "olympic_whockey") {
        return this._pickFirstHighlightConfig([
          this.config.highlightedTeams_olympic_whockey,
          this.config.highlightedTeams_oly_whockey
        ]);
      }
      return this.config.highlightedTeams_mlb;
    },

    _pickFirstHighlightConfig: function (values) {
      for (var i = 0; i < values.length; i++) {
        var value = values[i];
        if (Array.isArray(value) && value.length > 0) return value;
        if (typeof value === "string" && value.trim() !== "") return value;
      }
      return values[0];
    },

    _injectHeaderWidthStyle: function () {
      var cap = this._toCssSize(this.config.maxWidth, "800px");
      if (this._headerStyleInjectedFor === cap) return;

      var styleId = this.identifier + "-width-style";
      var el = document.getElementById(styleId);
      var css =
        "#" + this.identifier + " .module-header{" +
        "max-width:var(--scoreboard-content-width," + cap + ");" +
        "width:100%;" +
        "margin:0 auto;" +
        "display:block;" +
        "}";

      if (!el) {
        el = document.createElement("style");
        el.id = styleId;
        el.type = "text/css";
        el.textContent = css;
        document.head.appendChild(el);
      } else {
        el.textContent = css;
      }
      this._headerStyleInjectedFor = cap;
    },

    _asPositiveInt: function (val, fallback) {
      var num = parseInt(val, 10);
      var finite = (typeof Number.isFinite === "function") ? Number.isFinite(num) : isFinite(num);
      return finite && num > 0 ? num : fallback;
    },

    _defaultColumnsForLeague: function () {
      var league = this._getLeague();
      if (EXTENDED_LAYOUT_LEAGUES[league]) return DEFAULT_SCOREBOARD_COLUMNS_PRO;
      return DEFAULT_SCOREBOARD_COLUMNS;
    },

    _defaultRowsForLeague: function () {
      var league = this._getLeague();
      if (EXTENDED_LAYOUT_LEAGUES[league]) return DEFAULT_GAMES_PER_COLUMN_PRO;
      return DEFAULT_GAMES_PER_COLUMN;
    },

    _minimumLayoutForLeague: function (league) {
      if (!league) league = this._getLeague();
      if (EXTENDED_LAYOUT_LEAGUES[league]) {
        return { columns: 1, rows: DEFAULT_GAMES_PER_COLUMN_PRO };
      }
      return { columns: 1, rows: DEFAULT_GAMES_PER_COLUMN };
    },

    _maximumGamesPerPageForLeague: function (league) {
      if (!league) league = this._getLeague();
      if (league === "mlb") return MLB_MAX_GAMES_PER_PAGE;
      if (league === "wbc") return MLB_MAX_GAMES_PER_PAGE;
      return null;
    },

    _maximumColumnsForLeague: function (league) {
      if (!league) league = this._getLeague();
      if (league === "mlb") return MLB_MAX_COLUMNS;
      if (league === "wbc") return MLB_MAX_COLUMNS;
      return null;
    },

    _syncScoreboardLayout: function () {
      var league        = this._getLeague();
      var defaultCols   = this._defaultColumnsForLeague();
      var defaultRows   = this._defaultRowsForLeague();
      var minimums      = this._minimumLayoutForLeague(league);

      var columns = this._asPositiveInt(
        this._getConfigValueForLeague("scoreboardColumns"),
        defaultCols
      );
      var perColumn = this._asPositiveInt(
        this._getConfigValueForLeague("gamesPerColumn"),
        defaultRows
      );

      if (minimums) {
        if (columns < minimums.columns) columns = minimums.columns;
        if (perColumn < minimums.rows) perColumn = minimums.rows;
      }

      // College cards are wider than the compact pro cards. Keep the grid
      // inside the module's cap rather than clipping the rightmost scores.
      if (this._isCollegeFootballLeague(league)) {
        var collegeCap = this._parsePixelValue(this.config.maxWidth);
        var collegeScale = this._resolveLayoutScale();
        if (collegeCap != null) {
          var collegeColumns = Math.max(1, Math.floor((collegeCap + MATRIX_GAP_BASE * collegeScale)
            / ((SCOREBOARD_CARD_WIDTH_BASE + MATRIX_GAP_BASE) * collegeScale)));
          columns = Math.min(columns, collegeColumns);
        }
      }

      var minColumns = minimums ? minimums.columns : 1;
      var minRows = minimums ? minimums.rows : 1;

      var maxColumns = this._maximumColumnsForLeague(league);
      if (typeof maxColumns === "number" && isFinite(maxColumns) && maxColumns > 0) {
        if (minColumns > maxColumns) minColumns = maxColumns;
        if (columns > maxColumns) columns = Math.max(minColumns, Math.min(columns, maxColumns));
      }

      var gamesPerPage = columns * perColumn;
      var gamesPerPageConfig = this._getConfigValueForLeague("gamesPerPage");

      if (gamesPerPageConfig != null) {
        var override = this._asPositiveInt(gamesPerPageConfig, gamesPerPage);
        if (override < columns) override = columns;
        var computedRows = Math.max(1, Math.ceil(override / columns));
        if (minimums && computedRows < minimums.rows) computedRows = minimums.rows;
        perColumn = computedRows;
        gamesPerPage = columns * perColumn;
        if (gamesPerPage < override) {
          perColumn = Math.max(perColumn, Math.ceil(override / columns));
          if (minimums && perColumn < minimums.rows) perColumn = minimums.rows;
          gamesPerPage = columns * perColumn;
        }
      } else {
        gamesPerPage = columns * perColumn;
      }

      var maxGames = this._maximumGamesPerPageForLeague(league);
      if (typeof maxGames === "number" && isFinite(maxGames) && maxGames > 0) {
        if (columns > maxGames) columns = Math.max(minColumns, Math.min(columns, maxGames));
        if (perColumn > maxGames) perColumn = Math.max(minRows, Math.min(perColumn, maxGames));

        var maxRowsForColumns = Math.floor(maxGames / Math.max(columns, 1));
        if (maxRowsForColumns < minRows) maxRowsForColumns = minRows;
        if (maxRowsForColumns < 1) maxRowsForColumns = 1;
        if (perColumn > maxRowsForColumns) perColumn = maxRowsForColumns;

        var layoutGames = columns * perColumn;
        if (layoutGames > maxGames) {
          while (columns > minColumns && layoutGames > maxGames) {
            columns -= 1;
            if (columns < minColumns) {
              columns = minColumns;
              break;
            }

            maxRowsForColumns = Math.floor(maxGames / Math.max(columns, 1));
            if (maxRowsForColumns < minRows) maxRowsForColumns = minRows;
            if (maxRowsForColumns < 1) maxRowsForColumns = 1;
            if (perColumn > maxRowsForColumns) perColumn = maxRowsForColumns;

            layoutGames = columns * perColumn;
          }

          if (layoutGames > maxGames) {
            var allowableRows = Math.floor(maxGames / Math.max(columns, 1));
            if (allowableRows < minRows) allowableRows = minRows;
            if (allowableRows < 1) allowableRows = 1;
            perColumn = Math.min(perColumn, allowableRows);
            layoutGames = columns * perColumn;
          }
        }

        gamesPerPage = Math.min(maxGames, columns * perColumn);
      }

      this._scoreboardColumns = columns;
      this._scoreboardRows    = perColumn;
      this._gamesPerPage      = Math.max(1, gamesPerPage);
      this._layoutScale       = this._resolveLayoutScale();
    },

    _parsePixelValue: function (value) {
      if (value == null) return null;
      if (typeof value === "number" && isFinite(value)) return value;
      var str = String(value).trim();
      if (!str) return null;
      if (/^\d+$/.test(str)) return parseInt(str, 10);
      var match = str.match(/^(\d+(?:\.\d+)?)px$/i);
      if (match) return parseFloat(match[1]);
      return null;
    },

    _estimateContentWidth: function () {
      var columns = this._scoreboardColumns;
      if (!columns || columns <= 0) return null;

      var scale = (typeof this._layoutScale === "number") ? this._layoutScale : this._resolveLayoutScale();
      if (!(typeof scale === "number" && isFinite(scale) && scale > 0)) scale = 1;

      var league = this._getLeague();
      var baseWidth = EXTENDED_LAYOUT_LEAGUES[league] && !this._isCollegeFootballLeague(league)
        ? SCOREBOARD_CARD_WIDTH_BASE_COMPACT
        : SCOREBOARD_CARD_WIDTH_BASE;

      var cardWidth = baseWidth * scale;
      var gap = MATRIX_GAP_BASE * scale;
      var width = columns * cardWidth + Math.max(0, columns - 1) * gap;

      var cap = this._parsePixelValue(this.config && this.config.maxWidth);
      if (cap != null && width > cap) width = cap;

      return width;
    },

    _setModuleContentWidth: function (widthPx) {
      var id = this.identifier || (this.data && this.data.identifier);
      if (!id) return;
      var root = document.getElementById(id);
      if (!root) return;

      if (widthPx) root.style.setProperty("--scoreboard-content-width", widthPx);
      else root.style.removeProperty("--scoreboard-content-width");
    },

    _getConfigValueForLeague: function (key) {
      var cfg = this.config || {};
      var league = this._getLeague();
      if (!cfg) return null;

      var keysToCheck = this._expandConfigKeyAliases(key);

      for (var i = 0; i < keysToCheck.length; i++) {
        var currentKey = keysToCheck[i];

        if (league) {
          var leagueKey = currentKey + "_" + league;
          if (Object.prototype.hasOwnProperty.call(cfg, leagueKey)) {
            return cfg[leagueKey];
          }
        }

        var base = cfg[currentKey];
        if (base != null && typeof base === "object" && !Array.isArray(base)) {
          if (league) {
            var lower = base[league];
            if (typeof lower !== "undefined") return lower;

            var lcase = league.toLowerCase();
            if (Object.prototype.hasOwnProperty.call(base, lcase)) return base[lcase];

            var ucase = league.toUpperCase();
            if (Object.prototype.hasOwnProperty.call(base, ucase)) return base[ucase];
          }

          if (Object.prototype.hasOwnProperty.call(base, "default")) {
            return base.default;
          }
        }

        if (typeof base !== "undefined") return base;
      }

      return undefined;
    },

    _expandConfigKeyAliases: function (key) {
      var seen = {};
      var list = [];
      var enqueue = function (k) {
        if (k && !seen[k]) {
          seen[k] = true;
          list.push(k);
        }
      };

      enqueue(key);

      var aliases = CONFIG_KEY_ALIASES[key];
      if (Array.isArray(aliases)) {
        for (var i = 0; i < aliases.length; i++) {
          enqueue(aliases[i]);
        }
      }

      return list;
    },

    _resolveLayoutScale: function () {
      var raw = parseFloat(this.config.layoutScale);
      var finite = (typeof Number.isFinite === "function") ? Number.isFinite(raw) : isFinite(raw);
      if (!finite || raw <= 0) return 1;
      var min = 0.6;
      var max = 1.4;
      if (raw < min) return min;
      if (raw > max) return max;
      return raw;
    },

    _scheduleRotate: function () {
      var delay = this._asPositiveInt(this.config.rotateIntervalScores, 15 * 1000);
      var league = this._getLeague();
      var schedule = this.scheduleGamesByLeague && this.scheduleGamesByLeague[league];
      if (this.loadedGames && !this._isPlayoffLeague(league) &&
          (!this.games || this.games.length === 0) &&
          (!Array.isArray(schedule) || schedule.length === 0)) {
        delay = Math.max(1, Math.round(delay * 0.6));
      }

      var self = this;
      clearTimeout(this.rotateTimer);
      this.rotateTimer = setTimeout(function () {
        self._advanceRotation();
        self.updateDom(300);
        self._scheduleRotate();
      }, delay);
    },

    _advanceRotation: function () {
      var total = Math.max(1, this.totalGamePages);
      if (this.currentScreen + 1 < total) {
        this.currentScreen += 1;
        return;
      }

      this.currentScreen = 0;

      if (!Array.isArray(this._leagueRotation) || this._leagueRotation.length <= 1) {
        return;
      }

      var idx = (typeof this._activeLeagueIndex === "number") ? this._activeLeagueIndex : 0;
      idx = (idx + 1) % this._leagueRotation.length;
      this._activeLeagueIndex = idx;
      this._applyActiveLeagueState();
    },

    _toNumberOrNull: function (value) {
      if (value == null) return null;
      if (typeof value === "number" && Number.isFinite(value)) return value;

      var str = String(value).trim();
      if (!str) return null;

      var num = Number(str);
      if (Number.isFinite(num)) return num;

      var intVal = parseInt(str, 10);
      return Number.isFinite(intVal) ? intVal : null;
    },

    _firstNumber: function () {
      for (var i = 0; i < arguments.length; i++) {
        var candidate = this._toNumberOrNull(arguments[i]);
        if (candidate != null) return candidate;
      }
      return null;
    },

    _resolveNhlShotsOnGoal: function () {
      var keys = [
        "shotsOnGoal",
        "shots",
        "shotsTotal",
        "totalShots",
        "shotsOnGoalTotal",
        "sog"
      ];

      var queue = Array.prototype.slice.call(arguments || []);
      var seen = (typeof Set !== "undefined") ? new Set() : [];

      var markSeen = function (entry) {
        if (!entry || typeof entry !== "object") return false;
        if (seen instanceof Set) {
          if (seen.has(entry)) return false;
          seen.add(entry);
          return true;
        }
        for (var si = 0; si < seen.length; si++) {
          if (seen[si] === entry) return false;
        }
        seen.push(entry);
        return true;
      };

      while (queue.length > 0) {
        var item = queue.shift();
        var numeric = this._toNumberOrNull(item);
        if (numeric != null) return numeric;

        if (!item || typeof item !== "object") continue;
        if (!markSeen(item)) continue;

        if (Array.isArray(item)) {
          for (var ai = 0; ai < item.length; ai++) {
            queue.push(item[ai]);
          }
          continue;
        }

        for (var ki = 0; ki < keys.length; ki++) {
          var key = keys[ki];
          if (Object.prototype.hasOwnProperty.call(item, key)) {
            var val = this._toNumberOrNull(item[key]);
            if (val != null) return val;
          }
        }

        var nestedKeys = [
          "stats",
          "teamStats",
          "statistics",
          "totals",
          "summary",
          "teamSkaterStats",
          "skaterStats",
          "linescore"
        ];

        for (var nk = 0; nk < nestedKeys.length; nk++) {
          var nested = item[nestedKeys[nk]];
          if (nested != null) queue.push(nested);
        }

        // Some APIs provide direct away/home objects with nested shots
        if (Object.prototype.hasOwnProperty.call(item, "away")) queue.push(item.away);
        if (Object.prototype.hasOwnProperty.call(item, "home")) queue.push(item.home);
      }

      return null;
    },

    _formatNhlClockString: function (clock) {
      if (typeof clock !== "string") return "";

      var trimmed = clock.trim();
      if (!trimmed) return "";

      if (/^0\d:\d{2}$/.test(trimmed)) {
        trimmed = trimmed.replace(/^0(\d:\d{2})$/, "$1");
      }

      return trimmed;
    },

    _formatNhlTimeRemaining: function (remaining) {
      if (remaining == null) return "";

      if (typeof remaining === "string") {
        var normalized = this._formatNhlClockString(remaining);
        return normalized || remaining.trim();
      }

      if (typeof remaining === "number") {
        if (!Number.isFinite(remaining)) return "";
        var totalSeconds = Math.max(0, Math.round(remaining));
        var minutes = Math.floor(totalSeconds / 60);
        var seconds = totalSeconds % 60;
        return minutes + ":" + (seconds < 10 ? "0" : "") + seconds;
      }

      if (Array.isArray(remaining)) {
        for (var idx = 0; idx < remaining.length; idx++) {
          var formatted = this._formatNhlTimeRemaining(remaining[idx]);
          if (formatted) return formatted;
        }
        return "";
      }

      if (typeof remaining === "object") {
        var keys = [
          "pretty",
          "displayValue",
          "display",
          "value",
          "text",
          "timeRemaining",
          "clock",
          "remaining",
          "formatted"
        ];

        for (var k = 0; k < keys.length; k++) {
          var key = keys[k];
          if (Object.prototype.hasOwnProperty.call(remaining, key)) {
            var candidate = this._formatNhlTimeRemaining(remaining[key]);
            if (candidate) return candidate;
          }
        }

        var minutesVal = this._toNumberOrNull(remaining.minutes);
        var secondsVal = this._toNumberOrNull(remaining.seconds);
        if (minutesVal != null || secondsVal != null) {
          var secondsTotal = 0;
          if (minutesVal != null) secondsTotal += Math.max(0, minutesVal) * 60;
          if (secondsVal != null) secondsTotal += Math.max(0, secondsVal);
          secondsTotal = Math.max(0, Math.round(secondsTotal));
          var mins = Math.floor(secondsTotal / 60);
          var secs = secondsTotal % 60;
          return mins + ":" + (secs < 10 ? "0" : "") + secs;
        }

        for (var prop in remaining) {
          if (!Object.prototype.hasOwnProperty.call(remaining, prop)) continue;
          var val = remaining[prop];
          if (typeof val === "string") {
            var clock = this._formatNhlClockString(val);
            if (clock) return clock;
          }
        }
      }

      return "";
    },


    _isCollegeFootballLeague: function (league) {
      return league === "ncaafbs" || league === "ncaafbs_bowls";
    },

    _espnTeamLogoUrl: function (team) {
      if (!team) return null;
      if (typeof team.logo === "string" && /^https:\/\//.test(team.logo)) return team.logo;
      var logos = Array.isArray(team.logos) ? team.logos : [];
      for (var i = 0; i < logos.length; i++) {
        var href = logos[i] && logos[i].href;
        if (typeof href === "string" && /^https:\/\//.test(href)) return href;
      }
      return null;
    },

    _isSoccerLeague: function (league) {
      return league === "worldcup" || league === "mls";
    },

    _formatSoccerClockString: function (clock) {
      if (clock == null) return "";

      if (typeof clock === "number") {
        if (!Number.isFinite(clock)) return "";
        var minutes = Math.floor(Math.max(0, clock) / 60);
        return minutes ? (minutes + "'") : "";
      }

      var trimmed = String(clock).trim();
      if (!trimmed) return "";

      var lower = trimmed.toLowerCase();
      if (lower === "halftime" || lower === "half time" || lower === "ht") return "HT";
      if (lower === "fulltime" || lower === "full time" || lower === "ft") return "FT";

      var injuryMatch = trimmed.match(/^(\d+)\s*(?:'|′|min)?\s*\+\s*(\d+)\s*(?:'|′|min)?$/i);
      if (injuryMatch) return injuryMatch[1] + "'+" + injuryMatch[2] + "'";

      var minuteMatch = trimmed.match(/^(\d+)\s*(?:'|′|min)?$/i);
      if (minuteMatch) return minuteMatch[1] + "'";

      var clockMatch = trimmed.match(/^(\d{1,3}):(\d{2})$/);
      if (clockMatch) {
        var minute = parseInt(clockMatch[1], 10);
        if (Number.isFinite(minute)) return minute + "'";
      }

      return trimmed.replace(/′/g, "'");
    },

    _soccerPeriodLabel: function (period, statusText) {
      var numericPeriod = this._toNumberOrNull(period);
      var normalized = String(statusText || "").toLowerCase();

      if (/penalties|penalty|shootout|so\b/.test(normalized)) return "SO";
      if (/extra|overtime|\bet\b/.test(normalized)) return "ET";

      if (numericPeriod === 1) return "1H";
      if (numericPeriod === 2) return "2H";
      if (numericPeriod === 3 || numericPeriod === 4) return "ET";
      if (numericPeriod === 5) return "SO";

      if (/1st|first/.test(normalized)) return "1H";
      if (/2nd|second/.test(normalized)) return "2H";

      return "";
    },

    _formatSoccerLiveStatus: function (game, competition, ls, detailed) {
      var compStatus = (competition && competition.status) || {};
      var statusType = compStatus.type || (game && game.status && game.status.type) || {};
      var detail = [
        detailed,
        compStatus.displayClock,
        compStatus.shortDetail,
        compStatus.detail,
        statusType.shortDetail,
        statusType.detail,
        statusType.description
      ].join(" ");

      var label = this._soccerPeriodLabel(
        compStatus.period || statusType.period || (game && game.status && game.status.period) || (ls && ls.currentPeriod),
        detail
      );

      var clock = this._formatSoccerClockString(
        compStatus.displayClock ||
        compStatus.clock ||
        statusType.displayClock ||
        statusType.clock ||
        (ls && (ls.currentPeriodTimeRemaining || ls.clock))
      );

      if (clock === "HT" || clock === "FT") return clock;
      return [label, clock].filter(Boolean).join(" ") || detailed || "Live";
    },

    _extractSoccerShootoutScore: function (competitor) {
      if (!competitor) return null;
      return this._firstNumber(
        competitor.shootoutScore,
        competitor.penaltyShootoutScore,
        competitor.penalties,
        competitor.penaltyScore,
        competitor.curatedRank && competitor.curatedRank.shootoutScore,
        competitor.team && competitor.team.shootoutScore,
        competitor.team && competitor.team.penaltyShootoutScore
      );
    },

    _metricsContainValues: function (metrics) {
      if (!Array.isArray(metrics)) return false;
      for (var i = 0; i < metrics.length; i++) {
        var metric = metrics[i];
        if (metric == null) continue;
        if (typeof metric === "object" && !Array.isArray(metric)) {
          if (metric.value != null && metric.value !== "") return true;
        } else if (metric !== "") {
          return true;
        }
      }
      return false;
    },

    _rowsContainValues: function (rows) {
      if (!Array.isArray(rows)) return false;
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        if (!row) continue;
        if (this._metricsContainValues(row.metrics)) return true;
      }
      return false;
    },

    socketNotificationReceived: function (notification, payload) {
      try {
        if (notification === "GAMES") {
          var league = null;
          var games = [];

          var extras = null;

          if (payload && typeof payload === "object" && !Array.isArray(payload)) {
            league = this._normalizeLeagueKey(payload.league);
            if (Array.isArray(payload.games)) games = payload.games;

            var extrasPayload = {};
            var reservedKeys = { league: true, games: true };
            Object.keys(payload).forEach(function (key) {
              if (reservedKeys[key]) return;
              extrasPayload[key] = payload[key];
            });

            if (Object.prototype.hasOwnProperty.call(payload, "teamsOnBye")) {
              extrasPayload.teamsOnBye = Array.isArray(payload.teamsOnBye) ? payload.teamsOnBye : [];
            }

            if (Object.keys(extrasPayload).length > 0) extras = extrasPayload;
          } else if (Array.isArray(payload)) {
            games = payload;
          }

          if (!league) league = this._getLeague();

          if (!this.gamesByLeague) this.gamesByLeague = {};
          this.gamesByLeague[league] = games;

          if (!this.loadedLeagues) this.loadedLeagues = {};
          this.loadedLeagues[league] = true;

          if (!this.scheduleGamesByLeague) this.scheduleGamesByLeague = {};
          if (extras && Array.isArray(extras.scheduleGames) && extras.scheduleGames.length > 0) {
            this.scheduleGamesByLeague[league] = extras.scheduleGames;
          } else if (Object.prototype.hasOwnProperty.call(this.scheduleGamesByLeague, league)) {
            delete this.scheduleGamesByLeague[league];
          }

          if (!this.extrasByLeague) this.extrasByLeague = {};
          if (extras && Object.keys(extras).length > 0) {
            this.extrasByLeague[league] = extras;
          } else if (Object.prototype.hasOwnProperty.call(this.extrasByLeague, league)) {
            delete this.extrasByLeague[league];
          }

          var activeLeagueBeforeUpdate = this._getLeague();
          this._rebuildLeagueRotation(activeLeagueBeforeUpdate);

          this._applyActiveLeagueState();
          this.updateDom();
        }
      } catch (e) {
        console.error("MMM-Scores: socket handler error", e);
      }
    },

    _noData: function (msg) {
      var div = document.createElement("div");
      div.className = "small dimmed";
      div.innerText = msg;
      return div;
    },

    getDom: function () {
      this._injectHeaderWidthStyle();

      var wrapper = document.createElement("div");
      wrapper.className = "scores-screen";

      var fontClass = (this.config.useTimesSquareFont === false) ? "font-default" : "font-times-square";
      wrapper.classList.add(fontClass);

      var scale = (typeof this._layoutScale === "number") ? this._layoutScale : this._resolveLayoutScale();
      if (scale !== 1) wrapper.style.setProperty("--box-scale", scale);
      else wrapper.style.removeProperty("--box-scale");

      if (this.data && this.data.position !== "fullscreen_above") {
        var cssSize = this._toCssSize(this.config.maxWidth, "800px");
        wrapper.style.maxWidth = cssSize;
        wrapper.style.margin = "0 auto";
        wrapper.style.display = "block";
        wrapper.style.width = "100%";
        wrapper.style.overflow = "hidden";
      }

      if (!this.loadedGames) {
        this._setModuleContentWidth(null);
        return this._noData("Loading games...");
      }
      var activeLeagueForData = this._getLeague();

      if (this._isPlayoffLeague(activeLeagueForData)) {
        // Keeps the module header the same width as the playoff screen.
        this._setModuleContentWidth(this._playoffScreenWidthCss());
        try {
          wrapper.appendChild(this._buildPlayoffScreen(activeLeagueForData));
        } catch (e) {
          console.error("MMM-Scores: getDom playoff build error", e);
          return this._noData("Error building view.");
        }
        this._lastRenderedDom = wrapper;
        return wrapper;
      }

      var activeScheduleGames = (this.scheduleGamesByLeague && Array.isArray(this.scheduleGamesByLeague[activeLeagueForData]))
        ? this.scheduleGamesByLeague[activeLeagueForData]
        : [];
      if (this.games.length === 0 && activeScheduleGames.length === 0) {
        this._setModuleContentWidth(null);
        return this._noData("No games to display.");
      }

      try {
        wrapper.appendChild(this._buildGames());
      } catch (e) {
        console.error("MMM-Scores: getDom build error", e);
        this._setModuleContentWidth(null);
        return this._noData("Error building view.");
      }
      this._lastRenderedDom = wrapper;
      this._scheduleActiveWidthSync();
      return wrapper;
    },

    _buildProviderStatus: function () {
      var extras = this.currentExtras || {};
      var shouldShow = this.config.showProviderStatus === true || extras.isStale || extras.fallbackUsed;
      if (!shouldShow) return null;
      var parts = [];
      if (extras.isStale) parts.push("Showing cached data");
      else if (extras.fallbackUsed) parts.push("Using fallback feed");
      if (extras.provider || extras.providerUsed) parts.push("Source: " + (extras.provider || extras.providerUsed));
      var stamp = extras.lastUpdatedAt || extras.fetchedAt || extras.fetchedAtUTC;
      if (stamp) parts.push("Updated " + new Date(stamp).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
      if (extras.staleReason && extras.isStale) parts.push(extras.staleReason);
      if (parts.length === 0) return null;
      var div = document.createElement("div");
      div.className = "scoreboard-provider-status small dimmed";
      div.innerText = parts.join(" • ");
      return div;
    },

    // ----------------- SCOREBOARD -----------------
    _buildGames: function () {
      this._syncScoreboardLayout();

      var container = document.createElement("div");
      container.className = "games-layout";

      var activeLeague = this._getLeague();
      if (activeLeague) container.classList.add("league-" + activeLeague);

      var estimatedWidth = this._estimateContentWidth();
      var widthPx = null;
      if (typeof estimatedWidth === "number" && isFinite(estimatedWidth) && estimatedWidth > 0) {
        widthPx = this._formatPixelValue(estimatedWidth);
      }

      container.style.width = "100%";

      if (widthPx) {
        container.style.maxWidth = widthPx;
        container.style.setProperty("--scoreboard-content-width", widthPx);
      } else {
        container.style.removeProperty("max-width");
        container.style.removeProperty("--scoreboard-content-width");
      }

      this._setModuleContentWidth(widthPx);

      var providerStatus = this._buildProviderStatus();
      if (providerStatus) container.appendChild(providerStatus);

      if (activeLeague === "worldcup" && this.currentExtras && this.currentExtras.worldCupRoundLabel) {
        var roundLabel = document.createElement("div");
        var alignment = this._placementAlignment || this._detectPlacementAlignment(false) || "center";
        roundLabel.className = "scoreboard-round-label scoreboard-round-label-" + alignment;
        roundLabel.innerText = this.currentExtras.worldCupRoundLabel;
        container.appendChild(roundLabel);
      }

      var scoreboardPages = this._scoreboardPageCount || 0;
      var scoreboardRendered = false;

      var scheduleGamesForLeague = (this.scheduleGamesByLeague && Array.isArray(this.scheduleGamesByLeague[activeLeague]))
        ? this.scheduleGamesByLeague[activeLeague]
        : [];
      var pageGames = null;
      var isSchedulePage = false;

      if (scoreboardPages > 0 && this.currentScreen < scoreboardPages) {
        var start = this.currentScreen * this._gamesPerPage;
        pageGames = this._scoreboardGames().slice(start, start + this._gamesPerPage);
      } else if (scheduleGamesForLeague.length > 0 && this.currentScreen >= scoreboardPages) {
        var schedulePageIndex = this.currentScreen - scoreboardPages;
        var scheduleStart = schedulePageIndex * this._gamesPerPage;
        pageGames = scheduleGamesForLeague.slice(scheduleStart, scheduleStart + this._gamesPerPage);
        isSchedulePage = pageGames.length > 0;
      }

      if (pageGames && pageGames.length > 0) {
        if (isSchedulePage && !this.config.showTitle) {
          var scheduleTitle = document.createElement("div");
          var scheduleAlignment = this._placementAlignment || this._detectPlacementAlignment(false) || "center";
          scheduleTitle.className = "small dimmed schedule-title schedule-title-" + scheduleAlignment;
          scheduleTitle.innerText = "Today's Schedule";
          container.appendChild(scheduleTitle);
        }

        var matrix = document.createElement("div");
        matrix.className = "games-matrix";
        matrix.style.setProperty("--games-matrix-columns", this._scoreboardColumns);
        if (activeLeague) matrix.classList.add("league-" + activeLeague);

        var totalSlots = this._scoreboardColumns * this._scoreboardRows;
        var orderedGames = new Array(totalSlots);
        var isRightPlacement = this._shouldUseRightPlacement();

        var limit = pageGames.length < totalSlots ? pageGames.length : totalSlots;
        for (var gi = 0; gi < limit; gi++) {
          var columnIndex = Math.floor(gi / this._scoreboardRows);
          if (isRightPlacement) columnIndex = (this._scoreboardColumns - 1) - columnIndex;
          var rowIndex = gi % this._scoreboardRows;
          var slotIndex = rowIndex * this._scoreboardColumns + columnIndex;
          orderedGames[slotIndex] = pageGames[gi];
        }

        for (var r = 0; r < this._scoreboardRows; r++) {
          for (var c = 0; c < this._scoreboardColumns; c++) {
            var index = r * this._scoreboardColumns + c;
            var cell = document.createElement("div");
            cell.className = "games-matrix-cell";

            var game = orderedGames[index];
            if (game) {
              var card = this.createGameBox(game);
              if (card) {
                cell.appendChild(card);

                for (var cl = 0; cl < card.classList.length; cl++) {
                  var cls = card.classList[cl];
                  if (cls && cls.indexOf("league-") === 0) {
                    cell.classList.add(cls);
                    break;
                  }
                }
              }
            } else {
              cell.classList.add("empty");
            }

            matrix.appendChild(cell);
          }
        }

        container.appendChild(matrix);
        scoreboardRendered = !isSchedulePage;
      }

      return container;
    },

    _queueActiveWidthSync: function (delay) {
      if (delay == null || !isFinite(delay) || delay < 0) delay = 16;
      if (this._activeWidthSyncTimer != null) clearTimeout(this._activeWidthSyncTimer);
      var self = this;
      this._activeWidthSyncTimer = setTimeout(function () {
        self._activeWidthSyncTimer = null;
        self._syncActiveContentWidth();
      }, delay);
    },

    _scheduleActiveWidthSync: function () {
      this._activeWidthSyncAttempts = 0;
      this._queueActiveWidthSync(20);
    },

    _syncActiveContentWidth: function () {
      var wrapper = this._lastRenderedDom;
      if (!wrapper || !wrapper.isConnected) {
        this._activeWidthSyncAttempts = (this._activeWidthSyncAttempts || 0) + 1;
        if (this._activeWidthSyncAttempts < 5) this._queueActiveWidthSync(60);
        return;
      }

      var measured = this._measureActiveContentWidth(wrapper);
      if (typeof measured !== "number" || !isFinite(measured) || measured <= 0) return;

      var widthPx = this._formatPixelValue(measured);
      if (!widthPx) return;

      var layout = wrapper.querySelector(".games-layout");
      if (layout) {
        layout.style.maxWidth = widthPx;
        layout.style.setProperty("--scoreboard-content-width", widthPx);
      }

      this._setModuleContentWidth(widthPx);
    },

    _measureActiveContentWidth: function (wrapper) {
      if (!wrapper) return null;
      var selectors = [
        ".games-layout .games-matrix",
        ".games-layout"
      ];

      for (var i = 0; i < selectors.length; i++) {
        var el = wrapper.querySelector(selectors[i]);
        if (el && el.getBoundingClientRect) {
          var rect = el.getBoundingClientRect();
          if (rect && typeof rect.width === "number" && rect.width > 0) {
            return rect.width;
          }
        }
      }

      return null;
    },


    _createNflByeCard: function (game) {
      var card = this._createScoreboardCard({
        league: "nfl",
        statusText: "BYE WEEK",
        metricLabels: [],
        rows: [],
        cardClasses: ["is-bye"]
      });
      var body = card.querySelector(".scoreboard-body");
      if (!body) return card;

      var teams = Array.isArray(game.teams) ? game.teams : [];
      var grid = document.createElement("div");
      grid.className = "bye-week-logos";
      // Two rows once there are more than three teams, so logos stay large.
      grid.style.setProperty("--bye-columns", teams.length > 3 ? Math.ceil(teams.length / 2) : teams.length);
      for (var i = 0; i < teams.length; i++) {
        var logo = document.createElement("img");
        // Same class as the team logos in the game rows, so the size matches.
        logo.className = "scoreboard-team-logo bye-week-logo";
        this._watchLogo(logo);
        logo.src = this.getLogoUrl(teams[i]);
        logo.alt = teams[i];
        logo.title = teams[i];
        logo.onerror = (function (imgEl) { return function () { imgEl.style.display = "none"; }; })(logo);
        grid.appendChild(logo);
      }
      body.appendChild(grid);
      return card;
    },

    createGameBox: function (game) {
      var league = this._getLeague();
      if (league === "nhl") return this._createNhlGameCard(game);
      if (league === "nfl") return game && game.nflByeCell ? this._createNflByeCard(game) : this._createNflGameCard(game);
      if (this._isCollegeFootballLeague(league)) return this._createNflGameCard(game, league);
      if (league === "nba") return this._createNbaGameCard(game);
      if (league === "olympic_mhockey" || league === "olympic_whockey" || league === "worldcup" || league === "mls") return this._createNhlGameCard(game, league);
      return this._createMlbGameCard(game);
    },

    _createScoreboardCard: function (config) {
      var card = document.createElement("div");
      card.className = "scoreboard-card";

      var league = config && config.league ? config.league : this._getLeague();
      if (league) card.classList.add("league-" + league);

      var classes = config && config.cardClasses;
      if (Array.isArray(classes)) {
        for (var ci = 0; ci < classes.length; ci++) {
          if (classes[ci]) card.classList.add(classes[ci]);
        }
      }

      var metricLabels = (config && Array.isArray(config.metricLabels)) ? config.metricLabels : [];
      var metricLabelClasses = (config && Array.isArray(config.metricLabelClasses)) ? config.metricLabelClasses : [];
      var metricValueClasses = (config && Array.isArray(config.metricValueClasses)) ? config.metricValueClasses : [];
      card.style.setProperty("--metric-count", metricLabels.length);

      var live = !!(config && config.live);
      var showVals = (config && typeof config.showValues !== "undefined") ? !!config.showValues : true;

      if (config && config.eventTitle) {
        var eventTitle = document.createElement("div");
        eventTitle.className = "scoreboard-event-title";
        eventTitle.textContent = config.eventTitle;
        card.appendChild(eventTitle);
      }

      var header = document.createElement("div");
      header.className = "scoreboard-header";

      var statusEl = document.createElement("div");
      statusEl.className = "scoreboard-status" + (live ? " live" : "");
      this._setScoreboardStatusText(statusEl, (config && config.statusText) ? config.statusText : "", league);
      if (config && config.statusIndicator) {
        statusEl.appendChild(config.statusIndicator);
      }
      if (config && config.teamTotalLabel) {
        var totalLabelEl = document.createElement("span");
        totalLabelEl.className = "scoreboard-team-total-label";
        totalLabelEl.textContent = config.teamTotalLabel;
        statusEl.appendChild(totalLabelEl);
      }
      header.appendChild(statusEl);

      for (var li = 0; li < metricLabels.length; li++) {
        var label = document.createElement("div");
        label.className = "scoreboard-label";
        var labelClassEntry = metricLabelClasses[li];
        if (labelClassEntry) {
          if (Array.isArray(labelClassEntry)) {
            for (var lci = 0; lci < labelClassEntry.length; lci++) {
              if (labelClassEntry[lci]) label.classList.add(labelClassEntry[lci]);
            }
          } else if (typeof labelClassEntry === "string") {
            label.classList.add(labelClassEntry);
          }
        }
        label.textContent = this._normalizeMetricLabel(metricLabels[li]);
        header.appendChild(label);
      }

      card.appendChild(header);

      var body = document.createElement("div");
      body.className = "scoreboard-body";
      card.appendChild(body);

      var rows = (config && Array.isArray(config.rows)) ? config.rows : [];
      for (var ri = 0; ri < rows.length; ri++) {
        var rowData = rows[ri];
        if (!rowData) continue;

        var row = document.createElement("div");
        row.className = "scoreboard-row";
        if (rowData.type) row.classList.add(rowData.type);
        if (rowData.className) row.classList.add(rowData.className);
        if (rowData.isLoser) row.classList.add("loser");

        var team = document.createElement("div");
        team.className = "scoreboard-team";

        var abbr = rowData.abbr || "";
        // noAbbrLogo: use only rowData.logoUrl, never a logo looked up from the
        // abbreviation (the playoff cards' logos come from other folders).
        var logoAbbr = rowData.noAbbrLogo ? "" : (rowData.logoAbbr || abbr);

        var logo = document.createElement("img");
        logo.className = "scoreboard-team-logo";
        logo.alt = abbr;
        var primary = rowData.logoUrl || (logoAbbr && this.getLogoUrl(logoAbbr));
        if (primary || rowData.fallbackLogoUrl) {
          logo.onerror = function () { this.classList.add("logo-missing"); };
          this._watchLogo(logo, primary && rowData.fallbackLogoUrl);
          logo.src = primary || rowData.fallbackLogoUrl;
        } else {
          logo.classList.add("logo-missing");
        }
        team.appendChild(logo);

        if (rowData.rank != null) {
          var rankEl = document.createElement("span");
          rankEl.className = "scoreboard-team-rank";
          rankEl.textContent = String(rowData.rank);
          team.appendChild(rankEl);
        }

        var abbrEl = document.createElement("span");
        abbrEl.className = "scoreboard-team-abbr";
        if (league === "mlb" && abbr === "CUBS") {
          abbrEl.classList.add("scoreboard-team-abbr-cubs");
        }
        abbrEl.textContent = abbr;
        team.appendChild(abbrEl);

        if (rowData.possessionIcon) {
          var possessionEl = document.createElement("span");
          possessionEl.className = "scoreboard-possession-icon";
          possessionEl.textContent = rowData.possessionIcon;
          abbrEl.appendChild(possessionEl);
        }

        if (rowData.record) {
          var recordEl = document.createElement("span");
          recordEl.className = "scoreboard-team-record";
          recordEl.textContent = rowData.record;
          team.appendChild(recordEl);
        }

        if (rowData.highlight) team.classList.add("team-highlight");

        if (Object.prototype.hasOwnProperty.call(rowData, "total") || Object.prototype.hasOwnProperty.call(rowData, "totalPlaceholder")) {
          var totalEl = document.createElement("span");
          var totalClass = "scoreboard-team-total";
          if (live) totalClass += " live";
          totalEl.className = totalClass;
          var totalPlaceholder = (rowData.totalPlaceholder != null) ? rowData.totalPlaceholder : "—";
          if (showVals) {
            if (rowData.total == null || rowData.total === "") {
              totalEl.textContent = "";
            } else {
              totalEl.textContent = String(rowData.total);
            }
          } else {
            totalEl.textContent = totalPlaceholder;
          }
          team.appendChild(totalEl);
        }
        row.appendChild(team);

        var metrics = Array.isArray(rowData.metrics) ? rowData.metrics : [];
        for (var mi = 0; mi < metricLabels.length; mi++) {
          var metric = metrics[mi];
          var valueEl = document.createElement("div");
          var valueClass = "scoreboard-value" + (live ? " live" : "");
          var valueClassEntry = metricValueClasses[mi];
          if (valueClassEntry) {
            if (Array.isArray(valueClassEntry)) {
              for (var vci = 0; vci < valueClassEntry.length; vci++) {
                if (valueClassEntry[vci]) valueClass += " " + valueClassEntry[vci];
              }
            } else if (typeof valueClassEntry === "string") {
              valueClass += " " + valueClassEntry;
            }
          }
          valueEl.className = valueClass;

          var placeholder = "—";
          var val = null;
          var superscript = null;
          var superscriptClasses = [];

          if (metric != null && typeof metric === "object" && !Array.isArray(metric)) {
            if (Object.prototype.hasOwnProperty.call(metric, "placeholder")) {
              placeholder = metric.placeholder;
            }
            if (Object.prototype.hasOwnProperty.call(metric, "value")) {
              val = metric.value;
            }
            if (Object.prototype.hasOwnProperty.call(metric, "superscript")) {
              superscript = metric.superscript;
            }
            var supClass = null;
            if (Object.prototype.hasOwnProperty.call(metric, "superscriptClass")) {
              supClass = metric.superscriptClass;
            } else if (Object.prototype.hasOwnProperty.call(metric, "supClass")) {
              supClass = metric.supClass;
            }
            if (supClass) {
              if (Array.isArray(supClass)) {
                for (var sci = 0; sci < supClass.length; sci++) {
                  if (supClass[sci]) superscriptClasses.push(supClass[sci]);
                }
              } else if (typeof supClass === "string") {
                superscriptClasses.push(supClass);
              }
            }
          } else {
            val = metric;
          }

          if (showVals) {
            if (val == null || val === "") {
              valueEl.textContent = "";
            } else {
              valueEl.textContent = String(val);
              if (superscript != null && superscript !== "") {
                var supEl = document.createElement("sup");
                supEl.className = "scoreboard-value-superscript";
                for (var supIdx = 0; supIdx < superscriptClasses.length; supIdx++) {
                  if (superscriptClasses[supIdx]) supEl.classList.add(superscriptClasses[supIdx]);
                }
                supEl.textContent = String(superscript);
                valueEl.appendChild(supEl);
              }
            }
          } else {
            valueEl.textContent = placeholder;
          }

          row.appendChild(valueEl);
        }

        body.appendChild(row);
      }

      return card;
    },

    _normalizeMetricLabel: function (label) {
      var text = String(label == null ? "" : label).trim().toLowerCase();
      if (text === "gold") return "🥇";
      if (text === "silver") return "🥈";
      if (text === "bronze") return "🥉";
      return label;
    },

    _createMlbInningIndicator: function (linescore) {
      var ls = linescore || {};
      var offense = (ls && ls.offense) || {};

      var hasRunnerOnFirst = !!offense.first;
      var hasRunnerOnSecond = !!offense.second;
      var hasRunnerOnThird = !!offense.third;

      var outsRaw = this._firstNumber(ls && ls.outs, 0);
      var outs = Math.max(0, Math.min(2, outsRaw == null ? 0 : outsRaw));

      var indicator = document.createElement("div");
      indicator.className = "scoreboard-mlb-inning-indicator";

      var bases = document.createElement("div");
      bases.className = "scoreboard-mlb-bases";

      var firstBase = document.createElement("span");
      firstBase.className = "scoreboard-mlb-base base-first";
      if (hasRunnerOnFirst) firstBase.classList.add("occupied");

      var secondBase = document.createElement("span");
      secondBase.className = "scoreboard-mlb-base base-second";
      if (hasRunnerOnSecond) secondBase.classList.add("occupied");

      var thirdBase = document.createElement("span");
      thirdBase.className = "scoreboard-mlb-base base-third";
      if (hasRunnerOnThird) thirdBase.classList.add("occupied");

      bases.appendChild(secondBase);
      bases.appendChild(thirdBase);
      bases.appendChild(firstBase);
      indicator.appendChild(bases);

      var outsWrap = document.createElement("div");
      outsWrap.className = "scoreboard-mlb-outs";
      for (var oi = 0; oi < 2; oi++) {
        var dot = document.createElement("span");
        dot.className = "scoreboard-mlb-out-dot";
        if (oi < outs) dot.classList.add("active");
        outsWrap.appendChild(dot);
      }
      indicator.appendChild(outsWrap);

      return indicator;
    },

    _createMlbGameCard: function (game) {
      var league = "mlb";
      var ls      = (game && game.linescore) || {};
      var state   = (game && game.status && game.status.abstractGameState) || "";
      var det     = (game && game.status && game.status.detailedState) || "";
      var innings = (ls && ls.innings) || [];

      var isSuspended = /Suspended/i.test(det) || state === "Suspended";
      var isCanceled  = /Cancel(?:ed|led)/i.test(det) || /cancel(?:ed|led)/i.test(state);
      var isPost      = /Postponed/i.test(det);
      var isDelayed   = /\bdelay(?:ed)?\b/i.test(det) || /\bdelay(?:ed)?\b/i.test(state);
      var isWarmup    = det === "Warmup";
      var isPrev      = state === "Preview";
      var isFin       = state === "Final";
      var live        = !isPrev && !isFin && !isPost && !isDelayed && !isWarmup && !isSuspended && !isCanceled;
      var showVals    = !isPrev && !isPost && !isSuspended && !isCanceled;

      var statusText;
      if (isSuspended)       statusText = "Suspended";
      else if (isCanceled)   statusText = "Canceled";
      else if (isPost)       statusText = "Postponed";
      else if (isDelayed)    statusText = "Delayed";
      else if (isWarmup)     statusText = "Warmup";
      else if (isPrev) {
        statusText = this._formatStartTime(game && game.gameDate);
      } else if (isFin) {
        var finalInnings = this._firstNumber(
          ls && ls.currentInning,
          ls && ls.scheduledInnings,
          innings.length
        );
        statusText = (finalInnings == null || finalInnings === 9)
          ? "Final"
          : ("Final/" + finalInnings);
      } else {
        var st = (ls && ls.inningState) || "";
        var io = (ls && ls.currentInningOrdinal) || "";
        var tmp = (st + " " + io).replace(/\s+/g, " ").trim();
        tmp = tmp
          .replace(/\bBottom\b/g, "Bot")
          .replace(/\bMiddle\b/g, "Mid");
        statusText = tmp || "In Progress";
      }

      var cardClasses = [];
      if (isFin) cardClasses.push("is-final");
      else if (live) cardClasses.push("is-live");
      else if (isPrev) cardClasses.push("is-preview");
      else if (isCanceled) cardClasses.push("is-canceled");
      else if (isPost) cardClasses.push("is-postponed");
      else if (isSuspended) cardClasses.push("is-suspended");
      else if (isWarmup) cardClasses.push("is-warmup");

      var away = game && game.teams && game.teams.away;
      var home = game && game.teams && game.teams.home;
      var awayScore = (away && typeof away.score !== "undefined") ? away.score : null;
      var homeScore = (home && typeof home.score !== "undefined") ? home.score : null;
      var lines = (ls && ls.teams) || {};
      var linesAway = lines.away || {};
      var linesHome = lines.home || {};

      var rows = [];
      var teams = [away, home];
      for (var i = 0; i < teams.length; i++) {
        var t = teams[i];
        if (!t || !t.team) continue;

        var abbr = this._abbrForTeam(t.team, league);
        var highlight = this._isHighlighted(abbr);
        var isLoser = false;
        if (isFin && awayScore != null && homeScore != null && awayScore !== homeScore) {
          var isAway = (i === 0);
          var isWinner = isAway ? (awayScore > homeScore) : (homeScore > awayScore);
          isLoser = !isWinner;
        }

        var hitVal = (i === 0 ? linesAway.hits : linesHome.hits);
        if (typeof hitVal === "undefined") hitVal = null;
        var errVal;
        if (typeof t.errors !== "undefined") errVal = t.errors;
        else errVal = (i === 0 ? linesAway.errors : linesHome.errors);
        if (typeof errVal === "undefined") errVal = null;

        var row = {
          type: (i === 0) ? "away" : "home",
          abbr: abbr,
          logoAbbr: this._mlbLogoAbbrForTeam(t.team, abbr),
          highlight: highlight,
          isLoser: isLoser,
          metrics: [
            (typeof t.score !== "undefined") ? t.score : null,
            hitVal,
            errVal
          ]
        };
        rows.push(row);
      }

      return this._createScoreboardCard({
        league: league,
        live: live,
        showValues: showVals,
        statusText: statusText,
        statusIndicator: live ? this._createMlbInningIndicator(ls) : null,
        metricLabels: ["R", "H", "E"],
        rows: rows,
        cardClasses: cardClasses
      });
    },

    _createNhlGameCard: function (game, forcedLeague) {
      var league = forcedLeague || this._getLeague() || "nhl";
      var ls = (game && game.linescore) || {};
      var competition = game && game.competitions && game.competitions[0];
      if (!competition) competition = {};
      var competitionStatus = competition.status || {};
      var status = (game && game.status) || {};
      var statusType = (status && status.type) || {};
      var competitionStatusType = competitionStatus.type || {};
      var state = ((
        status.abstractGameState ||
        statusType.state ||
        competitionStatusType.state ||
        competitionStatus.state ||
        status.detailedState ||
        ""
      ) + "").toLowerCase();
      var detailed = status.detailedState || competitionStatusType.shortDetail || competitionStatusType.detail || competitionStatusType.description || "";

      var isPostponed = /postponed/i.test(detailed);
      var isSuspended = /suspended/i.test(detailed);
      var isWarmup = /warm\s*up/i.test(detailed) || /warm\s*up/i.test(state);
      var isPreview = !isWarmup && (state === "preview" || state === "pre" || state === "scheduled");
      var isFinal = state === "final" || state === "post" || !!statusType.completed || !!competitionStatusType.completed;
      var isLive = !isFinal && !isPreview && !isPostponed && !isSuspended;

      var showVals = !(isPreview || isPostponed || isSuspended);

      var statusText = "";
      if (isPostponed) {
        statusText = "Postponed";
      } else if (isSuspended) {
        statusText = "Suspended";
      } else if (isPreview) {
        var competitionDate = game && game.competitions && game.competitions[0] && game.competitions[0].date;
        var startDate = game && (game.gameDate || game.startTimeUTC || game.date || competitionDate);
        statusText = this._isSoccerLeague(league) ? this._formatWorldCupStartTime(startDate) : this._formatStartTime(startDate);
      } else if (isFinal) {
        statusText = detailed || "Final";
      } else if (isLive) {
        if (this._isSoccerLeague(league)) {
          statusText = this._formatSoccerLiveStatus(game, competition, ls, detailed);
        } else {
          var period = ls.currentPeriodOrdinal || (ls.currentPeriod ? (ls.currentPeriod + "") : "");
          var remaining = this._formatNhlTimeRemaining(ls.currentPeriodTimeRemaining).trim();
          if (remaining && remaining.toUpperCase && remaining.toUpperCase() === "END") {
            statusText = (period ? period + " " : "") + "End";
          } else if (remaining) {
            statusText = ((period ? period + " " : "") + remaining).trim();
          } else {
            statusText = (period || "").trim();
          }
          if (!statusText) statusText = detailed || "Live";
        }
      } else {
        statusText = detailed || "";
      }

      var cardClasses = [];
      if (isFinal) cardClasses.push("is-final");
      else if (isLive) cardClasses.push("is-live");
      else if (isPreview) cardClasses.push("is-preview");
      else if (isPostponed) cardClasses.push("is-postponed");
      else if (isSuspended) cardClasses.push("is-suspended");
      else if (isWarmup) cardClasses.push("is-warmup");

      var teams = (game && game.teams) || {};
      var away = teams.away || null;
      var home = teams.home || null;

      if ((!away || !away.team || !home || !home.team) && competition) {
        var competitors = Array.isArray(competition.competitors) ? competition.competitors : [];
        var compAway = null;
        var compHome = null;

        for (var ci = 0; ci < competitors.length; ci++) {
          var competitor = competitors[ci];
          if (!competitor) continue;
          var side = (competitor.homeAway || "").toString().toLowerCase();
          if (side === "away") compAway = competitor;
          else if (side === "home") compHome = competitor;
        }

        if (!compAway && competitors.length > 0) compAway = competitors[0];
        if (!compHome && competitors.length > 1) compHome = competitors[1];

        var toLegacyTeam = function (competitor) {
          if (!competitor) return {};
          return {
            score: competitor.score,
            shootoutScore: competitor.shootoutScore,
            penaltyShootoutScore: competitor.penaltyShootoutScore,
            penalties: competitor.penalties,
            penaltyScore: competitor.penaltyScore,
            team: competitor.team || {}
          };
        };

        if ((!away || !away.team) && compAway) away = toLegacyTeam(compAway);
        if ((!home || !home.team) && compHome) home = toLegacyTeam(compHome);
      }

      away = away || {};
      home = home || {};

      var awayScore = (typeof away.score !== "undefined") ? away.score : null;
      var homeScore = (typeof home.score !== "undefined") ? home.score : null;

      var lsTeams = (ls && ls.teams) || {};
      var awayShots = this._resolveNhlShotsOnGoal(
        lsTeams.away,
        away,
        game && game.shotsOnGoal && game.shotsOnGoal.away,
        game && game.awayShotsOnGoal,
        game && game.linescore && game.linescore.away,
        game && game.linescore && game.linescore.teams && game.linescore.teams.away
      );
      var homeShots = this._resolveNhlShotsOnGoal(
        lsTeams.home,
        home,
        game && game.shotsOnGoal && game.shotsOnGoal.home,
        game && game.homeShotsOnGoal,
        game && game.linescore && game.linescore.home,
        game && game.linescore && game.linescore.teams && game.linescore.teams.home
      );

      var rows = [];
      var pair = [away, home];
      for (var i = 0; i < pair.length; i++) {
        var entry = pair[i] || {};
        if (!entry.team) continue;

        var abbr = this._abbrForTeam(entry.team, league);
        var highlight = this._isHighlighted(abbr);

        var isLoser = false;
        if (isFinal && awayScore != null && homeScore != null && awayScore !== homeScore) {
          var isAway = (i === 0);
          var isWinner = isAway ? (awayScore > homeScore) : (homeScore > awayScore);
          isLoser = !isWinner;
        }

        var goals = this._firstNumber(entry.score, entry.goals, entry.team && entry.team.score);
        var shootoutScore = this._isSoccerLeague(league) ? this._extractSoccerShootoutScore(entry) : null;
        var metrics = [
          {
            value: goals,
            placeholder: "—",
            superscript: (shootoutScore != null) ? shootoutScore : (i === 0 ? awayShots : homeShots),
            superscriptClass: (shootoutScore != null) ? "shootout-superscript" : "shots-on-goal-superscript"
          }
        ];

        rows.push({
          type: (i === 0) ? "away" : "home",
          abbr: abbr,
          logoAbbr: abbr,
          highlight: highlight,
          isLoser: isLoser,
          metrics: metrics
        });
      }

      if (!showVals && !this._isSoccerLeague(league) && this._rowsContainValues(rows)) showVals = true;

      return this._createScoreboardCard({
        league: league,
        live: isLive,
        showValues: showVals,
        statusText: statusText,
        metricLabels: [""],
        metricValueClasses: ["shots-on-goal-value"],
        rows: rows,
        cardClasses: cardClasses
      });
    },

    // Also renders the NCAA FBS boards: ESPN's college football feed has the same
    // shape as the NFL one, so `leagueKey` only changes labels, logos and styling.
    _createNflGameCard: function (game, leagueKey) {
      var league = leagueKey || "nfl";
      var isCollege = this._isCollegeFootballLeague(league);
      var competition = game && game.competitions && game.competitions[0];
      if (!competition) competition = {};

      var status = (competition.status && competition.status.type) || game.status && game.status.type || {};
      var state = (status.state || "").toLowerCase();
      var detailed = status.shortDetail || status.detail || status.description || "";

      var isPreview = state === "pre" || state === "preview" || state === "scheduled";
      var isFinal = state === "post" || state === "final" || !!status.completed;
      var isLive = state === "in" || state === "live";

      var showVals = !(isPreview);

      var statusText = "";
      if (isPreview) {
        statusText = this._formatNflStartTime(competition.date || game.date);
      } else if (isFinal) {
        statusText = detailed || "Final";
      } else if (isLive) {
        var period = competition.status && competition.status.period;
        var ord = this._ordinal(period);
        var clock = competition.status && (competition.status.displayClock || competition.status.clock);
        var specialStatus = this._resolveNflSpecialLiveStatus({
          detailed: detailed,
          clock: clock
        });
        if (specialStatus) {
          statusText = specialStatus;
        } else {
          var parts = [];
          if (ord) parts.push(ord);
          if (clock) parts.push(clock);
          statusText = parts.join(" ") || detailed || "Live";
        }
      } else {
        statusText = detailed || "";
      }

      var cardClasses = [];
      if (isFinal) cardClasses.push("is-final");
      else if (isLive) cardClasses.push("is-live");
      else if (isPreview) cardClasses.push("is-preview");

      var competitors = competition.competitors || [];
      var away = null, home = null;
      for (var i = 0; i < competitors.length; i++) {
        var comp = competitors[i];
        if (!comp) continue;
        var side = (comp.homeAway || comp.homeAway === 0) ? String(comp.homeAway).toLowerCase() : "";
        if (side === "home") home = comp;
        else if (side === "away") away = comp;
      }

      // Ensure away/home order fallback
      if (!away && competitors.length > 0) away = competitors[0];
      if (!home && competitors.length > 1) home = competitors[1];

      var collectTokens = function (value) {
        var tokens = [];
        var visited = [];

        var visit = function (input) {
          if (input == null) return;
          var type = typeof input;
          if (type === "string" || type === "number" || type === "boolean") {
            var str = String(input).trim();
            if (!str) return;
            var lower = str.toLowerCase();
            tokens.push(lower);
            var matches = str.match(/\b[A-Z]{2,4}\b/g);
            if (matches) {
              for (var m = 0; m < matches.length; m++) {
                var matchLower = matches[m].toLowerCase();
                tokens.push(matchLower);
              }
            }
            return;
          }
          if (Array.isArray(input)) {
            for (var ai = 0; ai < input.length; ai++) {
              visit(input[ai]);
            }
            return;
          }
          if (type === "object") {
            if (visited.indexOf(input) !== -1) return;
            visited.push(input);
            var keys = [
              "id",
              "uid",
              "abbreviation",
              "abbrev",
              "displayName",
              "shortDisplayName",
              "name",
              "location",
              "teamAbbreviation",
              "teamId",
              "slug",
              "alternateId"
            ];
            for (var ki = 0; ki < keys.length; ki++) {
              if (Object.prototype.hasOwnProperty.call(input, keys[ki])) {
                visit(input[keys[ki]]);
              }
            }
            if (Object.prototype.hasOwnProperty.call(input, "team")) {
              visit(input.team);
            }
          }
        };

        visit(value);

        var deduped = [];
        var seen = Object.create(null);
        for (var ti = 0; ti < tokens.length; ti++) {
          var token = tokens[ti];
          if (!token) continue;
          if (!Object.prototype.hasOwnProperty.call(seen, token)) {
            seen[token] = true;
            deduped.push(token);
          }
        }
        return deduped;
      };

      var possessionLookup = null;
      var markPossessionTokens = function (value) {
        var tokens = collectTokens(value);
        if (!tokens || tokens.length === 0) return;
        if (!possessionLookup) possessionLookup = Object.create(null);
        for (var pi = 0; pi < tokens.length; pi++) {
          possessionLookup[tokens[pi]] = true;
        }
      };

      if (isLive) {
        var situation = competition.situation || {};
        markPossessionTokens(situation.possession);
        markPossessionTokens(situation.possessionId);
        markPossessionTokens(situation.team);
        if (situation.lastPlay && situation.lastPlay.team) {
          markPossessionTokens(situation.lastPlay.team);
        }
        markPossessionTokens(situation.possessionText);
      } else if (isFinal) {
        var winnerEntry = null;
        if (away && away.winner) winnerEntry = away;
        else if (home && home.winner) winnerEntry = home;
        else if (Array.isArray(competitors)) {
          for (var wi = 0; wi < competitors.length; wi++) {
            var compEntry = competitors[wi];
            if (compEntry && compEntry.winner) {
              winnerEntry = compEntry;
              break;
            }
          }
        }

        if (!winnerEntry) {
          var awayFinal = this._firstNumber(
            away && away.score,
            away && away.points,
            away && away.team && away.team.score
          );
          var homeFinal = this._firstNumber(
            home && home.score,
            home && home.points,
            home && home.team && home.team.score
          );
          if (awayFinal != null && homeFinal != null) {
            if (awayFinal > homeFinal) winnerEntry = away;
            else if (homeFinal > awayFinal) winnerEntry = home;
          }
        }

        if (winnerEntry) {
          markPossessionTokens(winnerEntry);
          if (winnerEntry.team) markPossessionTokens(winnerEntry.team);
        }
      }

      var rows = [];
      var pair = [away, home];

      // First pass: determine possession for each team
      var possessionCandidates = [];
      for (var idx = 0; idx < pair.length; idx++) {
        var entry = pair[idx] || {};
        var team = entry.team || {};

        var hasPossession = false;
        var matchCount = 0;
        var hasIdMatch = false;

        if (possessionLookup) {
          var entryTokens = collectTokens(entry);
          var teamTokens = collectTokens(team);
          var combined = entryTokens.concat(teamTokens);

          // Count matches and check for ID matches (more reliable)
          for (var ct = 0; ct < combined.length; ct++) {
            if (possessionLookup[combined[ct]]) {
              matchCount++;
              // Check if this is an ID match (IDs are more reliable)
              if (team.id && String(team.id).toLowerCase() === combined[ct]) {
                hasIdMatch = true;
              }
            }
          }

          hasPossession = matchCount > 0;
        }

        possessionCandidates.push({
          idx: idx,
          hasPossession: hasPossession,
          matchCount: matchCount,
          hasIdMatch: hasIdMatch
        });
      }

      // Ensure only ONE team has possession
      if (possessionCandidates[0].hasPossession && possessionCandidates[1].hasPossession) {
        // Both teams matched - pick the one with more matches or ID match
        if (possessionCandidates[0].hasIdMatch && !possessionCandidates[1].hasIdMatch) {
          possessionCandidates[1].hasPossession = false;
        } else if (possessionCandidates[1].hasIdMatch && !possessionCandidates[0].hasIdMatch) {
          possessionCandidates[0].hasPossession = false;
        } else if (possessionCandidates[0].matchCount > possessionCandidates[1].matchCount) {
          possessionCandidates[1].hasPossession = false;
        } else if (possessionCandidates[1].matchCount > possessionCandidates[0].matchCount) {
          possessionCandidates[0].hasPossession = false;
        } else {
          // Still tied - don't show possession on either to avoid incorrect display
          possessionCandidates[0].hasPossession = false;
          possessionCandidates[1].hasPossession = false;
        }
      }

      // Second pass: build rows with corrected possession
      for (var idx = 0; idx < pair.length; idx++) {
        var entry = pair[idx] || {};
        var team = entry.team || {};
        var abbr = this._abbrForTeam(team, league);
        var highlight = this._isHighlighted(abbr);

        var record = null;
        if (isPreview) record = this._formatNflRecord(entry);

        var scoreNum = this._firstNumber(entry.score, entry.points, entry.team && entry.team.score);

        var lineScores = Array.isArray(entry.linescores) ? entry.linescores : [];
        var quarters = [null, null, null, null];
        for (var lsIdx = 0; lsIdx < lineScores.length; lsIdx++) {
          var ls = lineScores[lsIdx];
          var period = ls && ls.period;
          if (period >= 1 && period <= 4) {
            quarters[period - 1] = this._firstNumber(
              ls.value,
              ls.displayValue,
              ls.score,
              ls.points
            );
          }
        }

        var totalScore = scoreNum;
        if (totalScore == null) {
          var runningTotal = 0;
          var haveQuarterScore = false;
          for (var qIdx = 0; qIdx < quarters.length; qIdx++) {
            var quarterVal = quarters[qIdx];
            if (quarterVal == null || quarterVal === "") continue;
            var numericQuarter = Number(quarterVal);
            if (!isNaN(numericQuarter)) {
              runningTotal += numericQuarter;
              haveQuarterScore = true;
            }
          }
          if (haveQuarterScore) {
            totalScore = runningTotal;
          }
        }

        var otherScore = null;
        if (idx === 0 && home) {
          otherScore = this._firstNumber(home.score, home.points, home.team && home.team.score);
        } else if (idx === 1 && away) {
          otherScore = this._firstNumber(away.score, away.points, away.team && away.team.score);
        }

        var isLoser = false;
        if (isFinal && scoreNum != null && otherScore != null && scoreNum !== otherScore) {
          isLoser = scoreNum < otherScore;
        }

        rows.push({
          type: (idx === 0) ? "away" : "home",
          abbr: abbr,
          logoAbbr: abbr,
          fallbackLogoUrl: isCollege ? this._espnTeamLogoUrl(team) : null,
          rank: isCollege ? this._collegeRank(entry) : null,
          highlight: highlight,
          isLoser: isLoser,
          record: record,
          metrics: [],
          total: totalScore,
          totalPlaceholder: isPreview ? "" : "—",
          possessionIcon: possessionCandidates[idx].hasPossession ? "🏈" : null
        });
      }

      if (!showVals && this._rowsContainValues(rows)) showVals = true;

      return this._createScoreboardCard({
        league: league,
        live: isLive,
        showValues: showVals,
        statusText: statusText,
        eventTitle: league === "ncaafbs_bowls" ? this._collegeGameName(game) : "",
        metricLabels: [],
        rows: rows,
        cardClasses: cardClasses
      });
    },

    _collegeGameName: function (game) {
      var competition = game && game.competitions && game.competitions[0];
      var notes = [].concat((competition && competition.notes) || [], (game && game.notes) || []);
      for (var i = 0; i < notes.length; i++) {
        var text = notes[i] && (notes[i].headline || notes[i].text);
        if (typeof text === "string" && text.trim()) return text.trim();
      }
      return "";
    },

    _createNbaGameCard: function (game) {
      var league = "nba";
      game = game || {};
      var status = game.status || {};
      var linescore = game.linescore || {};
      var state = String(status.abstractGameState || "").toLowerCase();
      var detailed = status.detailedState || "";

      var isPreview = state === "preview";
      var isFinal = state === "final";
      var isLive = state === "live";

      var showVals = !isPreview;

      var statusText = "";
      if (isPreview) {
        statusText = this._formatStartTime(game.gameDate);
      } else if (isFinal) {
        statusText = detailed || "Final";
      } else if (isLive) {
        var ord = this._ordinal(linescore.currentPeriod);
        var clock = linescore.currentPeriodTimeRemaining;
        var specialStatus = this._resolveNbaSpecialLiveStatus({
          clock: clock,
          detailed: detailed
        });
        if (specialStatus) {
          statusText = specialStatus;
        } else {
          var parts = [];
          if (ord) parts.push(ord);
          if (clock) parts.push(clock);
          statusText = parts.join(" ") || detailed || "Live";
        }
      } else {
        statusText = detailed || "";
      }

      var cardClasses = [];
      if (isFinal) cardClasses.push("is-final");
      else if (isLive) cardClasses.push("is-live");
      else if (isPreview) cardClasses.push("is-preview");

      var teams = game.teams || {};
      var pair = [teams.away || {}, teams.home || {}];
      var scores = [this._firstNumber(pair[0].score), this._firstNumber(pair[1].score)];

      var rows = [];
      for (var idx = 0; idx < pair.length; idx++) {
        var abbr = this._abbrForTeam(pair[idx].team || {}, league);
        var highlight = this._isHighlighted(abbr);
        var totalScore = scores[idx];
        var otherScore = scores[1 - idx];

        var isLoser = false;
        if (isFinal && totalScore != null && otherScore != null && totalScore !== otherScore) {
          isLoser = totalScore < otherScore;
        }

        rows.push({
          type: (idx === 0) ? "away" : "home",
          abbr: abbr,
          logoAbbr: abbr,
          highlight: highlight,
          isLoser: isLoser,
          metrics: [],
          total: totalScore,
          totalPlaceholder: "—"
        });
      }

      if (!showVals && this._rowsContainValues(rows)) showVals = true;

      return this._createScoreboardCard({
        league: league,
        live: isLive,
        showValues: showVals,
        statusText: statusText,
        metricLabels: [],
        rows: rows,
        cardClasses: cardClasses
      });
    },

    _compactMeridiem: function (timeText) {
      return (timeText || "").replace(/\s+([AP]M)$/i, "$1");
    },

    _setScoreboardStatusText: function (statusEl, statusText, league) {
      var text = statusText || "";
      var match = text.match(/^(.*?\d(?::\d{2})?)\s*([AP]M)$/i);
      if (!match) {
        statusEl.textContent = text;
        return;
      }

      statusEl.textContent = match[1];
      var meridiemEl = document.createElement("span");
      meridiemEl.className = "scoreboard-status-meridiem";
      meridiemEl.textContent = match[2].toUpperCase();
      statusEl.appendChild(meridiemEl);
    },

    _formatStartTime: function (isoDate) {
      if (!isoDate) return "";
      try {
        var date = new Date(isoDate);
        if (isNaN(date.getTime())) return "";
        var tz = this.config.timeZone || "America/Chicago";
        var timeText = date.toLocaleTimeString("en-US", {
          timeZone: tz,
          hour12: true,
          hour: "numeric",
          minute: "2-digit"
        });
        var gameDate = this._formatDateIsoForTimeZone(date, tz);
        var today = this._todayIsoInTimeZone();
        if (gameDate && today && gameDate !== today) {
          var weekday = date.toLocaleDateString("en-US", {
            timeZone: tz,
            weekday: "short"
          });
          if (weekday) return weekday + " " + timeText;
        }
        return timeText;
      } catch (e) {
        return "";
      }
    },

    _formatWorldCupStartTime: function (isoDate) {
      if (!isoDate) return "";
      try {
        var date = new Date(isoDate);
        if (isNaN(date.getTime())) return "";
        var tz = this.config.timeZone || "America/Chicago";
        var parts = date.toLocaleTimeString("en-US", {
          timeZone: tz,
          hour12: true,
          hour: "numeric",
          minute: "2-digit"
        }).split(":");
        var compactTime = date.toLocaleTimeString("en-US", {
          timeZone: tz,
          hour12: true,
          hour: "numeric"
        });
        var timeText = (parts.length > 1 && parts[1].indexOf("00") !== 0)
          ? date.toLocaleTimeString("en-US", {
            timeZone: tz,
            hour12: true,
            hour: "numeric",
            minute: "2-digit"
          })
          : compactTime;
        timeText = this._compactMeridiem(timeText);
        var gameDate = this._formatDateIsoForTimeZone(date, tz);
        var today = this._todayIsoInTimeZone();
        if (gameDate && today && gameDate !== today) {
          var weekday = date.toLocaleDateString("en-US", {
            timeZone: tz,
            weekday: "short"
          });
          if (weekday) return weekday + " " + timeText;
        }
        return timeText;
      } catch (e) {
        return "";
      }
    },

    _formatDateIsoForTimeZone: function (date, timeZone) {
      if (!(date instanceof Date) || isNaN(date.getTime())) return "";
      try {
        return date.toLocaleDateString("en-CA", {
          timeZone: timeZone || this.config.timeZone || "America/Chicago"
        });
      } catch (e) {
        return "";
      }
    },

    _formatTimeOnly: function (isoDate) {
      if (!isoDate) return "";
      try {
        var date = new Date(isoDate);
        if (isNaN(date.getTime())) return "";
        return date.toLocaleTimeString("en-US", {
          timeZone: this.config.timeZone || "America/Chicago",
          hour12: true,
          hour: "numeric",
          minute: "2-digit"
        });
      } catch (e) {
        return "";
      }
    },

    _formatNflStartTime: function (isoDate) {
      var timeText = this._formatStartTime(isoDate);
      if (!isoDate) return timeText;
      try {
        var date = new Date(isoDate);
        if (isNaN(date.getTime())) return timeText;
        var tz = this.config.timeZone || "America/Chicago";
        if (this._formatDateIsoForTimeZone(date, tz) !== this._todayIsoInTimeZone()) return timeText;
        var weekday = date.toLocaleDateString("en-US", {
          timeZone: tz,
          weekday: "short"
        });
        if (!weekday) return timeText;
        if (/^sun/i.test(weekday)) return timeText;
        timeText = this._formatTimeOnly(isoDate);
        if (!timeText) return weekday;
        return timeText;
      } catch (e) {
        return timeText;
      }
    },

    // ESPN reports the poll/CFP rank as curatedRank.current; 99 means unranked.
    _collegeRank: function (competitor) {
      var rank = competitor && competitor.curatedRank && Number(competitor.curatedRank.current);
      return (isFinite(rank) && rank >= 1 && rank <= 25) ? rank : null;
    },

    _formatNflRecord: function (competitor) {
      if (!competitor) return null;

      var summary = null;
      var records = competitor.records;

      if (Array.isArray(records)) {
        for (var i = 0; i < records.length; i++) {
          var record = records[i] || {};
          var candidate = record.summary || record.displayValue || record.overall || null;
          var recordType = (record.type || record.name || "").toLowerCase();
          var isOverall = recordType === "total" || recordType === "overall";

          if (candidate && (isOverall || summary == null)) {
            summary = candidate;
            if (isOverall) break;
          }
        }
      }

      if (!summary && competitor.record) summary = competitor.record;
      if (!summary && competitor.team && competitor.team.record) summary = competitor.team.record;

      if (!summary) return null;

      var match = String(summary).match(/(\d+)\s*-\s*(\d+)(?:\s*-\s*(\d+))?/);
      if (!match) return null;

      var wins = match[1];
      var losses = match[2];
      var ties = match[3];

      var parts = [wins, losses];
      if (ties && ties !== "0") parts.push(ties);

      return "(" + parts.join("-") + ")";
    },

    _resolveNflSpecialLiveStatus: function (details) {
      details = details || {};
      var clock = this._normalizeStatusString(details.clock);
      var detailed = this._normalizeStatusString(details.detailed);

      if (!clock && !detailed) return null;

      if (clock.indexOf("halftime") !== -1 || detailed.indexOf("halftime") !== -1) {
        return "Halftime";
      }

      if (clock.indexOf("end of 1st") !== -1 || detailed.indexOf("end of 1st") !== -1) {
        return "End of 1st";
      }

      return null;
    },

    _resolveNbaSpecialLiveStatus: function (details) {
      details = details || {};
      var clock = this._normalizeStatusString(details.clock);
      var detailed = this._normalizeStatusString(details.detailed);

      if (!clock && !detailed) return null;

      if (clock.indexOf("halftime") !== -1 || detailed.indexOf("halftime") !== -1) {
        return "Halftime";
      }

      if (clock.indexOf("end of 1st") !== -1 || detailed.indexOf("end of 1st") !== -1) {
        return "End of 1st";
      }

      if (clock.indexOf("end of 3rd") !== -1 || detailed.indexOf("end of 3rd") !== -1) {
        return "End of 3rd";
      }

      return null;
    },

    _normalizeStatusString: function (value) {
      if (value == null) return "";
      return String(value).trim().toLowerCase();
    },

    _ordinal: function (period) {
      var n = parseInt(period, 10);
      if (!Number.isFinite(n) || n <= 0) return "";
      if (n === 1) return "Q1";
      if (n === 2) return "Q2";
      if (n === 3) return "Q3";
      if (n === 4) return "Q4";
      if (n === 5) return "OT";
      return (n - 4) + "OT";
    },

    _abbrForTeam: function (team, league) {
      if (!team) return "";
      var abbr = "";
      var name = team.name || team.teamName || "";
      league = (league || this._getLeague() || "").toLowerCase();

      if (league === "mlb") {
        var teamId = parseInt(team.id, 10);
        var mlbCountryName = String(
          team.shortDisplayName
          || team.displayName
          || team.teamName
          || team.name
          || team.clubName
          || ""
        ).trim().toLowerCase();
        var allStarAbbr = MLB_ALL_STAR_ABBREVIATIONS_BY_NAME[mlbCountryName] || "";
        var intlCountryAbbr = MLB_INTERNATIONAL_ABBREVIATIONS_BY_COUNTRY_NAME[mlbCountryName] || "";
        var intlAbbr = Number.isFinite(teamId)
          ? MLB_INTERNATIONAL_ABBREVIATIONS_BY_TEAM_ID[teamId]
          : "";
        abbr = allStarAbbr
          || intlAbbr
          || intlCountryAbbr
          || MLB_ABBREVIATIONS[name]
          || team.abbreviation
          || team.teamAbbreviation
          || team.triCode
          || team.shortName
          || team.fileCode
          || team.clubName
          || team.teamCode
          || this._deriveMlbFallbackAbbreviation(team)
          || "";
      } else if (league === "nhl") {
        abbr = team.teamAbbreviation || team.abbreviation || team.triCode || team.shortName || name;
      } else if (league === "olympic_mhockey" || league === "olympic_whockey" || league === "worldcup") {
        var olympicName = String(
          team.shortDisplayName ||
          team.displayName ||
          team.name ||
          team.teamName ||
          ""
        ).trim().toLowerCase();
        abbr = OLYMPIC_COUNTRY_ABBREVIATIONS[olympicName]
          || team.teamAbbreviation
          || team.abbreviation
          || team.triCode
          || team.shortName
          || name;
      } else if (league === "mls") {
        abbr = team.abbreviation || team.teamAbbreviation || team.triCode || team.shortDisplayName || name;
      } else if (league === "nfl") {
        abbr = team.abbreviation || team.teamAbbreviation || team.shortDisplayName || team.nickname || name;
      } else if (this._isCollegeFootballLeague(league)) {
        abbr = team.abbreviation || team.teamAbbreviation || team.shortDisplayName || team.location || name;
      } else if (league === "nba") {
        abbr = NBA_ABBREVIATION_OVERRIDES[name] || team.abbreviation || team.teamAbbreviation || team.shortDisplayName || team.nickname || name;
        // Check if the abbreviation itself needs to be overridden (e.g., UTAH -> UTA)
        if (abbr && NBA_ABBREVIATION_OVERRIDES[abbr]) {
          abbr = NBA_ABBREVIATION_OVERRIDES[abbr];
        }
      }

      if (!abbr && typeof team.abbreviation === "string") abbr = team.abbreviation;
      return (abbr || "").toString().toUpperCase();
    },

    _deriveMlbFallbackAbbreviation: function (team) {
      if (!team) return "";

      var candidates = [
        team.shortDisplayName,
        team.displayName,
        team.teamName,
        team.name,
        team.locationName,
        team.clubName,
        team.franchiseName
      ];

      for (var i = 0; i < candidates.length; i++) {
        var candidate = candidates[i];
        if (typeof candidate !== "string") continue;
        var abbr = this._deriveAbbreviationFromTeamName(candidate);
        if (abbr) return abbr;
      }

      return "";
    },

    _mlbLogoAbbrForTeam: function (team, fallbackAbbr) {
      var teamId = parseInt(team && team.id, 10);
      if (Number.isFinite(teamId)) {
        var intlLogoFile = MLB_INTERNATIONAL_LOGO_FILES_BY_TEAM_ID[teamId];
        if (intlLogoFile) return intlLogoFile;
      }
      return fallbackAbbr;
    },

    _deriveAbbreviationFromTeamName: function (name) {
      if (typeof name !== "string") return "";
      var cleaned = name.trim();
      if (!cleaned) return "";

      var words = cleaned
        .replace(/[^A-Za-z0-9 ]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .split(" ");

      if (!words.length) return "";

      if (words.length >= 3 && words[0].toLowerCase() === "university" && words[1].toLowerCase() === "of") {
        return ("U" + words[2].charAt(0)).toUpperCase();
      }

      var letters = "";
      for (var i = 0; i < words.length; i++) {
        var lower = words[i].toLowerCase();
        if (!MLB_ABBREVIATION_STOP_WORDS[lower]) {
          letters += words[i].charAt(0);
        }
      }

      if (letters.length >= 2) return letters.substring(0, 4).toUpperCase();
      if (words.length >= 2) return (words[0].charAt(0) + words[1].charAt(0)).toUpperCase();

      return words[0].substring(0, 4).toUpperCase();
    },

    _isHighlighted: function (abbr) {
      var h = this._getHighlightedTeamsConfig();

      // Backwards compatibility for legacy `highlightedTeams`
      if ((h == null || (Array.isArray(h) && h.length === 0)) && this.config.highlightedTeams != null) {
        h = this.config.highlightedTeams;
      }

      if (Array.isArray(h)) {
        var upper = String(abbr || "").toUpperCase();
        for (var i = 0; i < h.length; i++) {
          if (String(h[i] || "").toUpperCase() === upper) return true;
        }
        return false;
      }

      if (typeof h === "string") {
        return String(h).toUpperCase() === String(abbr || "").toUpperCase();
      }

      return false;
    },

    // ----------------- PLAYOFF BRACKET SCREENS -----------------

    _playoffBracketLib: function () {
      return (typeof window !== "undefined" && window.MmmScoresPlayoffBracket) ? window.MmmScoresPlayoffBracket : null;
    },

    _playoffSportForLeague: function (league) {
      return String(league || "").replace(/_playoffs$/, "");
    },

    // Logos are not bundled. The node helper serves /<module name>/logo/<folder>/<file>
    // (downloading from the shared logo repository on first use, then caching it on
    // disk), so every logo is addressed by repository folder + file name.
    _logoUrl: function (folder, file) {
      var aliases = LOGO_FILE_ALIASES[folder];
      var name = String(file || "").trim();
      if (aliases && aliases[name.toUpperCase()]) name = aliases[name.toUpperCase()];
      // The version suffix keeps browsers away from anything cached for these URLs
      // by older releases, which sent "not found" pages marked cacheable for a day.
      var url = (this.name || "MMM-Scores") + "/logo/" + folder + "/" + encodeURIComponent(name) + ".png?v=" + LOGO_URL_VERSION;
      // A logo that only loaded after a retry keeps using the URL that worked.
      return (this._logoRetryUrls && this._logoRetryUrls[url]) || url;
    },

    // Diagnostics for logos that load in the page but then disappear: each
    // problem is reported once per URL to the node helper, which writes it to
    // the MagicMirror log (pm2 logs). A failed image is re-requested so the
    // report carries the HTTP status and content type the browser received.
    _watchLogo: function (img, fallbackUrl) {
      // A missing college crest is common. Use the feed instead of scheduling
      // a hosted retry that would overwrite the fallback or cache it as primary.
      if (fallbackUrl) {
        img.onerror = function () {
          if (fallbackUrl) {
            img.src = fallbackUrl;
            fallbackUrl = null;
          } else {
            img.classList.add("logo-missing");
            img.style.visibility = "hidden";
          }
        };
        return;
      }
      if (!img || typeof img.addEventListener !== "function") return;
      var self = this;
      img.addEventListener("error", function () {
        var src = img.currentSrc || img.src || "";
        // Only our own hosted logos are retried; feed crests have their own fallback.
        var hosted = src.indexOf("/logo/") !== -1;
        if (hosted && !img.getAttribute("data-logo-retry")) {
          var timing = self._logoTimingDetail(src);
          var retrySrc = src.split("?")[0] + "?r=" + Date.now();
          img.setAttribute("data-logo-retry", self._relativeLogoUrl(src));
          self._reportLogo("failed", src.split("?")[0], timing + "; retrying with a fresh URL");
          // The element's own onerror (which hides the logo) runs after this
          // listener, so undo it once it has run, then load the fresh URL.
          setTimeout(function () {
            img.classList.remove("logo-missing");
            img.style.display = "";
            img.src = retrySrc;
          }, 0);
          return;
        }
        if (!src || typeof fetch !== "function") {
          self._reportLogo("retry-failed", src, "no further detail");
          return;
        }
        var timing2 = self._logoTimingDetail(src);
        fetch(src, { cache: "no-store" }).then(function (res) {
          return res.blob().then(function (blob) {
            var head = "refetch HTTP " + res.status + ", " + (res.headers.get("content-type") || "no content-type") + ", " + blob.size + " bytes";
            if (typeof createImageBitmap !== "function") return head + ", decode test unavailable";
            return createImageBitmap(blob).then(function (bmp) {
              return head + ", decodes fine (" + bmp.width + "x" + bmp.height + ")";
            }, function (e) {
              return head + ", DECODE FAILED: " + (e && e.message ? e.message : e);
            });
          });
        }).then(function (detail) {
          self._reportLogo("retry-failed", src.split("?")[0], timing2 + "; " + detail);
        }).catch(function (e) {
          self._reportLogo("retry-failed", src.split("?")[0], timing2 + "; refetch error: " + (e && e.message ? e.message : e));
        });
      });
      img.addEventListener("load", function () {
        var retriedFrom = img.getAttribute("data-logo-retry");
        if (retriedFrom) {
          // Later redraws go straight to the URL that worked.
          self._logoRetryUrls = self._logoRetryUrls || {};
          self._logoRetryUrls[retriedFrom] = self._relativeLogoUrl(img.currentSrc || img.src || "");
          self._reportLogo("recovered", "", "logos load after retrying with a fresh URL, e.g. " + (img.currentSrc || img.src || ""));
        }
        setTimeout(function () {
          if (!img.isConnected || typeof window === "undefined" || !window.getComputedStyle) return;
          var src = img.currentSrc || img.src || "";
          var style = window.getComputedStyle(img);
          var rect = img.getBoundingClientRect();
          var why = [];
          if (style.display === "none") why.push("display:none");
          if (style.visibility === "hidden") why.push("visibility:hidden");
          if (parseFloat(style.opacity) === 0) why.push("opacity:0");
          if (!rect.width || !rect.height) why.push("rendered " + rect.width + "x" + rect.height);
          if (img.classList.contains("logo-missing")) why.push("marked logo-missing");
          if (why.length) self._reportLogo("hidden", src, why.join(", ") + "; natural " + img.naturalWidth + "x" + img.naturalHeight);
          else self._reportLogo("ok", "", "first logo displayed: " + src);
        }, 1500);
      });
    },

    // What the browser's own request for an image got, from Resource Timing.
    _logoTimingDetail: function (src) {
      try {
        if (typeof performance === "undefined" || !performance.getEntriesByName) return "no timing";
        var entries = performance.getEntriesByName(src);
        if (!entries || !entries.length) return "no network entry (request never made or blocked)";
        var e = entries[entries.length - 1];
        var parts = [];
        if (typeof e.responseStatus === "number" && e.responseStatus) parts.push("img request HTTP " + e.responseStatus);
        parts.push((e.transferSize === 0 && e.decodedBodySize > 0) ? "served from browser cache" : "transfer " + e.transferSize + " bytes");
        parts.push("body " + e.encodedBodySize + "/" + e.decodedBodySize + " bytes");
        parts.push(Math.round(e.duration) + "ms");
        return parts.join(", ");
      } catch (err) {
        return "timing error";
      }
    },

    _relativeLogoUrl: function (url) {
      var i = String(url || "").indexOf((this.name || "MMM-Scores") + "/logo/");
      return i === -1 ? String(url || "") : String(url).slice(i);
    },

    _reportLogo: function (kind, src, detail) {
      if (!this._logoReports) this._logoReports = {};
      var key = kind + " " + src;
      if (this._logoReports[key]) return;
      this._logoReports[key] = true;
      this.sendSocketNotification("LOGO_DIAGNOSTIC", {
        kind: kind,
        src: src,
        detail: detail,
        league: this._getLeague(),
        page: (typeof location !== "undefined") ? location.href : ""
      });
    },

    _mlsLogoFile: function (abbr) {
      var mlsAbbr = String(abbr || "").trim().toUpperCase();
      return MLS_LOGO_FILE_ALIASES[mlsAbbr] || mlsAbbr;
    },

    _playoffFallbackLogoUrl: function (sport, code, bracket) {
      return sport === "ncaafbs" && code && bracket && bracket.logos && bracket.logos[code];
    },

    _playoffLogoUrl: function (sport, code) {
      if (!code) return null;
      if (sport === "ncaafbs") return this._logoUrl("ncaa", String(code).toUpperCase());
      if (sport === "mls") return this._logoUrl("mls", this._mlsLogoFile(code));
      var folder = (sport === "nhl" || sport === "nba") ? sport : "mlb";
      return this._logoUrl(folder, String(code).toUpperCase());
    },

    _playoffTeamName: function (bracket, code) {
      if (!code) return "";
      var names = (bracket && bracket.names) || {};
      return names[code] || code;
    },

    _playoffSeedLabel: function (bracket, code) {
      if (!code || !bracket || !bracket.seeds) return null;
      var seed = bracket.seeds[code];
      return (seed == null || seed === "") ? null : String(seed);
    },

    // Most MagicMirror regions size to their content, and the bracket's slots are
    // absolutely positioned, so the screen needs an explicit width: 3 NFL
    // scoreboard cells side by side (with the grid gaps between them), capped by a fixed-length maxWidth and the viewport.
    // (A percentage maxWidth has nothing to resolve against in those regions.)
    _playoffScreenWidthCss: function () {
      var widths = ["calc((var(--scoreboard-card-width-base-compact) * " + PLAYOFF_WIDTH_IN_NFL_CELLS +
        " + var(--matrix-gap-base) * " + (PLAYOFF_WIDTH_IN_NFL_CELLS - 1) + ") * var(--box-scale))"];
      var cap = this._toCssSize(this.config.maxWidth, "800px");
      if (!/%$/.test(cap)) widths.push(cap);
      widths.push("100vw");
      return "min(" + widths.join(", ") + ")";
    },

    _buildPlayoffScreen: function (league) {
      var sport = this._playoffSportForLeague(league);
      var wrapper = document.createElement("div");
      wrapper.className = "playoff-screen playoff-screen-" + sport;
      // playoff-bracket.css derives the bracket's row height from this width.
      wrapper.style.setProperty("--playoff-width", this._playoffScreenWidthCss());
      wrapper.style.width = "var(--playoff-width)";

      var data = this.currentExtras && this.currentExtras.playoffs;
      var Lib = this._playoffBracketLib();

      if (!data || !Array.isArray(data.series) || !Lib) {
        var noData = document.createElement("div");
        noData.className = "playoff-no-data";
        noData.innerText = "No postseason data";
        wrapper.appendChild(noData);
        return wrapper;
      }

      var view;
      try {
        view = Lib.buildPlayoffView(sport, data);
      } catch (e) {
        console.error("MMM-Scores: playoff bracket build error", e);
        var errEl = document.createElement("div");
        errEl.className = "playoff-no-data";
        errEl.innerText = "No postseason data";
        wrapper.appendChild(errEl);
        return wrapper;
      }

      wrapper.appendChild(this._buildPlayoffBracket(Lib, sport, view.bracket));
      wrapper.appendChild(this._buildPlayoffSeriesList(Lib, sport, view));

      return wrapper;
    },

    // Row-height (row_h) unit constant shared with playoff-bracket-shared.js's
    // geometry helpers (spec §7.2): the column-label strip is ~0.8 row_h tall.
    // The bracket ends at its lowest slot so the series title sits right below.
    _PLAYOFF_LABEL_UNITS: 0.8,

    _buildPlayoffBracket: function (Lib, sport, bracket) {
      var isMlb = sport === "mlb" || sport === "ncaafbs"; // both are 12-team, bye-based brackets
      var colTops, bodyHeightUnits;

      if (isMlb) {
        var t = Lib.mlbColumnTopsUnits();
        colTops = [t.WC, t.DS, t.LCS, t.WS, t.LCS, t.DS, t.WC];
        bodyHeightUnits = t.bodyHeightUnits;
      } else {
        var p = Lib.pairsColumnTopsUnits();
        colTops = [p.rounds[0], p.rounds[1], p.rounds[2], p.rounds[2], p.rounds[2], p.rounds[1], p.rounds[0]];
        bodyHeightUnits = p.bodyHeightUnits;
      }

      var labelUnits = this._PLAYOFF_LABEL_UNITS;
      var totalUnits = labelUnits + bodyHeightUnits;

      var container = document.createElement("div");
      container.className = "playoff-bracket";
      container.style.height = "calc(var(--row-h) * " + totalUnits + ")";

      var inner = document.createElement("div");
      inner.className = "playoff-bracket-inner";

      var columnsWrap = document.createElement("div");
      columnsWrap.className = "playoff-bracket-columns";
      for (var i = 0; i < 7; i++) {
        columnsWrap.appendChild(this._buildPlayoffColumn(bracket, sport, bracket.columnLabels[i], bracket.columns[i], colTops[i], labelUnits, bodyHeightUnits));
      }
      inner.appendChild(columnsWrap);

      inner.appendChild(this._buildPlayoffConnectors(colTops, labelUnits));

      var leftMarker = this._buildPlayoffMarker(sport, bracket.leftLogo, bracket.leftLabel, 2, colTops[2][0], labelUnits, 1.1, "left");
      if (leftMarker) inner.appendChild(leftMarker);
      var rightMarker = this._buildPlayoffMarker(sport, bracket.rightLogo, bracket.rightLabel, 4, colTops[4][0], labelUnits, 1.1, "right");
      if (rightMarker) inner.appendChild(rightMarker);

      if (bracket.champion) {
        var champMarker = this._buildPlayoffMarker(sport, bracket.champion, null, 3, colTops[3][0], labelUnits, 1.2, "champion", bracket);
        if (champMarker) inner.appendChild(champMarker);
      }

      container.appendChild(inner);
      return container;
    },

    _buildPlayoffColumn: function (bracket, sport, label, slots, tops, labelUnits, bodyHeightUnits) {
      var col = document.createElement("div");
      col.className = "playoff-col";

      var labelEl = document.createElement("div");
      labelEl.className = "playoff-col-label";
      labelEl.innerText = label;
      labelEl.style.height = "calc(var(--row-h) * " + labelUnits + ")";
      col.appendChild(labelEl);

      var body = document.createElement("div");
      body.className = "playoff-col-body";
      body.style.height = "calc(var(--row-h) * " + bodyHeightUnits + ")";

      slots.forEach(function (slot, i) {
        body.appendChild(this._buildPlayoffSlot(bracket, sport, slot, tops[i]));
      }, this);

      col.appendChild(body);
      return col;
    },

    _buildPlayoffSlot: function (bracket, sport, slot, topUnits) {
      var box = document.createElement("div");
      box.className = "playoff-slot";
      box.style.top = "calc(var(--row-h) * " + topUnits + ")";
      box.style.height = "calc(var(--row-h) * 2)";

      var showScores = sport !== "ncaafbs" && !!slot.series;
      var decided = !!slot.winner;
      var live = showScores && !!slot.series.live;

      box.appendChild(this._buildPlayoffSlotRow(
        bracket, sport, slot.teams[0], showScores ? slot.wins[0] : null, decided && slot.winner !== slot.teams[0], live
      ));

      var divider = document.createElement("div");
      divider.className = "playoff-slot-divider";
      box.appendChild(divider);

      box.appendChild(this._buildPlayoffSlotRow(
        bracket, sport, slot.teams[1], showScores ? slot.wins[1] : null, decided && slot.winner !== slot.teams[1], live
      ));

      return box;
    },

    _buildPlayoffSlotRow: function (bracket, sport, code, wins, dimmed, live) {
      var row = document.createElement("div");
      row.className = "playoff-slot-row";
      if (dimmed) row.classList.add("playoff-dim");

      if (!code) {
        var tbd = document.createElement("div");
        tbd.className = "playoff-tbd";
        tbd.innerText = "TBD";
        row.appendChild(tbd);
        return row;
      }

      var seed = this._playoffSeedLabel(bracket, code);
      if (seed != null) {
        var seedEl = document.createElement("span");
        seedEl.className = "playoff-seed";
        seedEl.innerText = "(" + seed + ")";
        row.appendChild(seedEl);
      }

      var logoUrl = this._playoffLogoUrl(sport, code);
      if (logoUrl) {
        var img = document.createElement("img");
        img.className = "playoff-slot-logo";
        this._watchLogo(img, this._playoffFallbackLogoUrl(sport, code, bracket));
        img.src = logoUrl;
        if (dimmed) img.classList.add("playoff-dim-logo");
        row.appendChild(img);
      } else {
        var codeEl = document.createElement("span");
        codeEl.className = "playoff-slot-code";
        codeEl.innerText = code;
        row.appendChild(codeEl);
      }

      if (wins != null) {
        var winsEl = document.createElement("span");
        winsEl.className = "playoff-slot-wins";
        if (live) winsEl.classList.add("playoff-live");
        winsEl.innerText = wins;
        row.appendChild(winsEl);
      }

      return row;
    },

    // Side/champion markers sit above a column's innermost slot (spec §7.2):
    // size = min(row_h*multiplier, slot_top), y = max(0, slot_top - size - row_h*0.4).
    _buildPlayoffMarker: function (sport, logoCode, labelText, colIndex, slotTopUnits, labelUnits, sizeMultiplier, cssClass, bracket) {
      var sizeUnits = Math.min(sizeMultiplier, slotTopUnits);
      if (sizeUnits <= 0.05) return null;
      var yUnits = Math.max(0, slotTopUnits - sizeUnits - 0.4);

      var marker = document.createElement("div");
      marker.className = "playoff-marker playoff-marker-" + cssClass;
      marker.style.left = "calc(100% / 7 * " + colIndex + ")";
      marker.style.width = "calc(100% / 7)";
      marker.style.top = "calc(var(--row-h) * " + (labelUnits + yUnits) + ")";
      marker.style.height = "calc(var(--row-h) * " + sizeUnits + ")";

      if (logoCode) {
        var img = document.createElement("img");
        img.className = "playoff-marker-logo";
        this._watchLogo(img, this._playoffFallbackLogoUrl(sport, logoCode, bracket));
        img.src = this._playoffLogoUrl(sport, logoCode);
        marker.appendChild(img);
      } else if (labelText) {
        var span = document.createElement("div");
        span.className = "playoff-marker-label";
        span.innerText = labelText;
        marker.appendChild(span);
      } else {
        return null;
      }

      return marker;
    },

    // Draws the thin lines joining each slot to the slot its winner advances
    // to (spec §7.2 "Connectors"), as plain positioned <div> bars rather than
    // SVG: horizontal position is a percentage (columns are equal-width), and
    // vertical position uses the same row_h-unit system as the slot boxes
    // (offset by `labelUnits` since this overlay sits directly in
    // `.playoff-bracket-inner`, outside any column's own label-offset body).
    _buildPlayoffConnectors: function (colTops, labelUnits) {
      var wrap = document.createElement("div");
      wrap.className = "playoff-connectors";

      // Columns sit flush against each other (no grid gap - see .playoff-col
      // in playoff-bracket.css); the only visible "gap" is the inset each
      // slot box keeps from its own column edge (--playoff-slot-inset), on
      // both sides of the shared column boundary. Connector bars are drawn
      // to span exactly that inset-to-inset gap around the boundary.
      var INSET = "var(--playoff-slot-inset)";

      function boundaryPercent(i) { return (i / 7) * 100; }
      function unitY(u) { return labelUnits + u; }

      function addHBar(leftCss, widthCss, yUnits) {
        var bar = document.createElement("div");
        bar.className = "playoff-connector playoff-connector-h";
        bar.style.left = leftCss;
        bar.style.width = widthCss;
        bar.style.top = "calc(var(--row-h) * " + yUnits + ")";
        wrap.appendChild(bar);
      }

      function addVBar(xCss, yUnitsA, yUnitsB) {
        var bar = document.createElement("div");
        bar.className = "playoff-connector playoff-connector-v";
        bar.style.left = xCss;
        bar.style.top = "calc(var(--row-h) * " + Math.min(yUnitsA, yUnitsB) + ")";
        bar.style.height = "calc(var(--row-h) * " + Math.abs(yUnitsB - yUnitsA) + ")";
        wrap.appendChild(bar);
      }

      function connect(srcIdx, dstIdx) {
        var srcTops = colTops[srcIdx], dstTops = colTops[dstIdx];
        var leftToRight = srcIdx < dstIdx;
        var b = boundaryPercent(Math.min(srcIdx, dstIdx) + 1);
        var bExact = b + "%";
        var bMinus = "calc(" + b + "% - " + INSET + ")";

        if (srcTops.length === dstTops.length) {
          // One feeder per target: a single straight line across the gap.
          for (var k = 0; k < srcTops.length; k++) {
            addHBar(bMinus, "calc(" + INSET + " * 2)", unitY(srcTops[k] + 1));
          }
        } else if (srcTops.length === dstTops.length * 2) {
          // Two feeders merge into one target: elbow via a vertical bar
          // exactly on the column boundary.
          var feederOuterEdge = leftToRight ? bMinus : bExact;
          var targetOuterEdge = leftToRight ? bExact : bMinus;
          for (var j = 0; j < dstTops.length; j++) {
            var yA = unitY(srcTops[2 * j] + 1);
            var yB = unitY(srcTops[2 * j + 1] + 1);
            var yTarget = unitY(dstTops[j] + 1);
            addHBar(feederOuterEdge, INSET, yA);
            addHBar(feederOuterEdge, INSET, yB);
            addVBar(bExact, yA, yB);
            addHBar(targetOuterEdge, INSET, yTarget);
          }
        }
      }

      connect(0, 1); connect(1, 2); connect(2, 3);
      connect(6, 5); connect(5, 4); connect(4, 3);

      return wrap;
    },

    // The series list under the bracket: one scoreboard card per series, built
    // with the same _createScoreboardCard the score screens use so the two
    // read as one design (status line on top, logo / seed / abbreviation and
    // a big right-aligned number per team, loser dimmed, live in gold).
    _buildPlayoffSeriesList: function (Lib, sport, view) {
      var container = document.createElement("div");
      container.className = "playoff-series-list";

      var heading = document.createElement("div");
      heading.className = "playoff-series-heading";
      heading.innerText = view.heading;
      container.appendChild(heading);

      var tz = (this.config && this.config.timeZone) || "America/Chicago";
      var bracket = view.bracket;

      var grid = document.createElement("div");
      grid.className = "playoff-series-grid";
      view.seriesList.forEach(function (slot) {
        grid.appendChild(this._buildPlayoffSeriesCard(Lib, sport, bracket, slot, tz));
      }, this);
      container.appendChild(grid);

      return container;
    },

    _buildPlayoffSeriesCard: function (Lib, sport, bracket, slot, tz) {
      var series = slot.series;
      var decided = !!slot.winner;
      var live = !!(series && series.live);
      var status = Lib.seriesStatus(series, bracket.names, tz);

      var cardClasses = ["playoff-series-card"];
      if (live) cardClasses.push("is-live");
      else if (decided) cardClasses.push("is-final");
      else if (!series || status.cls === "dim") cardClasses.push("is-preview");

      var rows = [];
      for (var i = 0; i < 2; i++) {
        var code = slot.teams[i];
        var wins = series ? slot.wins[i] : null;
        rows.push({
          type: i === 0 ? "away" : "home",
          abbr: code || "TBD",
          logoUrl: code ? this._playoffLogoUrl(sport, code) : null,
          fallbackLogoUrl: this._playoffFallbackLogoUrl(sport, code, bracket),
          noAbbrLogo: true,
          rank: this._playoffSeedLabel(bracket, code),
          isLoser: decided && !!code && slot.winner !== code,
          total: wins
        });
      }

      return this._createScoreboardCard({
        league: sport + "_playoffs",
        live: live,
        showValues: true,
        statusText: status.text,
        metricLabels: [],
        rows: rows,
        cardClasses: cardClasses
      });
    },

    getLogoUrl: function (abbr) {
      var league = this._getLeague();
      var upper = String(abbr || "").toUpperCase();
      if (league === "nhl") return this._logoUrl("nhl", upper);
      if (league === "olympic_mhockey" || league === "olympic_whockey" || league === "worldcup") return this._logoUrl("oly", upper);
      if (league === "mls") return this._logoUrl("mls", this._mlsLogoFile(abbr));
      if (league === "nfl") return this._logoUrl("nfl", String(abbr || "").toLowerCase());
      if (this._isCollegeFootballLeague(league)) return this._logoUrl("ncaa", upper);
      if (league === "nba") return this._logoUrl("nba", upper);
      var mlbLogoRaw = String(abbr || "").trim();
      var flag = this._wbcFlagCode(mlbLogoRaw);
      if (flag) return this._logoUrl("oly", flag);
      return this._logoUrl("mlb", mlbLogoRaw);
    },

    // The "oly" flag file for a WBC country given as a name ("Chinese Taipei") or
    // a code ("JPN"), or "" for anything else. A code that is also an MLB club's
    // (COL: Colombia / Rockies) stays the club's; Colombia's rows carry its name.
    _wbcFlagCode: function (value) {
      var raw = String(value || "").trim();
      if (!raw) return "";
      var byName = MLB_INTERNATIONAL_ABBREVIATIONS_BY_COUNTRY_NAME[raw.toLowerCase()];
      if (byName) return WBC_FLAG_CODES[byName] || byName;
      var code = raw.toUpperCase();
      if (!WBC_FLAG_CODES[code]) return "";
      for (var team in MLB_ABBREVIATIONS) {
        if (Object.prototype.hasOwnProperty.call(MLB_ABBREVIATIONS, team) && MLB_ABBREVIATIONS[team] === code) return "";
      }
      return WBC_FLAG_CODES[code];
    }
  });
})();

