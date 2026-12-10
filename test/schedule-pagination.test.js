const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createModuleDefinition(timers = {}) {
  let definition;
  const source = fs.readFileSync(path.join(__dirname, '..', 'MMM-Scores.js'), 'utf8');
  const context = {
    ...timers,
    Module: {
      register(_name, moduleDefinition) {
        definition = moduleDefinition;
      }
    }
  };

  vm.runInNewContext(source, context, { filename: 'MMM-Scores.js' });
  return definition;
}

function createModuleInstance(overrides = {}) {
  const definition = createModuleDefinition();
  return Object.assign(Object.create(definition), {
    config: Object.assign({}, definition.defaults, overrides.config || {}),
    gamesByLeague: overrides.gamesByLeague || {},
    scheduleGamesByLeague: overrides.scheduleGamesByLeague || {},
    loadedLeagues: { nba: true },
    extrasByLeague: {},
    _leagueRotation: ['nba'],
    _activeLeagueIndex: 0,
    currentScreen: overrides.currentScreen || 0,
    totalGamePages: 1,
    _scoreboardPageCount: 0,
    _layoutScale: 1
  });
}

test('next-day schedule games are counted across all scoreboard pages', () => {
  const scheduleGames = Array.from({ length: 17 }, (_, index) => ({ id: `schedule-${index}` }));
  const instance = createModuleInstance({
    config: { scoreboardColumns: 4, gamesPerColumn: 4 },
    gamesByLeague: { nba: [] },
    scheduleGamesByLeague: { nba: scheduleGames }
  });

  instance._applyActiveLeagueState();

  assert.equal(instance._gamesPerPage, 16);
  assert.equal(instance._scoreboardPageCount, 0);
  assert.equal(instance.totalGamePages, 2);
});

test('schedule pagination is added after current scoreboard pages', () => {
  const scoreGames = Array.from({ length: 17 }, (_, index) => ({ id: `score-${index}` }));
  const scheduleGames = Array.from({ length: 33 }, (_, index) => ({ id: `schedule-${index}` }));
  const instance = createModuleInstance({
    config: { scoreboardColumns: 4, gamesPerColumn: 4 },
    gamesByLeague: { nba: scoreGames },
    scheduleGamesByLeague: { nba: scheduleGames }
  });

  instance._applyActiveLeagueState();

  assert.equal(instance._gamesPerPage, 16);
  assert.equal(instance._scoreboardPageCount, 2);
  assert.equal(instance.totalGamePages, 5);
});

test('schedule pages carry their label in the module header, not an extra body line', () => {
  const scoreGames = Array.from({ length: 3 }, (_, index) => ({ id: `score-${index}` }));
  const scheduleGames = Array.from({ length: 8 }, (_, index) => ({ id: `schedule-${index}` }));
  const instance = createModuleInstance({
    config: { scoreboardColumns: 2, gamesPerColumn: 4, showTitle: true },
    gamesByLeague: { nba: scoreGames },
    scheduleGamesByLeague: { nba: scheduleGames }
  });
  instance._getLeague = () => 'nba';
  instance._applyActiveLeagueState();

  instance.currentScreen = 0;
  assert.equal(instance.getHeader(), 'NBA Scoreboard');

  instance.currentScreen = instance._scoreboardPageCount;
  assert.equal(instance.getHeader(), "Today's NBA Schedule");

  instance.config.showTitle = false;
  assert.equal(instance.getHeader(), null);
});



test('rotation shortens only loaded empty scoreboards by 40 percent', () => {
  let delay;
  const definition = createModuleDefinition({
    setTimeout(_callback, ms) { delay = ms; return 1; },
    clearTimeout() {}
  });
  const instance = Object.assign(Object.create(definition), {
    config: { rotateIntervalScores: 20000 },
    _getLeague: () => 'nba',
    loadedGames: true,
    games: [],
    scheduleGamesByLeague: {}
  });
  instance._scheduleRotate();
  assert.equal(delay, 12000);
  instance.games = [{}];
  instance._scheduleRotate();
  assert.equal(delay, 20000);
  instance.games = [];
  instance.scheduleGamesByLeague.nba = [{}];
  instance._scheduleRotate();
  assert.equal(delay, 20000);
  instance.scheduleGamesByLeague = {};
  instance.loadedGames = false;
  instance._scheduleRotate();
  assert.equal(delay, 20000);
  instance.loadedGames = true;
  instance._getLeague = () => 'ncaafbs_playoffs';
  instance._scheduleRotate();
  assert.equal(delay, 20000);
});
