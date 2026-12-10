/* playoff-data-ncaafbs.js
 *
 * Node-only data module for the College Football Playoff bracket screen.
 * ESPN has no bracket feed for college football, so the 12-team bracket is
 * rebuilt from two public ESPN endpoints:
 *
 *   - the CFP rankings, which give the seeds before the field is set, and
 *   - the FBS scoreboard over the postseason window, whose "College Football
 *     Playoff ..." games (First Round, Quarterfinal, Semifinal, National
 *     Championship) give the games and, via each team's rank, the final seeds.
 *
 * Format (2024-): seeds 5-12 play a First Round game on campus (5v12, 6v11,
 * 7v10, 8v9); seeds 1-4 get a bye and host the winners in the Quarterfinals
 * (1 v 8/9, 2 v 7/10, 3 v 6/11, 4 v 5/12); then two Semifinals and the
 * National Championship. Every round is a single game.
 *
 * Returns the shared playoff shape:
 *
 *   { season, series: [...], names: {...}, logos: {...}, seeds: {...} }
 *
 * where each series is one game with `best_of: 1`, the score in `wins`, and a
 * `round` of "F" (First Round), "Q", "S" or "C".
 *
 * The caller injects a `fetchJson(url, options, label)` function.
 */
"use strict";

var BASE_URL = "https://site.api.espn.com/apis/site/v2/sports/football/college-football";
var RANKINGS_URL = BASE_URL + "/rankings";
var SCOREBOARD_URL = BASE_URL + "/scoreboard";

var FIELD_SIZE = 12;

function resolveSeason(now) {
  now = now || new Date();
  // The season is named for the fall it starts in; the playoff runs into January.
  return now.getMonth() <= 6 ? now.getFullYear() - 1 : now.getFullYear();
}

function toNumberOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  var num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function teamCode(team) {
  if (!team) return null;
  var abbr = team.abbreviation || team.shortDisplayName || team.displayName;
  if (!abbr) return null;
  var code = String(abbr).trim().toUpperCase();
  return (!code || code === "TBD") ? null : code;
}

function teamName(team) {
  if (!team) return null;
  return team.shortDisplayName || team.location || team.displayName || team.name || null;
}

function teamLogo(team) {
  if (!team) return null;
  if (typeof team.logo === "string" && /^https:\/\//.test(team.logo)) return team.logo;
  var logos = Array.isArray(team.logos) ? team.logos : [];
  for (var i = 0; i < logos.length; i++) {
    var href = logos[i] && logos[i].href;
    if (typeof href === "string" && /^https:\/\//.test(href)) return href;
  }
  return null;
}

// ---------------------------------------------------------------------
// Rankings -> projected seeds
// ---------------------------------------------------------------------

function cfpRanking(payload) {
  var list = payload && Array.isArray(payload.rankings) ? payload.rankings : [];
  for (var i = 0; i < list.length; i++) {
    var text = [list[i] && list[i].name, list[i] && list[i].shortName, list[i] && list[i].type].filter(Boolean).join(" ");
    if (/playoff|cfp/i.test(text)) return list[i];
  }
  return null;
}

// Top twelve of the committee's ranking: the projection until the field is set.
function seedsFromRankings(payload) {
  var ranking = cfpRanking(payload);
  var ranks = ranking && Array.isArray(ranking.ranks) ? ranking.ranks : [];
  var out = { seeds: {}, names: {}, logos: {} };
  ranks.forEach(function (entry) {
    var code = teamCode(entry && entry.team);
    var rank = toNumberOrNull(entry && entry.current);
    if (!code || rank == null || rank < 1 || rank > FIELD_SIZE) return;
    out.seeds[code] = rank;
    var name = teamName(entry.team), logo = teamLogo(entry.team);
    if (name) out.names[code] = name;
    if (logo) out.logos[code] = logo;
  });
  return out;
}

// ---------------------------------------------------------------------
// Scoreboard -> games
// ---------------------------------------------------------------------

function headlineOf(event) {
  var comp = event && event.competitions && event.competitions[0];
  var notes = (comp && Array.isArray(comp.notes) && comp.notes) || (event && Array.isArray(event.notes) && event.notes) || [];
  for (var i = 0; i < notes.length; i++) {
    var text = notes[i] && (notes[i].headline || notes[i].text);
    if (text) return String(text);
  }
  return "";
}

function roundFromHeadline(headline) {
  if (!/college football playoff|\bcfp\b/i.test(headline)) return null;
  if (/first round/i.test(headline)) return "F";
  if (/quarter/i.test(headline)) return "Q";
  if (/semi/i.test(headline)) return "S";
  if (/national championship|championship game/i.test(headline)) return "C";
  return null;
}

function gameFromEvent(event) {
  var comp = event && event.competitions && event.competitions[0];
  if (!comp || !Array.isArray(comp.competitors)) return null;
  var round = roundFromHeadline(headlineOf(event));
  if (!round) return null;

  var away = null, home = null;
  comp.competitors.forEach(function (c) {
    if (!c) return;
    if (c.homeAway === "home") home = c;
    else if (c.homeAway === "away") away = c;
  });
  if (!home && !away) return null;
  if (!away) away = comp.competitors.filter(function (c) { return c !== home; })[0];
  if (!home) home = comp.competitors.filter(function (c) { return c !== away; })[0];
  var awayCode = teamCode(away && away.team), homeCode = teamCode(home && home.team);
  // Later rounds are listed with placeholder teams until the earlier winners are known.
  if (!awayCode || !homeCode) return null;

  var status = (comp.status && comp.status.type) || (event.status && event.status.type) || {};
  var state = String(status.state || "").toLowerCase();
  var final = state === "post" || !!status.completed;
  var live = state === "in";

  var score = {};
  score[awayCode] = toNumberOrNull(away.score);
  score[homeCode] = toNumberOrNull(home.score);

  var winner = null;
  if (final) {
    if (home.winner === true) winner = homeCode;
    else if (away.winner === true) winner = awayCode;
    else if (score[homeCode] != null && score[awayCode] != null && score[homeCode] !== score[awayCode]) {
      winner = score[homeCode] > score[awayCode] ? homeCode : awayCode;
    }
  }

  var seeds = {};
  [[away, awayCode], [home, homeCode]].forEach(function (pair) {
    var rank = toNumberOrNull(pair[0].curatedRank && pair[0].curatedRank.current);
    if (rank != null && rank >= 1 && rank <= FIELD_SIZE) seeds[pair[1]] = rank;
  });

  var names = {}, logos = {};
  [[away, awayCode], [home, homeCode]].forEach(function (pair) {
    var name = teamName(pair[0].team), logo = teamLogo(pair[0].team);
    if (name) names[pair[1]] = name;
    if (logo) logos[pair[1]] = logo;
  });

  return {
    round: round,
    date: event.date || comp.date || null,
    timeTbd: comp.timeValid === false,
    teams: [awayCode, homeCode],
    score: score,
    final: final,
    live: live,
    winner: winner,
    detail: live ? (status.shortDetail || status.detail || "") : "",
    seeds: seeds,
    names: names,
    logos: logos
  };
}

// ---------------------------------------------------------------------
// Assembly
// ---------------------------------------------------------------------

function seriesFromGame(game) {
  var wins = {};
  var started = game.final || game.live;
  game.teams.forEach(function (code) { wins[code] = started ? (game.score[code] || 0) : 0; });
  var series = {
    round: game.round,
    best_of: 1,
    teams: game.teams.slice(),
    wins: wins,
    winner: game.winner,
    live: game.live,
    not_started: !started,
    next_start: started ? null : game.date,
    next_time_tbd: !started && game.timeTbd,
    next_game: null
  };
  if (game.live && game.detail) series.live_detail = game.detail;
  return series;
}

// Seeds on the games (each team's rank in a CFP game is its seed) win over the
// rankings projection; rankings fill in teams on a bye, who are not in a game yet.
function mergeSeeds(rankingSeeds, games) {
  var seeds = {};
  var used = {};
  games.forEach(function (g) {
    Object.keys(g.seeds).forEach(function (code) {
      if (seeds[code] == null && !used[g.seeds[code]]) {
        seeds[code] = g.seeds[code];
        used[g.seeds[code]] = true;
      }
    });
  });
  Object.keys(rankingSeeds).forEach(function (code) {
    if (seeds[code] == null && !used[rankingSeeds[code]]) {
      seeds[code] = rankingSeeds[code];
      used[rankingSeeds[code]] = true;
    }
  });
  return seeds;
}

function buildNcaafbsPlayoffs(rankInfo, games, season) {
  rankInfo = rankInfo || { seeds: {}, names: {}, logos: {} };
  var names = Object.assign({}, rankInfo.names);
  var logos = Object.assign({}, rankInfo.logos);
  games.forEach(function (g) {
    Object.assign(names, g.names);
    Object.assign(logos, g.logos);
  });
  return {
    season: season,
    series: games.map(seriesFromGame),
    names: names,
    logos: logos,
    seeds: mergeSeeds(rankInfo.seeds, games)
  };
}

/**
 * @param {Object} deps
 * @param {(url:string, options?:Object, label?:string) => Promise<Object>} deps.fetchJson
 * @param {Date} [deps.now]
 */
async function fetchNcaafbsPlayoffs(deps) {
  var fetchJson = deps.fetchJson;
  var season = resolveSeason(deps.now);

  // ESPN rejects the cross-month date range; query each postseason month.
  var scoreboardUrls = [season + "12", (season + 1) + "01"].map(function (month) {
    return SCOREBOARD_URL + "?groups=80&limit=300&dates=" + month;
  });
  var settled = await Promise.allSettled([
    fetchJson(RANKINGS_URL, {}, "College Football Playoff rankings"),
    Promise.all(scoreboardUrls.map(function (url) {
      return fetchJson(url, {}, "College Football Playoff games");
    })).then(function (feeds) {
      var seen = {};
      return { events: feeds.reduce(function (events, feed) {
        return events.concat(feed && Array.isArray(feed.events) ? feed.events : []);
      }, []).filter(function (event) {
        if (!event || !event.id) return !!event;
        if (seen[event.id]) return false;
        seen[event.id] = true;
        return true;
      }) };
    })
  ]);

  // Rankings only supply the projection; the games alone still draw a bracket.
  var rankInfo = settled[0].status === "fulfilled" ? seedsFromRankings(settled[0].value) : null;
  if (settled[1].status !== "fulfilled") {
    if (!rankInfo || Object.keys(rankInfo.seeds).length === 0) throw settled[1].reason;
    // Rankings alone still give a projected bracket.
    return buildNcaafbsPlayoffs(rankInfo, [], season);
  }
  var scoreboard = settled[1].value;
  var events = (scoreboard && Array.isArray(scoreboard.events)) ? scoreboard.events : [];
  var games = events.map(gameFromEvent).filter(Boolean)
    .sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });

  if (!rankInfo && games.length === 0) {
    throw settled[0].reason || new Error("College Football Playoff fetch failed: no rankings or games");
  }
  return buildNcaafbsPlayoffs(rankInfo, games, season);
}

module.exports = {
  fetchNcaafbsPlayoffs: fetchNcaafbsPlayoffs,
  // exported for tests
  resolveSeason: resolveSeason,
  seedsFromRankings: seedsFromRankings,
  roundFromHeadline: roundFromHeadline,
  gameFromEvent: gameFromEvent,
  buildNcaafbsPlayoffs: buildNcaafbsPlayoffs
};

