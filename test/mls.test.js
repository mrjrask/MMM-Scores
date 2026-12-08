const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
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
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'MMM-Scores.js' });
  return definition;
}

function competitor(homeAway, abbreviation, score, extra = {}) {
  return Object.assign({
    homeAway,
    score: String(score),
    team: {
      abbreviation,
      displayName: `${abbreviation} FC`,
      logo: `https://a.espncdn.com/i/teamlogos/soccer/500/${abbreviation}.png`
    }
  }, extra);
}

function mlsEvent(id, date, state, away, home, statusExtra = {}) {
  const completed = state === 'post';
  const status = Object.assign({
    type: { state, completed, shortDetail: completed ? 'FT' : (state === 'in' ? "57'" : 'Scheduled') }
  }, statusExtra);
  return {
    id,
    date,
    status,
    competitions: [{ id, date, status, competitors: [away, home] }]
  };
}

test('MLS is a supported league and part of "all"', () => {
  assert.equal(leagueConfig.normalizeLeagueKey('MLS'), 'mls');
  assert.ok(leagueConfig.coerceLeagueArray('all').includes('mls'));
  assert.deepEqual(leagueConfig.coerceLeagueArray('mls, nba'), ['mls', 'nba']);
});

test('MLS fetch hits the ESPN usa.1 scoreboard and sends games sorted by kickoff', async () => {
  const helperDefinition = loadHelperDefinition();
  const requested = [];
  const sent = [];
  const helper = Object.assign(Object.create(helperDefinition), {
    config: {},
    _getScoreboardDateContext() {
      return { dateIso: '2026-12-05', dateCompact: '20261205', todayIso: '2026-12-05', todayCompact: '20261205', beforeUpdateCutoff: false };
    },
    async _fetchJson(url) {
      requested.push(url);
      return {
        events: [
          mlsEvent('late', '2026-12-05T23:00:00Z', 'pre', competitor('away', 'NYC', 0), competitor('home', 'LA', 0)),
          mlsEvent('early', '2026-12-05T18:00:00Z', 'post', competitor('away', 'CHI', 1), competitor('home', 'MIA', 2))
        ]
      };
    },
    _notifyGames(league, games, extras) { sent.push({ league, games, extras }); },
    _notifyGamesWithFallback(league, games, extras) { sent.push({ league, games, extras, fallback: true }); }
  });

  await helper._fetchLeagueGames('mls');

  assert.deepEqual(requested, ['https://site.api.espn.com/apis/site/v2/sports/soccer/usa.1/scoreboard?dates=20261205']);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].league, 'mls');
  assert.equal(sent[0].fallback, undefined);
  assert.deepEqual(sent[0].games.map((g) => g.id), ['early', 'late']);
});

test('MLS fetch failure falls back to cached games', async () => {
  const helperDefinition = loadHelperDefinition();
  const sent = [];
  const helper = Object.assign(Object.create(helperDefinition), {
    config: {},
    _getScoreboardDateContext() {
      return { dateIso: '2026-12-05', dateCompact: '20261205', todayIso: '2026-12-05', todayCompact: '20261205', beforeUpdateCutoff: false };
    },
    async _fetchJson() { throw new Error('boom'); },
    _notifyGames() { throw new Error('should not notify'); },
    _notifyGamesWithFallback(league, games, extras) { sent.push({ league, extras }); }
  });

  await helper._fetchMlsGames();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].league, 'mls');
  assert.equal(sent[0].extras.errorMessage, 'boom');
});

function createFrontend() {
  const def = loadFrontendDefinition();
  return Object.assign(Object.create(def), {
    config: Object.assign({}, def.defaults, { highlightedTeams_mls: ['CHI'] }),
    _getLeague() { return 'mls'; },
    file(p) { return '/modules/MMM-Scores/' + p; }
  });
}

test('MLS header, highlights, and logo path', () => {
  const inst = createFrontend();
  inst._isSchedulePage = () => false;
  assert.equal(inst.getHeader(), 'MLS Scoreboard');
  assert.deepEqual(Array.from(inst._getHighlightedTeamsConfig()), ['CHI']);
  assert.equal(inst.getLogoUrl('lafc'), 'MMM-Scores/logo/mls/LAFC.png?v=2');
});

test('MLS live card uses soccer clock and hosted logos', () => {
  const inst = createFrontend();
  const game = mlsEvent(
    'live',
    '2026-12-05T18:00:00Z',
    'in',
    competitor('away', 'CHI', 1),
    competitor('home', 'NY', 0),
    { period: 2, displayClock: "57'" }
  );

  const card = inst.createGameBox(game);
  assert.ok(card.classList.contains('league-mls'));
  assert.ok(card.classList.contains('is-live'));

  const text = dom.findAll(card, (n) => typeof n._text === 'string' || typeof n.textContent === 'string')
    .map((n) => n._text || n.textContent || '')
    .join(' ');
  assert.match(text, /2H 57'/);
  assert.match(text, /CHI/);
  assert.match(text, /NY/);

  const logos = dom.findAll(card, (n) => n.className && /scoreboard-team-logo/.test(n.className));
  assert.equal(logos.length, 2);
  assert.equal(logos[0].src, 'MMM-Scores/logo/mls/CHI.png?v=2');
  assert.equal(logos[1].src, 'MMM-Scores/logo/mls/RBNY.png?v=2');
});

test('every MLS logo alias points at a file in the hosted mls logo folder', () => {
  const inst = createFrontend();
  // File names present in mrjrask/images standard/mls.
  const files = new Set(['ATL', 'ATX', 'CHI', 'CIN', 'CLB', 'CLT', 'COL', 'DAL', 'DC', 'HOU', 'LA', 'LAFC', 'MIA', 'MIN',
    'MTL', 'NE', 'NSH', 'NYC', 'ORL', 'PHI', 'POR', 'RBNY', 'RSL', 'SD', 'SEA', 'SJ', 'SKC', 'STL', 'TOR', 'VAN'].map((n) => n + '.png'));
  const espnAbbrs = ['ATL', 'ATX', 'CHI', 'CIN', 'CLB', 'CLT', 'COL', 'DAL', 'DC', 'HOU', 'LA', 'LAFC', 'MIA', 'MIN',
    'MTL', 'NE', 'NSH', 'NY', 'NYC', 'ORL', 'PHI', 'POR', 'RSL', 'SD', 'SEA', 'SJ', 'SKC', 'STL', 'TOR', 'VAN'];
  for (const abbr of espnAbbrs.concat(['NYRB', 'LAG', 'AUS', 'MON', 'NER', 'KC', 'SLC', 'DCU'])) {
    const file = decodeURIComponent(inst.getLogoUrl(abbr).split('?')[0].split('/').pop());
    assert.ok(files.has(file), `${abbr} -> ${file} missing`);
  }
});

test('MLS final card shows shootout superscripts', () => {
  const inst = createFrontend();
  const game = mlsEvent(
    'pk',
    '2026-12-05T18:00:00Z',
    'post',
    competitor('away', 'CHI', 1, { shootoutScore: 4 }),
    competitor('home', 'MIA', 1, { shootoutScore: 3 })
  );
  const card = inst.createGameBox(game);
  const supers = dom.findAll(card, (n) => n.className && /shootout-superscript/.test(n.className));
  assert.equal(supers.length, 2);
});

test('scoreboardColumns_mls overrides the column count for MLS only', () => {
  const inst = createFrontend();
  inst._resolveLayoutScale = () => 1;
  inst.config.scoreboardColumns = 4;
  inst.config.scoreboardColumns_mls = 2;
  inst._syncScoreboardLayout();
  assert.equal(inst._scoreboardColumns, 2);

  inst._getLeague = () => 'nba';
  inst._syncScoreboardLayout();
  assert.equal(inst._scoreboardColumns, 4);

  inst._getLeague = () => 'mls';
  delete inst.config.scoreboardColumns_mls;
  delete inst.config.scoreboardColumns;
  inst._syncScoreboardLayout();
  assert.equal(inst._scoreboardColumns, 4, 'MLS defaults to the 4-column compact layout');
});
