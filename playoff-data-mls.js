/* playoff-data-mls.js
 *
 * Node-only data module for the MLS Cup Playoffs screen. ESPN has no bracket
 * feed for MLS, so the bracket is rebuilt from two public ESPN endpoints:
 *
 *   - conference standings, which give each club's playoff seed (top 9 per
 *     conference qualify), and
 *   - the usa.1 scoreboard over the playoff window, which gives the matches.
 *
 * Format (2023-): per conference a one-match Wild Card (8 v 9), a best-of-3
 * Round One (1 v 8/9, 4 v 5, 3 v 6, 2 v 7; drawn matches go straight to
 * penalties), then one-match Conference Semifinals and Conference Final,
 * and a one-match MLS Cup.
 *
 * Every round's pairing follows from the seeds and earlier winners, so a
 * match is assigned to a round by who is playing rather than by any round
 * label in the feed. Returns the shared playoff shape:
 *
 *   { season, series: [...], wildcard: [...], names: {...}, seeds: {...} }
 *
 * where single-match rounds carry goals in `wins` (plus `pk` for shootouts)
 * and `best_of: 1`, and Round One carries match wins with `best_of: 3`.
 *
 * The caller injects a `fetchJson(url, options, label)` function.
 */
"use strict";

var STANDINGS_URL = "https://site.api.espn.com/apis/v2/sports/soccer/usa.1/standings";
var SCOREBOARD_URL = "https://site.api.espn.com/apis/site/v2/sports/soccer/usa.1/scoreboard";

// Playoff window, fetched one month at a time: ESPN's usa.1 scoreboard rejects
// a YYYYMMDD-YYYYMMDD range with HTTP 400 but accepts a YYYYMM month. The
// regular season ends in October or November (later in World Cup years) and
// MLS Cup is played in December; October also covers Decision Day, which the
// date fallback uses when events carry no season slug.
var WINDOW_MONTHS = ["10", "11", "12"];

// Round One position by the higher seed: 1 v 8/9 -> 0, 4 v 5 -> 1, 3 v 6 -> 2, 2 v 7 -> 3,
// so semifinals pair positions (0,1) and (2,3) like the NHL/NBA brackets.
var ROUND1_PAIRS = [[1, 8], [4, 5], [3, 6], [2, 7]];

// A day with at least this many matches is treated as a full regular-season
// matchday; playoff days never have more than eight matches.
var FULL_MATCHDAY_MIN = 10;

function resolveSeason(now) {
  now = now || new Date();
  // MLS runs late February to early December; January still belongs to the
  // previous season's playoffs.
  return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
}

function toNumberOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  var num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function teamCode(team) {
  if (!team) return null;
  var abbr = team.abbreviation || team.shortDisplayName || team.displayName;
  return abbr ? String(abbr).trim().toUpperCase() : null;
}

function teamName(team) {
  if (!team) return null;
  return team.shortDisplayName || team.displayName || team.name || null;
}

// ---------------------------------------------------------------------
// Standings -> seeds
// ---------------------------------------------------------------------

function statValue(entry, names) {
  var stats = (entry && Array.isArray(entry.stats)) ? entry.stats : [];
  for (var n = 0; n < names.length; n++) {
    for (var i = 0; i < stats.length; i++) {
      var s = stats[i];
      if (!s) continue;
      if (s.name === names[n] || s.type === names[n] || s.abbreviation === names[n]) {
        var v = toNumberOrNull(s.value != null ? s.value : s.displayValue);
        if (v != null) return v;
      }
    }
  }
  return null;
}

function conferenceKey(group) {
  var text = [group && group.name, group && group.abbreviation, group && group.shortName]
    .filter(Boolean).join(" ").toLowerCase();
  if (/east/.test(text)) return "east";
  if (/west/.test(text)) return "west";
  return null;
}

function collectStandingsGroups(node, out) {
  if (!node || typeof node !== "object") return out;
  if (node.standings && Array.isArray(node.standings.entries)) {
    var conf = conferenceKey(node);
    if (conf) out.push({ conference: conf, entries: node.standings.entries });
  }
  if (Array.isArray(node.children)) {
    node.children.forEach(function (child) { collectStandingsGroups(child, out); });
  }
  return out;
}

// Seeds per conference: ESPN's playoffSeed/rank stat when present,
// otherwise points, then wins, then goal difference.
function seedsFromStandings(payload) {
  var groups = collectStandingsGroups(payload, []);
  var result = { east: {}, west: {}, names: {}, gamesPlayed: 0 };

  groups.forEach(function (group) {
    var rows = group.entries.map(function (entry, index) {
      return {
        code: teamCode(entry && entry.team),
        name: teamName(entry && entry.team),
        seed: statValue(entry, ["playoffSeed", "rank"]),
        points: statValue(entry, ["points"]) || 0,
        wins: statValue(entry, ["wins"]) || 0,
        diff: statValue(entry, ["pointDifferential", "goalDifference"]) || 0,
        played: statValue(entry, ["gamesPlayed"]) || 0,
        index: index
      };
    }).filter(function (row) { return row.code; });

    rows.sort(function (a, b) {
      if (a.seed != null && b.seed != null && a.seed !== b.seed) return a.seed - b.seed;
      if (b.points !== a.points) return b.points - a.points;
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.diff !== a.diff) return b.diff - a.diff;
      return a.index - b.index;
    });

    rows.slice(0, 9).forEach(function (row, i) {
      result[group.conference][row.code] = i + 1;
    });
    rows.forEach(function (row) {
      if (row.name) result.names[row.code] = row.name;
      if (row.played > result.gamesPlayed) result.gamesPlayed = row.played;
    });
  });

  return result;
}

// ---------------------------------------------------------------------
// Scoreboard events -> matches
// ---------------------------------------------------------------------

function eventDateIso(event) {
  var comp = (event && event.competitions && event.competitions[0]) || {};
  return comp.date || (event && event.date) || null;
}

function explicitPhase(event) {
  var season = (event && event.season) || {};
  var comp = (event && event.competitions && event.competitions[0]) || {};
  var slug = String(season.slug || "").toLowerCase();
  if (/post|playoff|mls-cup/.test(slug)) return "post";
  if (/regular/.test(slug)) return "regular";
  if (toNumberOrNull(season.type) === 3) return "post";
  var notes = (Array.isArray(comp.notes) ? comp.notes : []).map(function (n) { return n && n.headline; });
  var text = notes.concat([event && event.name]).filter(Boolean).join(" ").toLowerCase();
  if (/playoff|wild card|round one|semifinal|conference final|mls cup/.test(text)) return "post";
  return null;
}

function matchFromEvent(event) {
  if (!event || typeof event !== "object") return null;
  var comp = (event.competitions && event.competitions[0]) || {};
  var competitors = Array.isArray(comp.competitors) ? comp.competitors : [];
  if (competitors.length < 2) return null;

  var home = null, away = null;
  competitors.forEach(function (c) {
    var side = String((c && c.homeAway) || "").toLowerCase();
    if (side === "home") home = c;
    else if (side === "away") away = c;
  });
  home = home || competitors[0];
  away = away || competitors[1];

  var homeCode = teamCode(home.team), awayCode = teamCode(away.team);
  if (!homeCode || !awayCode) return null;

  var status = comp.status || event.status || {};
  var type = status.type || {};
  var state = String(type.state || "").toLowerCase();
  var detail = String(type.shortDetail || type.detail || type.description || "").toLowerCase();
  if (/postponed|canceled|cancelled/.test(detail)) return null;

  var final = !!type.completed || state === "post";
  var live = !final && state === "in";

  var goals = {}, pk = null, winner = null;
  goals[homeCode] = toNumberOrNull(home.score && typeof home.score === "object" ? home.score.value : home.score);
  goals[awayCode] = toNumberOrNull(away.score && typeof away.score === "object" ? away.score.value : away.score);

  var homePk = toNumberOrNull(home.shootoutScore), awayPk = toNumberOrNull(away.shootoutScore);
  if (homePk != null && awayPk != null) {
    pk = {};
    pk[homeCode] = homePk;
    pk[awayCode] = awayPk;
  }

  if (final) {
    if (home.winner === true) winner = homeCode;
    else if (away.winner === true) winner = awayCode;
    else if (pk && homePk !== awayPk) winner = homePk > awayPk ? homeCode : awayCode;
    else if (goals[homeCode] != null && goals[awayCode] != null && goals[homeCode] !== goals[awayCode]) {
      winner = goals[homeCode] > goals[awayCode] ? homeCode : awayCode;
    }
  }

  return {
    id: String(comp.id || event.id || ""),
    date: eventDateIso(event),
    teams: [homeCode, awayCode],
    goals: goals,
    pk: pk,
    final: final,
    live: live,
    winner: winner,
    phase: explicitPhase(event),
    names: (function () {
      var out = {};
      var hn = teamName(home.team), an = teamName(away.team);
      if (hn) out[homeCode] = hn;
      if (an) out[awayCode] = an;
      return out;
    })()
  };
}

function localDay(iso) {
  return iso ? String(iso).slice(0, 10) : "";
}

// Keeps only playoff matches: explicitly marked post-season, or played after
// the last full regular-season matchday (Decision Day), unless marked regular.
function playoffMatches(matches) {
  var perDay = {};
  matches.forEach(function (m) {
    var day = localDay(m.date);
    if (day) perDay[day] = (perDay[day] || 0) + 1;
  });
  var decisionDay = "";
  Object.keys(perDay).forEach(function (day) {
    if (perDay[day] >= FULL_MATCHDAY_MIN && day > decisionDay) decisionDay = day;
  });

  // Late West Coast kickoffs on Decision Day fall on the next UTC day, so
  // the window opens two days later (the Wild Card comes days after).
  var cutoff = decisionDay ? Date.parse(decisionDay + "T00:00:00Z") + 2 * 24 * 60 * 60 * 1000 : null;

  return matches.filter(function (m) {
    if (m.phase === "post") return true;
    if (m.phase === "regular") return false;
    var t = Date.parse(m.date || "");
    return cutoff != null && Number.isFinite(t) && t >= cutoff;
  });
}

// ---------------------------------------------------------------------
// Bracket assembly
// ---------------------------------------------------------------------

function matchesBetween(matches, a, b) {
  if (!a || !b) return [];
  return matches.filter(function (m) {
    return m.teams.indexOf(a) !== -1 && m.teams.indexOf(b) !== -1;
  }).sort(function (x, y) { return String(x.date).localeCompare(String(y.date)); });
}

function nextScheduled(list) {
  for (var i = 0; i < list.length; i++) {
    if (!list[i].final && !list[i].live) return { match: list[i], number: i + 1 };
  }
  return null;
}

// One-match round: `wins` holds goals so the bracket box shows the score.
function singleMatchSeries(top, bottom, list, meta) {
  var base = {
    round: meta.round,
    conference: meta.conference,
    position: meta.position,
    best_of: 1,
    teams: [top, bottom],
    next_time_tbd: false,
    next_game: null
  };
  var match = list.length ? list[list.length - 1] : null;
  if (!top || !bottom || !match) {
    return Object.assign(base, { wins: {}, winner: null, live: false, next_start: null, projected: true });
  }
  var started = match.final || match.live;
  var wins = {};
  wins[top] = started ? (match.goals[top] || 0) : 0;
  wins[bottom] = started ? (match.goals[bottom] || 0) : 0;
  return Object.assign(base, {
    wins: wins,
    not_started: !started,
    pk: match.pk,
    winner: match.winner,
    live: match.live,
    next_start: (!match.final && !match.live) ? match.date : null
  });
}

// Best-of-3 Round One: `wins` holds match wins; two wins take the series.
function bestOfThreeSeries(top, bottom, list, meta) {
  var base = {
    round: 1,
    conference: meta.conference,
    position: meta.position,
    best_of: 3,
    teams: [top, bottom],
    next_time_tbd: false
  };
  if (!top || !bottom || list.length === 0) {
    return Object.assign(base, { wins: {}, winner: null, live: false, next_start: null, next_game: null, projected: true });
  }
  var wins = {};
  wins[top] = 0;
  wins[bottom] = 0;
  list.forEach(function (m) {
    if (m.final && m.winner && wins[m.winner] != null) wins[m.winner] += 1;
  });
  var winner = wins[top] >= 2 ? top : (wins[bottom] >= 2 ? bottom : null);
  var live = !winner && list.some(function (m) { return m.live; });
  var next = (!winner && !live) ? nextScheduled(list) : null;
  return Object.assign(base, {
    wins: wins,
    winner: winner,
    live: live,
    next_start: next ? next.match.date : null,
    next_game: next ? next.number : null
  });
}

function seedTeam(confSeeds, seed) {
  for (var code in confSeeds) {
    if (Object.prototype.hasOwnProperty.call(confSeeds, code) && confSeeds[code] === seed) return code;
  }
  return null;
}

function buildMlsPlayoffs(seedsInfo, matches, season) {
  var series = [];
  var wildcard = [];
  var seeds = {};
  var confChampions = {};

  ["west", "east"].forEach(function (conf) {
    var confSeeds = seedsInfo[conf] || {};
    Object.keys(confSeeds).forEach(function (code) { seeds[code] = confSeeds[code]; });

    var s8 = seedTeam(confSeeds, 8), s9 = seedTeam(confSeeds, 9);
    var wc = singleMatchSeries(s8, s9, matchesBetween(matches, s8, s9), { round: 0, conference: conf, position: 0 });
    wildcard.push(wc);

    var r1 = ROUND1_PAIRS.map(function (pair, position) {
      var top = seedTeam(confSeeds, pair[0]);
      var bottom = pair[0] === 1 ? (wc.winner || null) : seedTeam(confSeeds, pair[1]);
      return bestOfThreeSeries(top, bottom, matchesBetween(matches, top, bottom), { conference: conf, position: position });
    });

    var r2 = [0, 1].map(function (position) {
      var top = r1[position * 2].winner, bottom = r1[position * 2 + 1].winner;
      return singleMatchSeries(top, bottom, matchesBetween(matches, top, bottom), { round: 2, conference: conf, position: position });
    });

    var r3 = singleMatchSeries(r2[0].winner, r2[1].winner, matchesBetween(matches, r2[0].winner, r2[1].winner), { round: 3, conference: conf, position: 0 });
    confChampions[conf] = r3.winner;

    series = series.concat(r1, r2, [r3]);
  });

  var cup = singleMatchSeries(
    confChampions.west,
    confChampions.east,
    matchesBetween(matches, confChampions.west, confChampions.east),
    { round: 4, conference: "", position: 0 }
  );
  series.push(cup);

  // Projected entries without both teams carry no information; the bracket
  // fills those slots from earlier winners or shows TBD.
  var keep = function (s) { return !(s.projected && (!s.teams[0] || !s.teams[1])) || (s.round === 1 && s.teams[0]); };

  var names = Object.assign({}, seedsInfo.names || {});
  matches.forEach(function (m) { Object.assign(names, m.names); });

  return {
    season: season,
    series: series.filter(keep),
    wildcard: wildcard.filter(function (s) { return s.teams[0] && s.teams[1]; }),
    names: names,
    seeds: seeds
  };
}

/**
 * @param {Object} deps
 * @param {(url:string, options?:Object, label?:string) => Promise<Object>} deps.fetchJson
 * @param {Date} [deps.now]
 */
async function fetchMlsPlayoffs(deps) {
  var fetchJson = deps.fetchJson;
  var season = resolveSeason(deps.now);

  var standingsUrl = STANDINGS_URL + "?season=" + season;
  var standings = await fetchJson(standingsUrl, {}, "MLS standings");
  var seedsInfo = seedsFromStandings(standings);
  if (Object.keys(seedsInfo.east).length < 9 || Object.keys(seedsInfo.west).length < 9) {
    throw new Error("MLS postseason fetch failed: standings had no usable conference tables");
  }

  var monthly = await Promise.all(WINDOW_MONTHS.map(function (month) {
    var url = SCOREBOARD_URL + "?dates=" + season + month + "&limit=500";
    return fetchJson(url, {}, "MLS playoff matches " + season + "-" + month);
  }));
  var seen = {};
  var events = [];
  monthly.forEach(function (scoreboard) {
    var list = (scoreboard && Array.isArray(scoreboard.events)) ? scoreboard.events : [];
    list.forEach(function (event) {
      var id = event && event.id;
      if (id != null && seen[id]) return;
      if (id != null) seen[id] = true;
      events.push(event);
    });
  });
  var matches = playoffMatches(events.map(matchFromEvent).filter(Boolean));

  return buildMlsPlayoffs(seedsInfo, matches, season);
}

module.exports = {
  fetchMlsPlayoffs: fetchMlsPlayoffs,
  // exported for tests
  resolveSeason: resolveSeason,
  seedsFromStandings: seedsFromStandings,
  matchFromEvent: matchFromEvent,
  playoffMatches: playoffMatches,
  buildMlsPlayoffs: buildMlsPlayoffs
};
