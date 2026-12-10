const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const dom = require('./helpers/simple-dom');

function loadModuleDefinition() {
  let definition;
  const source = fs.readFileSync(path.join(__dirname, '..', 'MMM-Scores.js'), 'utf8');
  const sandbox = {
    Module: { register(_name, moduleDefinition) { definition = moduleDefinition; } },
    document: { createElement: dom.createElement, createElementNS: dom.createElementNS },
    window: {},
    console
  };
  sandbox.window.MmmScoresPlayoffBracket = require('../playoff-bracket-shared');
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'MMM-Scores.js' });
  return definition;
}

function createInstance(definition, overrides) {
  return Object.assign(Object.create(definition), {
    config: { timeZone: 'America/Chicago' },
    file(p) { return p; }
  }, overrides);
}

function findAllExact(root, className) {
  return dom.findAll(root, (n) => n.className === className);
}

const mlbFixture = {
  season: 2024,
  seeds: { AL: { NYY: 1, CLE: 2, HOU: 3, BAL: 4, KC: 5, DET: 6 }, NL: { PHI: 1, LAD: 2, MIL: 3, SD: 4, ATL: 5, NYM: 6 } },
  names: { NYY: 'Yankees', KC: 'Royals', BAL: 'Orioles' },
  series: [
    { round: 'F', league: 'AL', best_of: 3, teams: ['BAL', 'KC'], wins: { BAL: 0, KC: 2 }, live: false, next_start: null, winner: 'KC' },
    { round: 'F', league: 'AL', best_of: 3, teams: ['HOU', 'DET'], wins: { HOU: 1, DET: 1 }, live: true, next_start: null, winner: null }
  ]
};

test('a playoff league produces a bracket and series list with the right slot/row counts', () => {
  const definition = loadModuleDefinition();
  const instance = createInstance(definition, { currentExtras: { playoffs: mlbFixture } });

  const screen = instance._buildPlayoffScreen('mlb_playoffs');
  assert.equal(screen.className, 'playoff-screen playoff-screen-mlb');
  // 3 NFL scoreboard cells (plus the 2 gaps between them) wide, capped by a fixed maxWidth and the viewport.
  const nflCells = 'calc((var(--scoreboard-card-width-base-compact) * 3 + var(--matrix-gap-base) * 2) * var(--box-scale))';
  assert.equal(screen.style.width, 'var(--playoff-width)');
  assert.equal(screen.style._store['--playoff-width'], `min(${nflCells}, 800px, 100vw)`);

  const pct = createInstance(definition, { currentExtras: { playoffs: mlbFixture } });
  pct.config.maxWidth = '100%';
  assert.equal(pct._buildPlayoffScreen('mlb_playoffs').style._store['--playoff-width'], `min(${nflCells}, 100vw)`);
  const px = createInstance(definition, { currentExtras: { playoffs: mlbFixture } });
  px.config.maxWidth = 500;
  assert.equal(px._buildPlayoffScreen('mlb_playoffs').style._store['--playoff-width'], `min(${nflCells}, 500px, 100vw)`);
  // The title lives in the module header (getHeader), not in the screen body.
  assert.deepEqual(screen.children.map((c) => c.className), ['playoff-bracket', 'playoff-series-list']);

  // 2 WC + 2 DS + 1 LCS + 1 WS + 1 LCS + 2 DS + 2 WC = 11 slot boxes.
  assert.equal(findAllExact(screen, 'playoff-slot').length, 11);
  // 2 real AL series + 2 seed-derived NL placeholders, one scoreboard card each.
  assert.equal(dom.findAll(screen, (n) => n.classList.contains('playoff-series-card')).length, 4);
});

test('no playoff data yields a "No postseason data" message', () => {
  const definition = loadModuleDefinition();
  const instance = createInstance(definition, { currentExtras: null });

  const screen = instance._buildPlayoffScreen('nhl_playoffs');
  assert.deepEqual(screen.children.map((c) => c.className), ['playoff-no-data']);
  assert.equal(screen.children[0].innerText, 'No postseason data');
});

function baseClasses(node) {
  // Strips modifier classes (e.g. "playoff-dim-logo") so structural order
  // assertions aren't coupled to win/loss dimming.
  return node.className.split(' ')[0];
}

function seriesCards(screen) {
  return dom.findAll(screen, (n) => n.classList.contains('playoff-series-card'));
}

function cardRows(card) {
  return dom.findAll(card, (n) => n.classList.contains('scoreboard-row'));
}

function rowPart(row, className) {
  return dom.findAll(row, (n) => n.classList.contains(className))[0];
}

test('series list uses scoreboard cards: status on top, logo, seed, abbr and series wins per team', () => {
  const definition = loadModuleDefinition();
  const instance = createInstance(definition, { currentExtras: { playoffs: mlbFixture } });

  const screen = instance._buildPlayoffScreen('mlb_playoffs');
  const cards = seriesCards(screen);
  const decided = cards[0]; // BAL(4) 0 - 2 KC(5), KC won
  assert.ok(decided.classList.contains('scoreboard-card'));
  assert.ok(decided.classList.contains('is-final'));
  assert.equal(rowPart(decided, 'scoreboard-status').textContent, 'Royals win 2-0');

  const [bal, kc] = cardRows(decided);
  const team = rowPart(bal, 'scoreboard-team');
  assert.deepEqual(team.children.map(baseClasses), ['scoreboard-team-logo', 'scoreboard-team-rank', 'scoreboard-team-abbr', 'scoreboard-team-total']);
  assert.equal(rowPart(bal, 'scoreboard-team-logo').src, 'MMM-Scores/logo/mlb/BAL.png?v=2');
  assert.equal(rowPart(bal, 'scoreboard-team-rank').textContent, '4');
  assert.equal(rowPart(bal, 'scoreboard-team-abbr').textContent, 'BAL');
  assert.equal(rowPart(bal, 'scoreboard-team-total').textContent, '0');
  assert.equal(rowPart(kc, 'scoreboard-team-total').textContent, '2');
  assert.ok(bal.classList.contains('loser'), 'BAL lost, so its row is dimmed like a scoreboard loser');
  assert.ok(!kc.classList.contains('loser'));

  const live = cards[1]; // HOU 1 - 1 DET, live
  assert.ok(live.classList.contains('is-live'));
  assert.ok(rowPart(live, 'scoreboard-status').classList.contains('live'));
  assert.ok(rowPart(live, 'scoreboard-team-total').classList.contains('live'));
});

test('a projected series card is a preview card with no wins', () => {
  const definition = loadModuleDefinition();
  const instance = createInstance(definition, { currentExtras: { playoffs: mlbFixture } });

  const projected = seriesCards(instance._buildPlayoffScreen('mlb_playoffs'))[2]; // NL seed-derived matchup
  assert.ok(projected.classList.contains('is-preview'));
  assert.equal(rowPart(projected, 'scoreboard-status').textContent, 'Projected');
  for (const row of cardRows(projected)) {
    assert.equal(rowPart(row, 'scoreboard-team-total').textContent, '');
  }
});

test('bracket slot rows order seed, logo, then right-aligned wins', () => {
  const definition = loadModuleDefinition();
  const instance = createInstance(definition, { currentExtras: { playoffs: mlbFixture } });

  const screen = instance._buildPlayoffScreen('mlb_playoffs');
  const slotRows = dom.findAll(screen, (n) => baseClasses(n) === 'playoff-slot-row');
  const balKcRow = slotRows.find((r) => r.children.some((c) => c.innerText === '(4)'));

  assert.deepEqual(balKcRow.children.map(baseClasses), ['playoff-seed', 'playoff-slot-logo', 'playoff-slot-wins']);
});

test('a decided slot dims the loser’s row and logo', () => {
  const definition = loadModuleDefinition();
  const decidedFixture = {
    seeds: { AL: {}, NL: {} },
    names: {},
    series: [{ round: 'F', league: 'AL', best_of: 3, teams: ['BAL', 'KC'], wins: { BAL: 0, KC: 2 }, live: false, winner: 'KC' }]
  };
  const instance = createInstance(definition, { currentExtras: { playoffs: decidedFixture } });

  const screen = instance._buildPlayoffScreen('mlb_playoffs');
  const dimmedRows = dom.findAll(screen, (n) => n.className.split(' ').includes('playoff-dim') && n.className.includes('playoff-slot-row'));
  assert.equal(dimmedRows.length, 1);
  const dimmedLogo = dimmedRows[0].children.find((c) => c.className && c.className.includes('playoff-slot-logo'));
  assert.ok(dimmedLogo.className.includes('playoff-dim-logo'));
});

test('playoff screens use the module header for their title, like the scoreboards', () => {
  const definition = loadModuleDefinition();
  for (const [league, title] of [['mlb_playoffs', 'MLB Playoffs'], ['nhl_playoffs', 'NHL Playoffs'], ['nba_playoffs', 'NBA Playoffs'], ['mls_playoffs', 'MLS Cup Playoffs']]) {
    const instance = createInstance(definition, { _getLeague() { return league; } });
    instance.config.showTitle = true;
    assert.equal(instance.getHeader(), title);
    instance.config.showTitle = false;
    assert.equal(instance.getHeader(), null);
  }
});

test('MLS playoff screen renders the 16-team bracket with MLS logos and a single-match status', () => {
  const definition = loadModuleDefinition();
  const seeds = { SD: 1, VAN: 2, LAFC: 3, MIN: 4, SEA: 5, ATX: 6, POR: 7, RSL: 8, PHI: 1, CIN: 2, CLB: 3, ORL: 4, CLT: 5, NYC: 6, NY: 7, MIA: 9 };
  const done = (conference, position, top, bottom) => ({
    round: 1, conference, position, best_of: 3, teams: [top, bottom], wins: { [top]: 2, [bottom]: 0 }, winner: top, live: false, next_start: null
  });
  const data = {
    seeds,
    names: { PHI: 'Philadelphia', ORL: 'Orlando' },
    wildcard: [],
    series: [
      done('east', 0, 'PHI', 'MIA'), done('east', 1, 'ORL', 'CLT'), done('east', 2, 'CLB', 'NYC'), done('east', 3, 'CIN', 'NY'),
      done('west', 0, 'SD', 'RSL'), done('west', 1, 'MIN', 'SEA'), done('west', 2, 'LAFC', 'ATX'), done('west', 3, 'VAN', 'POR'),
      { round: 2, conference: 'east', position: 0, best_of: 1, teams: ['PHI', 'ORL'], wins: { PHI: 1, ORL: 1 }, pk: { PHI: 2, ORL: 4 }, winner: 'ORL', live: false, next_start: null }
    ]
  };
  const instance = createInstance(definition, { currentExtras: { playoffs: data } });
  const screen = instance._buildPlayoffScreen('mls_playoffs');
  assert.equal(screen.className, 'playoff-screen playoff-screen-mls');

  const labels = findAllExact(screen, 'playoff-col-label').map((n) => n.innerText);
  assert.deepEqual(labels, ['R1', 'SF', 'CF', 'Cup', 'CF', 'SF', 'R1']);

  const logos = dom.findAll(screen, (n) => /^playoff-slot-logo/.test(n.className || '')).map((n) => n.src);
  assert.ok(logos.includes('MMM-Scores/logo/mls/RBNY.png?v=2'), 'NY maps to the RBNY logo file');
  assert.ok(logos.includes('MMM-Scores/logo/mls/PHI.png?v=2'));

  const heading = findAllExact(screen, 'playoff-series-heading')[0].innerText;
  assert.equal(heading, 'Conference Semifinals');
  const statuses = dom.findAll(screen, (n) => n.classList.contains('scoreboard-status')).map((n) => n.textContent);
  assert.ok(statuses.includes('Orlando win 1-1 (4-2 PK)'));
});
