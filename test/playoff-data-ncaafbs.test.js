const test = require('node:test');
const assert = require('node:assert/strict');
const Cfp = require('../playoff-data-ncaafbs');
const Lib = require('../playoff-bracket-shared');

// Seed -> team code for a 12-team field.
const FIELD = { 1: 'IND', 2: 'OSU', 3: 'UGA', 4: 'TEX', 5: 'ORE', 6: 'MIA', 7: 'OU', 8: 'ND', 9: 'BAMA', 10: 'TAMU', 11: 'OLE', 12: 'JMU' };

const bySeed = Object.keys(FIELD).reduce((m, s) => { m[FIELD[s]] = Number(s); return m; }, {});

function rankingsPayload() {
  return {
    rankings: [
      { name: 'AP Top 25', ranks: [{ current: 1, team: { abbreviation: 'XXX' } }] },
      {
        name: 'College Football Playoff',
        // out of order on purpose
        ranks: Object.keys(FIELD).reverse().concat(['13']).map((seed) => ({
          current: Number(seed),
          team: { abbreviation: seed === '13' ? 'BYU' : FIELD[seed], shortDisplayName: `${FIELD[seed] || 'BYU'} U`, logo: `https://logos.test/${FIELD[seed] || 'BYU'}.png` }
        }))
      }
    ]
  };
}

let nextId = 1;
function game(headline, away, home, opts = {}) {
  const state = opts.state || 'post';
  const comp = (code, side, score, winner) => ({
    homeAway: side,
    score: score == null ? undefined : String(score),
    winner,
    curatedRank: opts.seeds ? { current: opts.seeds[code] } : undefined,
    team: { abbreviation: code, shortDisplayName: `${code} U`, logo: `https://logos.test/${code}.png` }
  });
  const status = { type: { state, completed: state === 'post', shortDetail: opts.detail || 'Final' } };
  return {
    id: String(nextId++),
    date: opts.date || '2026-12-20T17:00:00Z',
    season: { type: 3 },
    competitions: [{
      date: opts.date || '2026-12-20T17:00:00Z',
      status,
      notes: [{ type: 'event', headline }],
      competitors: [
        comp(away, 'away', opts.as, opts.winner === away),
        comp(home, 'home', opts.hs, opts.winner === home)
      ]
    }]
  };
}



test('resolves the season from the date', () => {
  assert.equal(Cfp.resolveSeason(new Date(2026, 11, 7)), 2026);
  assert.equal(Cfp.resolveSeason(new Date(2027, 0, 10)), 2026);
});

test('maps playoff headlines to rounds and ignores bowls', () => {
  assert.equal(Cfp.roundFromHeadline('College Football Playoff First Round'), 'F');
  assert.equal(Cfp.roundFromHeadline('Rose Bowl Game - College Football Playoff Quarterfinal'), 'Q');
  assert.equal(Cfp.roundFromHeadline('Peach Bowl - CFP Semifinal'), 'S');
  assert.equal(Cfp.roundFromHeadline('College Football Playoff National Championship'), 'C');
  assert.equal(Cfp.roundFromHeadline('Fenway Bowl'), null);
});

test('rankings give the projected top-12 seeds and names/logos', () => {
  const info = Cfp.seedsFromRankings(rankingsPayload());
  assert.deepEqual(info.seeds, bySeed);
  assert.equal(info.names.IND, 'IND U');
  assert.equal(info.logos.OSU, 'https://logos.test/OSU.png');
  assert.equal(info.seeds.XXX, undefined, 'AP poll is not used');
});

test('projected bracket before any game is published', () => {
  const data = Cfp.buildNcaafbsPlayoffs(Cfp.seedsFromRankings(rankingsPayload()), [], 2026);
  assert.deepEqual(data.series, []);
  const view = Lib.buildPlayoffView('ncaafbs', data);
  assert.equal(view.heading, 'Projected First Round');
  assert.equal(view.projected, true);
  const [left, right] = [view.bracket.sides.left, view.bracket.sides.right];
  assert.deepEqual(left.F.map((s) => s.teams), [['ND', 'BAMA'], ['ORE', 'JMU']]);
  assert.deepEqual(right.F.map((s) => s.teams), [['OU', 'TAMU'], ['MIA', 'OLE']]);
  assert.deepEqual(left.Q.map((s) => s.teams), [['IND', null], ['TEX', null]]);
  assert.deepEqual(right.Q.map((s) => s.teams), [['OSU', null], ['UGA', null]]);
  assert.equal(view.bracket.columns.length, 7);
  assert.deepEqual(view.bracket.columnLabels, ['R1', 'QF', 'SF', 'Final', 'SF', 'QF', 'R1']);
  assert.equal(view.seriesList.length, 4);
});

test('first round complete, quarterfinals scheduled and live', () => {
  const g = (hl, a, h, o) => game(hl, a, h, Object.assign({ seeds: bySeed }, o));
  // Feed lists the visitor first; the bracket must still put the better seed on top.
  const events = [
    g('College Football Playoff First Round', 'JMU', 'ORE', { as: 10, hs: 31, winner: 'ORE', date: '2026-12-19T17:00:00Z' }),
    g('College Football Playoff First Round', 'BAMA', 'ND', { as: 24, hs: 17, winner: 'BAMA', date: '2026-12-19T21:00:00Z' }),
    g('College Football Playoff First Round', 'TAMU', 'OU', { as: 7, hs: 21, winner: 'OU', date: '2026-12-20T17:00:00Z' }),
    g('College Football Playoff First Round', 'OLE', 'MIA', { as: 3, hs: 10, winner: 'MIA', date: '2026-12-20T21:00:00Z' }),
    g('Cotton Bowl - College Football Playoff Quarterfinal', 'ORE', 'TEX', { state: 'in', as: 14, hs: 17, detail: '4:12 - 3rd', date: '2026-12-31T18:00:00Z' }),
    g('Sugar Bowl - College Football Playoff Quarterfinal', 'BAMA', 'IND', { state: 'pre', date: '2027-01-01T01:00:00Z' }),
    game('Regular Fenway Bowl', 'AAA', 'BBB')
  ];
  const data = Cfp.buildNcaafbsPlayoffs(Cfp.seedsFromRankings(rankingsPayload()), events.map(Cfp.gameFromEvent).filter(Boolean), 2026);
  assert.equal(data.series.length, 6);
  assert.equal(data.seeds.ORE, 5);

  const view = Lib.buildPlayoffView('ncaafbs', data);
  assert.equal(view.heading, 'Quarterfinals');
  assert.equal(view.projected, false);

  const left = view.bracket.sides.left;
  assert.deepEqual(left.F.map((s) => s.winner), ['BAMA', 'ORE']);
  assert.deepEqual(left.F[1].teams, ['ORE', 'JMU'], 'seed 5 above seed 12');
  assert.deepEqual(left.F[1].wins, [31, 10]);
  // Bye seed on top, first-round winner below.
  assert.deepEqual(left.Q[0].teams, ['IND', 'BAMA']);
  assert.deepEqual(left.Q[1].teams, ['TEX', 'ORE']);
  assert.deepEqual(left.Q[1].wins, [17, 14]);
  assert.equal(left.Q[0].series.not_started, true);
  assert.deepEqual(left.Q[0].wins, [null, null]);
  // Right side quarterfinals are known from first-round winners only.
  assert.deepEqual(view.bracket.sides.right.Q.map((s) => s.teams), [['OSU', 'OU'], ['UGA', 'MIA']]);

  const status = Lib.seriesStatus(left.Q[1].series, data.names, 'America/Chicago');
  assert.deepEqual(status, { text: 'LIVE · 4:12 - 3rd', cls: 'live' });
  assert.equal(Lib.seriesStatus(left.F[0].series, data.names).text, 'BAMA U win 24-17');
});

test('semifinals and a champion', () => {
  const g = (hl, a, h, as, hs, winner, date) => game(hl, a, h, { seeds: bySeed, as, hs, winner, date });
  const events = [
    g('College Football Playoff Quarterfinal', 'ORE', 'IND', 7, 28, 'IND', '2026-12-31T18:00:00Z'),
    g('College Football Playoff Quarterfinal', 'ND', 'TEX', 7, 28, 'TEX', '2026-12-31T21:00:00Z'),
    g('College Football Playoff Semifinal', 'TEX', 'IND', 10, 20, 'IND', '2027-01-08T01:00:00Z'),
    g('College Football Playoff National Championship', 'OSU', 'IND', 14, 35, 'IND', '2027-01-19T01:00:00Z')
  ];
  const data = Cfp.buildNcaafbsPlayoffs(Cfp.seedsFromRankings(rankingsPayload()), events.map(Cfp.gameFromEvent), 2026);
  const view = Lib.buildPlayoffView('ncaafbs', data);
  assert.equal(view.bracket.champion, 'IND');
  assert.equal(view.heading, 'National Championship');
  assert.deepEqual(view.bracket.final.teams, ['IND', 'OSU'], 'left semifinal winner on top');
  assert.deepEqual(view.bracket.sides.left.S[0].teams, ['IND', 'TEX']);
});

test('placeholder teams are skipped', () => {
  const event = game('College Football Playoff Semifinal', 'TBD', 'TEX', {});
  assert.equal(Cfp.gameFromEvent(event), null);
});

test('fetch reads rankings and the postseason window, tolerating a rankings failure', async () => {
  const requested = [];
  const events = [game('College Football Playoff First Round', 'JMU', 'ORE', { as: 10, hs: 31, winner: 'ORE', seeds: bySeed })];
  const fetchJson = async (url) => {
    requested.push(url);
    if (/rankings/.test(url)) throw new Error('rankings down');
    return { events: url.includes('dates=202612') ? events : [] };
  };
  const data = await Cfp.fetchNcaafbsPlayoffs({ fetchJson, now: new Date(2026, 11, 20) });
  assert.ok(requested.some((u) => u.includes('dates=202612') && u.includes('groups=80')));
  assert.ok(requested.some((u) => u.includes('dates=202701') && u.includes('groups=80')));
  assert.ok(requested.every((u) => !u.includes('1201-')));
  assert.equal(data.series.length, 1);
  assert.equal(data.seeds.ORE, 5);

  await assert.rejects(() => Cfp.fetchNcaafbsPlayoffs({ fetchJson: async () => { throw new Error('boom'); }, now: new Date(2026, 11, 20) }), /boom/);
});

