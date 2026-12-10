const test = require('node:test');
const assert = require('node:assert/strict');
const Mls = require('../playoff-data-mls');
const Lib = require('../playoff-bracket-shared');

const EAST = ['PHI', 'CIN', 'CLB', 'ORL', 'CLT', 'NYC', 'NY', 'CHI', 'MIA', 'ATL', 'TOR', 'NE', 'DC', 'MTL', 'NSH'];
const WEST = ['SD', 'VAN', 'LAFC', 'MIN', 'SEA', 'ATX', 'POR', 'RSL', 'COL', 'HOU', 'DAL', 'SKC', 'SJ', 'STL', 'LA'];

// Entries deliberately out of order: seeds come from the playoffSeed stat.
function standingsPayload() {
  const group = (name, codes) => ({
    name,
    standings: {
      entries: codes.slice().reverse().map((code, i) => ({
        team: { abbreviation: code, shortDisplayName: code + ' City' },
        stats: [
          { name: 'playoffSeed', value: codes.length - i },
          { name: 'points', value: 40 + i },
          { name: 'gamesPlayed', value: 34 }
        ]
      }))
    }
  });
  return { children: [group('Eastern Conference', EAST), group('Western Conference', WEST)] };
}

let nextId = 1;
function match(date, home, away, opts = {}) {
  const state = opts.state || 'post';
  const completed = state === 'post';
  const comp = (code, score, pk) => {
    const c = { homeAway: code === home ? 'home' : 'away', team: { abbreviation: code, shortDisplayName: code + ' City' } };
    if (score != null) c.score = String(score);
    if (pk != null) c.shootoutScore = pk;
    return c;
  };
  const status = { type: { state, completed, shortDetail: completed ? 'FT' : 'Scheduled' } };
  return {
    id: String(nextId++),
    date,
    season: opts.slug ? { slug: opts.slug } : undefined,
    competitions: [{
      id: String(nextId),
      date,
      status,
      competitors: [
        comp(home, opts.hs, opts.hpk),
        comp(away, opts.as, opts.apk)
      ]
    }]
  };
}

// A full regular-season matchday (Decision Day) so playoff matches can be
// told apart by date when the feed has no post-season marker.
function decisionDay(date) {
  const events = [];
  for (let i = 0; i < 14; i += 1) {
    const list = i % 2 ? EAST : WEST;
    events.push(match(date, list[i % 7], list[14 - (i % 7)], { hs: 1, as: 0 }));
  }
  // A regular-season meeting between the East 4 and 5 seeds on Decision Day
  // must not count as a Round One game.
  events.push(match('2026-10-25T01:30:00Z', 'ORL', 'CLT', { hs: 3, as: 0 }));
  return events;
}

test('resolveSeason keeps January on the previous season', () => {
  assert.equal(Mls.resolveSeason(new Date('2027-01-10T12:00:00Z')), 2026);
  assert.equal(Mls.resolveSeason(new Date('2026-12-06T12:00:00Z')), 2026);
  assert.equal(Mls.resolveSeason(new Date('2026-03-01T12:00:00Z')), 2026);
});

test('seedsFromStandings seeds the top nine per conference from playoffSeed', () => {
  const seeds = Mls.seedsFromStandings(standingsPayload());
  assert.equal(seeds.east.PHI, 1);
  assert.equal(seeds.east.MIA, 9);
  assert.equal(seeds.east.ATL, undefined);
  assert.equal(seeds.west.SD, 1);
  assert.equal(seeds.west.COL, 9);
  assert.equal(seeds.names.NYC, 'NYC City');
});

test('seedsFromStandings falls back to points when there is no seed stat', () => {
  const payload = {
    children: [{
      name: 'Eastern Conference',
      standings: { entries: ['A', 'B', 'C'].map((code, i) => ({ team: { abbreviation: code }, stats: [{ name: 'points', value: i * 10 }] })) }
    }]
  };
  const seeds = Mls.seedsFromStandings(payload);
  assert.deepEqual(seeds.east, { C: 1, B: 2, A: 3 });
});

test('matchFromEvent reads the shootout winner of a drawn match', () => {
  const m = Mls.matchFromEvent(match('2026-10-29T00:00:00Z', 'CHI', 'MIA', { hs: 1, as: 1, hpk: 3, apk: 4 }));
  assert.equal(m.final, true);
  assert.equal(m.winner, 'MIA');
  assert.deepEqual(m.pk, { CHI: 3, MIA: 4 });
});

test('playoffMatches drops Decision Day (and its late UTC kickoffs) but keeps later matches', () => {
  const events = decisionDay('2026-10-24T22:00:00Z').concat([
    match('2026-10-29T00:00:00Z', 'CHI', 'MIA', { hs: 2, as: 0 })
  ]);
  const kept = Mls.playoffMatches(events.map(Mls.matchFromEvent));
  assert.equal(kept.length, 1);
  assert.deepEqual(kept[0].teams, ['CHI', 'MIA']);
});

test('playoffMatches honors explicit season slugs over the date rule', () => {
  const kept = Mls.playoffMatches([
    match('2026-09-01T00:00:00Z', 'CHI', 'MIA', { hs: 1, as: 0, slug: 'post-season' }),
    match('2026-12-01T00:00:00Z', 'NE', 'DC', { hs: 1, as: 0, slug: 'regular-season' })
  ].map(Mls.matchFromEvent));
  assert.deepEqual(kept.map((m) => m.teams.join('-')), ['CHI-MIA']);
});

function fullPlayoffs() {
  const events = decisionDay('2026-10-24T22:00:00Z').concat([
    // Wild Card: East 8 CHI v 9 MIA (MIA on PKs); West 8 RSL v 9 COL.
    match('2026-10-29T00:00:00Z', 'CHI', 'MIA', { hs: 1, as: 1, hpk: 3, apk: 4 }),
    match('2026-10-29T02:00:00Z', 'RSL', 'COL', { hs: 2, as: 0 }),
    // East Round One: PHI sweeps MIA; ORL v CLT goes three; CLB 2-0 NYC; CIN v NY 1-1, game 3 scheduled.
    match('2026-11-01T00:00:00Z', 'PHI', 'MIA', { hs: 2, as: 0 }),
    match('2026-11-08T00:00:00Z', 'MIA', 'PHI', { hs: 0, as: 1 }),
    match('2026-11-01T00:00:00Z', 'ORL', 'CLT', { hs: 1, as: 0 }),
    match('2026-11-08T00:00:00Z', 'CLT', 'ORL', { hs: 2, as: 1 }),
    match('2026-11-12T00:00:00Z', 'ORL', 'CLT', { hs: 2, as: 2, hpk: 5, apk: 4 }),
    match('2026-11-02T00:00:00Z', 'CLB', 'NYC', { hs: 3, as: 1 }),
    match('2026-11-09T00:00:00Z', 'NYC', 'CLB', { hs: 0, as: 2 }),
    match('2026-11-02T00:00:00Z', 'CIN', 'NY', { hs: 1, as: 0 }),
    match('2026-11-09T00:00:00Z', 'NY', 'CIN', { hs: 2, as: 1 }),
    match('2026-11-13T00:00:00Z', 'CIN', 'NY', { state: 'pre' })
  ]);
  return { standings: standingsPayload(), scoreboard: { events } };
}

async function fetchFixture(fixture) {
  const urls = [];
  const data = await Mls.fetchMlsPlayoffs({
    now: new Date('2026-11-12T12:00:00Z'),
    async fetchJson(url) {
      urls.push(url);
      return /standings/.test(url) ? fixture.standings : fixture.scoreboard;
    }
  });
  return { data, urls };
}

test('fetchMlsPlayoffs builds Round One series from seeds and match results', async () => {
  const { data, urls } = await fetchFixture(fullPlayoffs());
  assert.deepEqual(urls, [
    'https://site.api.espn.com/apis/v2/sports/soccer/usa.1/standings?season=2026',
    'https://site.api.espn.com/apis/site/v2/sports/soccer/usa.1/scoreboard?dates=202610&limit=500',
    'https://site.api.espn.com/apis/site/v2/sports/soccer/usa.1/scoreboard?dates=202611&limit=500',
    'https://site.api.espn.com/apis/site/v2/sports/soccer/usa.1/scoreboard?dates=202612&limit=500'
  ]);

  const east = data.wildcard.find((s) => s.conference === 'east');
  assert.equal(east.winner, 'MIA');
  assert.deepEqual(east.pk, { CHI: 3, MIA: 4 });

  const r1 = (pos) => data.series.find((s) => s.round === 1 && s.conference === 'east' && s.position === pos);
  assert.deepEqual(r1(0).teams, ['PHI', 'MIA']);
  assert.equal(r1(0).winner, 'PHI');
  assert.deepEqual(r1(0).wins, { PHI: 2, MIA: 0 });
  assert.equal(r1(0).best_of, 3);

  // 4 v 5: the Decision Day meeting is ignored, so ORL wins 2-1 (game 3 on PKs).
  assert.deepEqual(r1(1).teams, ['ORL', 'CLT']);
  assert.deepEqual(r1(1).wins, { ORL: 2, CLT: 1 });
  assert.equal(r1(1).winner, 'ORL');

  // 2 v 7: CIN v NY level at 1-1 with game 3 scheduled.
  assert.deepEqual(r1(3).teams, ['CIN', 'NY']);
  assert.equal(r1(3).winner, null);
  assert.equal(r1(3).next_game, 3);
  assert.equal(r1(3).next_start, '2026-11-13T00:00:00Z');

  // PHI and ORL both won, so the first East semifinal is set but unplayed.
  const sf = data.series.find((s) => s.round === 2 && s.conference === 'east' && s.position === 0);
  assert.deepEqual(sf.teams, ['PHI', 'ORL']);
  assert.equal(sf.projected, true);
});

test('fetchMlsPlayoffs rejects standings without two nine-team conference tables', async () => {
  await assert.rejects(
    Mls.fetchMlsPlayoffs({ async fetchJson() { return { children: [] }; } }),
    /standings had no usable conference tables/
  );
});

test('MLS view: Round One heading, West on the left, and the Wild Card winner in the 1 seed slot', async () => {
  const { data } = await fetchFixture(fullPlayoffs());
  const view = Lib.buildPlayoffView('mls', data);

  assert.equal(view.currentRound, 1);
  assert.equal(view.heading, 'Round One · Best of 3');
  assert.deepEqual(Array.from(view.bracket.columnLabels), ['R1', 'SF', 'CF', 'Cup', 'CF', 'SF', 'R1']);
  assert.equal(view.bracket.leftLabel, 'WEST');

  const eastR1 = view.bracket.sides.east[1];
  assert.deepEqual(eastR1[0].teams, ['PHI', 'MIA']);
  assert.equal(view.bracket.seeds.MIA, 9);

  const eastSf = view.bracket.sides.east[2][0];
  assert.deepEqual(eastSf.teams, ['PHI', 'ORL']);
});

test('MLS view: an unfinished Wild Card is the current round, listed West then East', () => {
  const data = Mls.buildMlsPlayoffs(
    Mls.seedsFromStandings(standingsPayload()),
    [Mls.matchFromEvent(match('2026-10-29T00:00:00Z', 'CHI', 'MIA', { hs: 2, as: 0 })),
      Mls.matchFromEvent(match('2026-10-30T02:00:00Z', 'RSL', 'COL', { state: 'pre' }))],
    2026
  );
  const view = Lib.buildPlayoffView('mls', data);
  assert.equal(view.currentRound, 0);
  assert.equal(view.heading, 'Wild Card');
  assert.deepEqual(view.seriesList.map((slot) => slot.teams.join('-')), ['RSL-COL', 'CHI-MIA']);
});

test('MLS view: before any playoff match the bracket is projected from the standings', () => {
  const data = Mls.buildMlsPlayoffs(Mls.seedsFromStandings(standingsPayload()), [], 2026);
  const view = Lib.buildPlayoffView('mls', data);
  assert.equal(view.projected, true);
  assert.equal(view.heading, 'Projected Round One');
  assert.deepEqual(view.bracket.sides.east[1][0].teams, ['PHI', null]);
  assert.deepEqual(view.bracket.sides.east[1][3].teams, ['CIN', 'NY']);
});

test('MLS seriesStatus: single matches show the score, PKs, LIVE and Date TBD', () => {
  const names = { MIA: 'Miami', CHI: 'Chicago' };
  assert.deepEqual(
    Lib.seriesStatus({ best_of: 1, teams: ['CHI', 'MIA'], wins: { CHI: 1, MIA: 1 }, pk: { CHI: 3, MIA: 4 }, winner: 'MIA' }, names),
    { text: 'Miami win 1-1 (4-3 PK)', cls: 'win' }
  );
  assert.deepEqual(
    Lib.seriesStatus({ best_of: 1, teams: ['CHI', 'MIA'], wins: { CHI: 2, MIA: 0 }, winner: 'CHI' }, names),
    { text: 'Chicago win 2-0', cls: 'win' }
  );
  assert.deepEqual(Lib.seriesStatus({ best_of: 1, teams: ['CHI', 'MIA'], wins: {}, live: true }, names), { text: 'LIVE', cls: 'live' });
  assert.deepEqual(Lib.seriesStatus({ best_of: 1, teams: ['CHI', 'MIA'], wins: {} }, names), { text: 'Date TBD', cls: 'normal' });
  assert.equal(Lib.roundHeading('mls', 4, false), 'MLS Cup');
});

test('MLS view: a scheduled single match shows no score until kickoff', () => {
  const data = Mls.buildMlsPlayoffs(
    Mls.seedsFromStandings(standingsPayload()),
    [Mls.matchFromEvent(match('2026-10-29T00:00:00Z', 'CHI', 'MIA', { state: 'pre' })),
      Mls.matchFromEvent(match('2026-10-30T02:00:00Z', 'RSL', 'COL', { state: 'pre' }))],
    2026
  );
  const view = Lib.buildPlayoffView('mls', data);
  assert.equal(view.currentRound, 0);
  assert.deepEqual(Array.from(view.seriesList[1].wins), [null, null]);
  assert.equal(view.seriesList[1].series.next_start, '2026-10-29T00:00:00Z');
});

test('MLS view: finished Wild Cards hand over to Projected Round One before its matches are published', () => {
  const data = Mls.buildMlsPlayoffs(
    Mls.seedsFromStandings(standingsPayload()),
    [Mls.matchFromEvent(match('2026-10-29T00:00:00Z', 'CHI', 'MIA', { hs: 2, as: 0 })),
      Mls.matchFromEvent(match('2026-10-30T02:00:00Z', 'RSL', 'COL', { hs: 0, as: 1 }))],
    2026
  );
  const view = Lib.buildPlayoffView('mls', data);
  assert.equal(view.currentRound, 1);
  assert.equal(view.heading, 'Projected Round One');
  assert.deepEqual(Array.from(view.bracket.sides.east[1][0].teams), ['PHI', 'CHI']);
  assert.deepEqual(Array.from(view.bracket.sides.west[1][0].teams), ['SD', 'COL']);
});

test('MLS view: the Wild Card stays current while the other conference\'s match is unpublished', () => {
  const data = Mls.buildMlsPlayoffs(
    Mls.seedsFromStandings(standingsPayload()),
    [Mls.matchFromEvent(match('2026-10-29T00:00:00Z', 'CHI', 'MIA', { hs: 2, as: 0 }))],
    2026
  );
  const view = Lib.buildPlayoffView('mls', data);
  assert.equal(view.currentRound, 0);
  assert.equal(view.heading, 'Wild Card');
  assert.deepEqual(view.seriesList.map((slot) => slot.teams.join('-')), ['RSL-COL', 'CHI-MIA']);
});

// Regression test against real ESPN data (2026 season, captured Dec 10, 2026,
// after the Conference Semifinals). ESPN rejects date ranges on this
// scoreboard, so a range URL here returns 400 exactly like the live API.
test('real ESPN 2026 data: monthly fetches rebuild the actual bracket', async () => {
  const fixture = require('./fixtures/espn-mls-2026-playoffs.json');
  const data = await Mls.fetchMlsPlayoffs({
    now: new Date('2026-12-10T12:00:00Z'),
    async fetchJson(url) {
      if (/standings/.test(url)) return fixture.standings;
      const month = /dates=2026(\d\d)(?:&|$)/.exec(url);
      if (!month) {
        const err = new Error('Failed to get events endpoint.');
        err.status = 400;
        throw err;
      }
      return fixture.months[month[1]];
    }
  });

  const find = (round, conference, position) =>
    data.series.find((s) => s.round === round && s.conference === conference && s.position === position);

  assert.deepEqual(data.wildcard.map((s) => [s.teams.join('-'), s.winner]), [['SEA-RSL', 'RSL'], ['ORL-CIN', 'CIN']]);
  assert.deepEqual(data.wildcard[0].pk, { SEA: 2, RSL: 4 });

  assert.deepEqual(find(1, 'east', 0).teams, ['NSH', 'CIN']);
  assert.equal(find(1, 'east', 0).winner, 'CIN');
  assert.deepEqual(find(1, 'east', 2).wins, { NE: 2, PHI: 1 });
  assert.deepEqual(find(1, 'west', 0).teams, ['VAN', 'RSL']);
  assert.equal(find(1, 'west', 3).winner, 'DAL');

  assert.equal(find(2, 'east', 0).winner, 'CLT');
  assert.equal(find(2, 'west', 1).winner, 'STL');

  const eastFinal = find(3, 'east', 0);
  assert.deepEqual(eastFinal.teams, ['CLT', 'NE']);
  assert.equal(eastFinal.winner, null);
  assert.equal(eastFinal.next_start, '2026-12-12T23:30Z');

  // No regular-season meeting leaks into the playoffs.
  assert.equal(data.series.filter((s) => s.round === 1).every((s) => s.winner), true);

  const view = Lib.buildPlayoffView('mls', data);
  assert.equal(view.currentRound, 3);
  assert.equal(view.heading, 'Conference Final');
  assert.deepEqual(view.seriesList.map((slot) => slot.teams.join('-')), ['VAN-STL', 'CLT-NE']);
});
