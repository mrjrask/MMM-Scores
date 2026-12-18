const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const Module = require('node:module');
const dom = require('./helpers/simple-dom');
const leagueConfig = require('../shared-league-config');

function loadHelperDefinition() {
  const originalLoad = Module._load;
  Module._load = function(request) {
    if (request === 'node_helper') return { create(definition) { return definition; } };
    return originalLoad.apply(this, arguments);
  };
  try {
    return require('../node_helper');
  } finally {
    Module._load = originalLoad;
  }
}

function loadFrontendDefinition() {
  let definition;
  const source = fs.readFileSync(path.join(__dirname, '..', 'MMM-Scores.js'), 'utf8');
  const sandbox = {
    Module: { register(_n, d) { definition = d; } },
    document: { createElement: dom.createElement, createElementNS: dom.createElementNS },
    window: {},
    console
  };
  sandbox.window.MmmScoresPlayoffBracket = require('../playoff-bracket-shared');
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'MMM-Scores.js' });
  return definition;
}

function competitor(homeAway, abbreviation, score, extra = {}) {
  return Object.assign({
    homeAway,
    score: String(score),
    team: { abbreviation, displayName: `${abbreviation} U`, logo: `https://a.espncdn.com/i/teamlogos/ncaa/500/${abbreviation}.png` }
  }, extra);
}

function cfbEvent(id, date, state, away, home, { seasonType = 2, headline, detail } = {}) {
  const completed = state === 'post';
  const status = { type: { state, completed, shortDetail: detail || (completed ? 'Final' : 'Scheduled') } };
  const comp = { id, date, status, competitors: [away, home] };
  if (headline) comp.notes = [{ type: 'event', headline }];
  return { id, date, season: { type: seasonType }, status, competitions: [comp] };
}

const CONTEXT = { dateIso: '2026-12-05', dateCompact: '20261205', todayIso: '2026-12-05', todayCompact: '20261205', beforeUpdateCutoff: false };

test('league tokens: board in "all", bowls and bracket opt-in', () => {
  assert.equal(leagueConfig.normalizeLeagueKey('NCAAFBS'), 'ncaafbs');
  assert.equal(leagueConfig.normalizeLeagueKey('ncaafbs_bowls'), 'ncaafbs_bowls');
  assert.equal(leagueConfig.normalizeLeagueKey('ncaafbs_playoffs'), 'ncaafbs_playoffs');
  const all = leagueConfig.coerceLeagueArray('all');
  assert.ok(all.includes('ncaafbs'));
  assert.ok(!all.includes('ncaafbs_bowls'));
  assert.ok(!all.includes('ncaafbs_playoffs'));
  assert.deepEqual(leagueConfig.coerceLeagueArray('mlb, ncaafbs_bowls ncaafbs_playoffs'), ['mlb', 'ncaafbs_bowls', 'ncaafbs_playoffs']);
});

test('postseason classification: season type wins, headline refines', () => {
  const helper = Object.create(loadHelperDefinition());
  const away = competitor('away', 'AAA', 0), home = competitor('home', 'BBB', 0);
  const make = (opts) => cfbEvent('x', '2026-12-05T18:00:00Z', 'pre', away, home, opts);
  assert.equal(helper._isNcaafbsPostseasonEvent(make({ seasonType: 2 })), false);
  assert.equal(helper._isNcaafbsPostseasonEvent(make({ seasonType: 2, headline: 'Iron Bowl' })), false);
  assert.equal(helper._isNcaafbsPostseasonEvent(make({ seasonType: 3, headline: 'Fenway Bowl' })), true);
  assert.equal(helper._isNcaafbsPostseasonEvent(make({ seasonType: 3, headline: 'College Football Playoff First Round' })), true);
  assert.equal(helper._isNcaafbsPostseasonEvent(make({ seasonType: 3 })), true);
  assert.equal(helper._isNcaafbsPostseasonEvent(make({ seasonType: 3, headline: 'Army-Navy Game' })), false);
});

function makeHelper(requested, sent, events) {
  const def = loadHelperDefinition();
  return Object.assign(Object.create(def), {
    config: {},
    _getScoreboardDateContext() { return CONTEXT; },
    async _fetchJson(url) { requested.push(url); return { events }; },
    _notifyGames(league, games, extras) { sent.push({ league, games, extras }); },
    _notifyGamesWithFallback(league, games, extras) { sent.push({ league, games, extras, fallback: true }); }
  });
}

test('regular board and bowl board split one FBS feed', async () => {
  const events = [
    cfbEvent('late', '2026-12-05T23:00:00Z', 'pre', competitor('away', 'MICH', 0), competitor('home', 'OSU', 0)),
    cfbEvent('early', '2026-12-05T17:00:00Z', 'post', competitor('away', 'ALA', 21), competitor('home', 'AUB', 17)),
    cfbEvent('bowl', '2026-12-05T20:00:00Z', 'pre', competitor('away', 'TCU', 0), competitor('home', 'LSU', 0), { seasonType: 3, headline: 'Cotton Bowl' })
  ];
  const requested = [];
  const sent = [];
  const helper = makeHelper(requested, sent, events);

  await helper._fetchLeagueGames('ncaafbs');
  await helper._fetchLeagueGames('ncaafbs_bowls');

  assert.equal(sent.length, 2);
  assert.equal(sent[0].league, 'ncaafbs');
  assert.deepEqual(sent[0].games.map((g) => g.id), ['early', 'late']);
  assert.equal(sent[1].league, 'ncaafbs_bowls');
  assert.deepEqual(sent[1].games.map((g) => g.id), ['bowl']);
  assert.equal(requested.length, 1, 'both boards share one feed request');
  assert.match(requested[0], /football\/college-football\/scoreboard\?groups=80&limit=300&dates=20261205$/);
});

test('college fetch failure falls back to cached games', async () => {
  const sent = [];
  const helper = makeHelper([], sent, []);
  helper._fetchJson = async () => { throw new Error('boom'); };
  await helper._fetchNcaafbsGames('ncaafbs');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].fallback, true);
  assert.equal(sent[0].league, 'ncaafbs');
  assert.equal(sent[0].extras.errorMessage, 'boom');
});

test('playoff screen fetch is cached and sent as ncaafbs_playoffs', async () => {
  const def = loadHelperDefinition();
  const sent = [];
  let calls = 0;
  const helper = Object.assign(Object.create(def), {
    config: {},
    async _fetchJson(url) {
      calls += 1;
      return /rankings/.test(url) ? { rankings: [] } : { events: [cfbEvent('g', '2026-12-19T17:00:00Z', 'post',
        competitor('away', 'JMU', 10, { curatedRank: { current: 12 } }), competitor('home', 'ORE', 31, { curatedRank: { current: 5 }, winner: true }),
        { seasonType: 3, headline: 'College Football Playoff First Round' })] };
    },
    _notifyGames(league, games, extras) { sent.push({ league, games, extras }); },
    _notifyGamesWithFallback() { throw new Error('should not fall back'); }
  });
  await helper._fetchLeagueGames('ncaafbs_playoffs');
  await helper._fetchLeagueGames('ncaafbs_playoffs');
  assert.equal(calls, 3, 'rankings and two months are fetched once; second poll uses the cache');
  assert.equal(sent[0].extras.playoffs.series.length, 1, 'overlapping monthly events are deduplicated');
  assert.equal(sent[0].league, 'ncaafbs_playoffs');
  assert.deepEqual(sent[0].games, []);
  assert.equal(sent[0].extras.playoffs.series[0].winner, 'ORE');
});

function createFrontend(league = 'ncaafbs') {
  const def = loadFrontendDefinition();
  return Object.assign(Object.create(def), {
    config: Object.assign({}, def.defaults, { highlightedTeams_ncaafbs: ['OSU'], timeZone: 'America/Chicago' }),
    name: 'MMM-Scores',
    _getLeague() { return league; },
    file(p) { return p; }
  });
}

test('college headers, highlights and logo URLs', () => {
  const inst = createFrontend();
  inst._isSchedulePage = () => false;
  assert.equal(inst.getHeader(), 'NCAA FBS Scoreboard');
  assert.deepEqual(Array.from(inst._getHighlightedTeamsConfig()), ['OSU']);
  assert.equal(inst.getLogoUrl('osu'), 'MMM-Scores/logo/ncaa/OSU.png?v=2');

  const bowls = createFrontend('ncaafbs_bowls');
  bowls._isSchedulePage = () => false;
  assert.equal(bowls.getHeader(), 'NCAA FBS Bowl Scoreboard');
  assert.deepEqual(Array.from(bowls._getHighlightedTeamsConfig()), ['OSU'], 'bowls fall back to the FBS favorites');
  bowls.config.highlightedTeams_ncaafbs_bowls = ['LSU'];
  assert.deepEqual(Array.from(bowls._getHighlightedTeamsConfig()), ['LSU']);

  const playoffs = createFrontend('ncaafbs_playoffs');
  assert.equal(playoffs.getHeader(), 'College Football Playoff');
});

test('college layout budgets the full card width and fits columns within maxWidth', () => {
  for (const league of ['ncaafbs', 'ncaafbs_bowls']) {
    for (const [maxWidth, scale, requested, columns, width] of [
      ['800px', 1, 4, 2, 652],
      ['320px', 1, 4, 1, 320],
      ['800px', 1.4, 4, 1, 448],
      ['800px', 0.6, 4, 4, 789.6],
      ['800px', 1, 1, 1, 320],
      ['280px', 1, 4, 1, 280]
    ]) {
      const inst = createFrontend(league);
      Object.assign(inst.config, { maxWidth, layoutScale: scale, scoreboardColumns: requested });
      inst._syncScoreboardLayout();
      assert.equal(inst._scoreboardColumns, columns, `${league}: ${maxWidth}, scale ${scale}`);
      assert.ok(Math.abs(inst._estimateContentWidth() - width) < 0.01);
    }
  }
  const nfl = createFrontend('nfl');
  nfl._syncScoreboardLayout();
  assert.equal(nfl._scoreboardColumns, 4);
  assert.equal(nfl._estimateContentWidth(), 716);
});

test('bowl game grid and module header receive the complete width budget', () => {
  const inst = createFrontend('ncaafbs_bowls');
  let headerWidth;
  Object.assign(inst, {
    games: [cfbEvent('bowl', null, 'post', competitor('away', 'CONN', 21), competitor('home', 'FAU', 14))],
    currentScreen: 0,
    _scoreboardPageCount: 1,
    _setModuleContentWidth(width) { headerWidth = width; },
    _shouldUseRightPlacement() { return true; }
  });
  const layout = inst._buildGames();
  assert.equal(headerWidth, '652px');
  assert.equal(layout.style.maxWidth, '652px');
  const matrix = dom.findAll(layout, (n) => /\bgames-matrix\b/.test(n.className))[0];
  assert.equal(matrix.style._store['--games-matrix-columns'], 2);
});

test('hosted logo file aliases', () => {
  const nba = createFrontend('nba');
  assert.equal(nba.getLogoUrl('BKN'), 'MMM-Scores/logo/nba/BRK.png?v=2');
  assert.equal(nba.getLogoUrl('WAS'), 'MMM-Scores/logo/nba/WSH.png?v=2');
  const mlb = createFrontend('mlb');
  assert.equal(mlb.getLogoUrl('WAS'), 'MMM-Scores/logo/mlb/WSH.png?v=2');
  assert.equal(mlb.getLogoUrl('COL'), 'MMM-Scores/logo/mlb/COL.png?v=2', 'Rockies keep the club logo');
  // WBC countries use the shared "oly" flags, by name or by code.
  const wbc = createFrontend('wbc');
  assert.equal(wbc.getLogoUrl('Chinese Taipei'), 'MMM-Scores/logo/oly/TPE.png?v=2');
  assert.equal(wbc.getLogoUrl('Kingdom of the Netherlands'), 'MMM-Scores/logo/oly/NED.png?v=2');
  assert.equal(wbc.getLogoUrl('Colombia'), 'MMM-Scores/logo/oly/COL.png?v=2');
  assert.equal(wbc.getLogoUrl('JPN'), 'MMM-Scores/logo/oly/JPN.png?v=2');
  assert.equal(wbc.getLogoUrl('TWN'), 'MMM-Scores/logo/oly/TPE.png?v=2');
  assert.equal(wbc.getLogoUrl('USA'), 'MMM-Scores/logo/oly/USA.png?v=2');
  assert.equal(wbc.getLogoUrl('NYY'), 'MMM-Scores/logo/mlb/NYY.png?v=2', 'MLB clubs in WBC exhibitions');
  const oly = createFrontend('worldcup');
  assert.equal(oly.getLogoUrl('HAI'), 'MMM-Scores/logo/oly/HTI.png?v=2');
});

test('college live card shows rank, record-free live status, shared crest and possession', () => {
  const inst = createFrontend();
  const game = cfbEvent('live', '2026-12-05T18:00:00Z', 'in',
    competitor('away', 'MICH', 14, { curatedRank: { current: 3 } }),
    competitor('home', 'OSU', 17, { curatedRank: { current: 99 } }));
  game.competitions[0].status.period = 3;
  game.competitions[0].status.displayClock = '4:12';
  game.competitions[0].situation = { possession: 'x', lastPlay: {} };

  const card = inst.createGameBox(game);
  assert.ok(card.classList.contains('league-ncaafbs'));
  assert.ok(card.classList.contains('is-live'));

  const text = dom.findAll(card, (n) => typeof n._text === 'string' || typeof n.textContent === 'string')
    .map((n) => n._text || n.textContent || '').join(' ');
  assert.match(text, /Q3 4:12/);
  assert.match(text, /MICH/);
  assert.match(text, /OSU/);

  const ranks = dom.findAll(card, (n) => /scoreboard-team-rank/.test(n.className || '')).map((n) => n.textContent);
  assert.deepEqual(ranks, ['3'], 'only a ranked team shows a rank');

  const logos = dom.findAll(card, (n) => /scoreboard-team-logo/.test(n.className || ''));
  assert.equal(logos[0].src, 'MMM-Scores/logo/ncaa/MICH.png?v=2');
  const bowl = createFrontend('ncaafbs_bowls').createGameBox(game);
  const bowlLogo = dom.findAll(bowl, (n) => n.className === 'scoreboard-team-logo')[0];
  assert.equal(bowlLogo.src, logos[0].src);
  logos[0].onerror();
  assert.equal(logos[0].src, 'https://a.espncdn.com/i/teamlogos/ncaa/500/MICH.png');
});

test('empty college boards drop out of the rotation once loaded', () => {
  const inst = createFrontend('mlb');
  inst.config.leagues = ['mlb', 'ncaafbs', 'ncaafbs_bowls'];
  inst._resolveConfiguredLeagues = () => ['mlb', 'ncaafbs', 'ncaafbs_bowls'];
  inst.loadedLeagues = {};
  inst.gamesByLeague = {};
  inst._rebuildLeagueRotation('mlb');
  assert.deepEqual(Array.from(inst._leagueRotation), ['mlb', 'ncaafbs', 'ncaafbs_bowls'], 'kept until their feed has loaded');

  inst.loadedLeagues = { ncaafbs: true, ncaafbs_bowls: true };
  inst.gamesByLeague = { ncaafbs: [{ id: 1 }], ncaafbs_bowls: [] };
  inst._rebuildLeagueRotation('mlb');
  assert.deepEqual(Array.from(inst._leagueRotation), ['mlb', 'ncaafbs']);

  inst.extrasByLeague = { ncaafbs_bowls: { errorMessage: 'boom' } };
  inst._rebuildLeagueRotation('mlb');
  assert.deepEqual(Array.from(inst._leagueRotation), ['mlb', 'ncaafbs', 'ncaafbs_bowls'], 'a failed feed is not treated as empty');
});

test('bowl cards keep the game name separate from pregame, live and final status', () => {
  for (const state of ['pre', 'in', 'post']) {
    const inst = createFrontend('ncaafbs_bowls');
    inst._formatNflStartTime = () => 'Sat 6:00 PM';
    const game = cfbEvent('bowl', '2026-12-19T00:00:00Z', state,
      competitor('away', 'JAXST', 14, { curatedRank: { current: 12 } }),
      competitor('home', 'OSU', 21),
      { seasonType: 3, headline: 'Goodyear Cotton Bowl Classic - College Football Playoff Quarterfinal' });
    game.competitions[0].status.period = 3;
    game.competitions[0].status.displayClock = '4:12';
    const card = inst.createGameBox(game);
    const titles = dom.findAll(card, (n) => n.className === 'scoreboard-event-title');
    assert.equal(titles.length, 1);
    assert.equal(titles[0].textContent, game.competitions[0].notes[0].headline);
    assert.equal(card.children[0], titles[0]);
    const status = dom.findAll(card, (n) => /\bscoreboard-status\b/.test(n.className))[0];
    assert.match(status.textContent, state === 'pre' ? /Sat 6:00/ : state === 'in' ? /Q3 4:12/ : /Final/);
    const totals = dom.findAll(card, (n) => /\bscoreboard-team-total\b/.test(n.className));
    assert.deepEqual(totals.map((n) => n.textContent), state === 'pre' ? ['', ''] : ['14', '21']);
  }
});

test('bowl names fall back to event notes and render feed text literally', () => {
  const inst = createFrontend('ncaafbs_bowls');
  const game = cfbEvent('bowl', null, 'post', competitor('away', 'AAA', 7), competitor('home', 'BBB', 10));
  game.competitions[0].notes = [];
  game.notes = [{ text: '  Bowl <Classic> & Championship  ' }];
  const card = inst.createGameBox(game);
  const title = dom.findAll(card, (n) => n.className === 'scoreboard-event-title')[0];
  assert.equal(title.textContent, 'Bowl <Classic> & Championship');
  assert.equal(title.children.length, 0);
  delete game.notes;
  assert.equal(dom.findAll(inst.createGameBox(game), (n) => n.className === 'scoreboard-event-title').length, 0);
  game.notes = [{ headline: 'Iron Bowl' }];
  assert.equal(dom.findAll(createFrontend().createGameBox(game), (n) => n.className === 'scoreboard-event-title').length, 0);
});

test('college playoff screen draws the 12-team bracket with shared logos and feed fallback', () => {
  const inst = createFrontend('ncaafbs_playoffs');
  inst.currentExtras = {
    playoffs: {
      season: 2026,
      seeds: { IND: 1, OSU: 2, UGA: 3, TEX: 4, ORE: 5, MIA: 6, OU: 7, ND: 8, BAMA: 9, TAMU: 10, OLE: 11, JMU: 12 },
      names: { ORE: 'Oregon', JMU: 'James Madison' },
      logos: { ORE: 'https://logos.test/ORE.png' },
      series: [{ round: 'F', best_of: 1, teams: ['JMU', 'ORE'], wins: { JMU: 10, ORE: 31 }, winner: 'ORE', live: false, next_start: null }]
    }
  };
  const screen = inst._buildPlayoffScreen('ncaafbs_playoffs');
  assert.equal(screen.className, 'playoff-screen playoff-screen-ncaafbs');
  const labels = dom.findAll(screen, (n) => n.className === 'playoff-col-label').map((n) => n.innerText);
  assert.deepEqual(labels, ['R1', 'QF', 'SF', 'Final', 'SF', 'QF', 'R1']);
  const logos = dom.findAll(screen, (n) => /^playoff-slot-logo/.test(n.className || ''));
  const oregon = logos.find((img) => img.src === 'MMM-Scores/logo/ncaa/ORE.png?v=2');
  assert.ok(oregon);
  const cardLogo = dom.findAll(screen, (n) => n.className === 'scoreboard-team-logo' && n.alt === 'ORE')[0];
  assert.equal(cardLogo.src, oregon.src);
  cardLogo.onerror();
  assert.equal(cardLogo.src, 'https://logos.test/ORE.png');
  oregon.onerror();
  assert.equal(oregon.src, 'https://logos.test/ORE.png');
  oregon.onerror();
  assert.ok(oregon.classList.contains('logo-missing'));
  assert.ok(logos.some((img) => img.src === 'MMM-Scores/logo/ncaa/IU.png?v=2'));
  assert.ok(logos.some((img) => img.src === 'MMM-Scores/logo/ncaa/TA%26M.png?v=2'));
  const heading = dom.findAll(screen, (n) => n.className === 'playoff-series-heading')[0].innerText;
  assert.equal(heading, 'First Round');
});

test('logo route serves cached files and 404s unknown logos', async () => {
  const def = loadHelperDefinition();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'logo-route-'));
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('x')]);
  const urls = [];
  const helper = Object.assign(Object.create(def), {
    config: { logoCacheDir: dir, logoBaseUrl: 'https://example.test/standard' },
    async _downloadLogo(url) {
      urls.push(url);
      return /OSU/.test(url) ? { status: 200, buffer: png } : { status: 404 };
    }
  });
  const respond = () => {
    const r = { headers: {}, status(code) { r.code = code; return r; }, set(k, v) { r.headers[k] = v; return r; },
      end(body) { r.ended = true; r.body = body; } };
    return r;
  };

  const ok = respond();
  await helper._serveLogo({ params: { folder: 'ncaa', file: 'OSU.png' } }, ok);
  assert.equal(ok.code, 200);
  assert.equal(ok.headers['Content-Type'], 'image/png');
  assert.ok(Buffer.isBuffer(ok.body) && ok.body.equals(png), 'cached bytes are sent');
  assert.ok(fs.existsSync(path.resolve(__dirname, '..', dir, 'ncaa', 'OSU.png')));
  assert.deepEqual(urls, ['https://example.test/standard/ncaa/OSU.png']);

  // Served from disk the second time, without another download.
  const again = respond();
  await helper._serveLogo({ params: { folder: 'ncaa', file: 'OSU.png' } }, again);
  assert.equal(again.code, 200);
  assert.equal(urls.length, 1);

  const missing = respond();
  await helper._serveLogo({ params: { folder: 'ncaa', file: 'ZZZ.png' } }, missing);
  assert.equal(missing.code, 404);

  const bad = respond();
  await helper._serveLogo({ params: { folder: 'weather', file: 'x.png' } }, bad);
  assert.equal(bad.code, 404);
});

