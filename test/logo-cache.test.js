const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { LogoCache, isValidLogoRequest, fileCandidates } = require('../logo-cache');

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('data')]);

function makeCache(responses, extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'logo-cache-'));
  const requested = [];
  const clock = { now: 1000 };
  const cache = new LogoCache(Object.assign({
    cacheDir: dir,
    baseUrl: 'https://example.test/standard/',
    ttlMs: 10000,
    missTtlMs: 5000,
    errorTtlMs: 2000,
    now: () => clock.now,
    async download(url) {
      requested.push(url);
      const r = responses[url];
      if (r instanceof Error) throw r;
      return r || { status: 404 };
    }
  }, extra));
  return { cache, dir, requested, clock };
}

test('validates folder and file name', () => {
  assert.ok(isValidLogoRequest('mlb', 'CUBS.png'));
  assert.ok(isValidLogoRequest('ncaa', 'TA&M.png'));
  assert.ok(isValidLogoRequest('mlb', 'Chinese Taipei.png'));
  assert.ok(!isValidLogoRequest('weather', 'x.png'));
  assert.ok(!isValidLogoRequest('mlb', '../x.png'));
  assert.ok(!isValidLogoRequest('mlb', '.hidden.png'));
  assert.ok(!isValidLogoRequest('mlb', 'a/b.png'));
  assert.ok(!isValidLogoRequest('mlb', 'a.gif'));
  assert.deepEqual(fileCandidates('Afc.png'), ['Afc.png', 'afc.png', 'AFC.png']);
});

test('downloads once, then serves from disk until the ttl expires', async () => {
  const { cache, requested, clock } = makeCache({ 'https://example.test/standard/mlb/CUBS.png': { status: 200, buffer: PNG } });
  const first = await cache.resolve('mlb', 'CUBS.png');
  assert.ok(fs.readFileSync(first).equals(PNG));
  await cache.resolve('mlb', 'CUBS.png');
  assert.equal(requested.length, 1);

  clock.now += 20000;
  fs.utimesSync(first, new Date(0), new Date(0)); // mtime is real time; make it look old
  await cache.resolve('mlb', 'CUBS.png');
  assert.equal(requested.length, 2, 'stale file is refreshed');
});

test('concurrent requests share one download', async () => {
  const { cache, requested } = makeCache({ 'https://example.test/standard/nhl/CHI.png': { status: 200, buffer: PNG } });
  const results = await Promise.all([cache.resolve('nhl', 'CHI.png'), cache.resolve('nhl', 'CHI.png')]);
  assert.equal(results[0], results[1]);
  assert.equal(requested.length, 1);
});

test('retries other letter cases and caches under the requested name', async () => {
  const { cache, requested, dir } = makeCache({ 'https://example.test/standard/nfl/AFC.png': { status: 200, buffer: PNG } });
  const file = await cache.resolve('nfl', 'afc.png');
  assert.equal(file, path.join(dir, 'nfl', 'afc.png'));
  assert.deepEqual(requested, ['https://example.test/standard/nfl/afc.png', 'https://example.test/standard/nfl/AFC.png']);
});

test('a missing logo returns null and is not re-requested until the miss ttl passes', async () => {
  const { cache, requested, clock } = makeCache({});
  assert.equal(await cache.resolve('mlb', 'NOPE.png'), null);
  const afterFirst = requested.length;
  assert.equal(await cache.resolve('mlb', 'NOPE.png'), null);
  assert.equal(requested.length, afterFirst);
  clock.now += 6000;
  await cache.resolve('mlb', 'NOPE.png');
  assert.ok(requested.length > afterFirst);
});

test('network failure serves a stale copy and returns null when nothing is cached', async () => {
  const url = 'https://example.test/standard/mls/CHI.png';
  const { cache, clock } = makeCache({ [url]: { status: 200, buffer: PNG } });
  const file = await cache.resolve('mls', 'CHI.png');
  fs.utimesSync(file, new Date(0), new Date(0));
  clock.now += 20000;
  cache.download = async () => { throw new Error('offline'); };
  assert.equal(await cache.resolve('mls', 'CHI.png'), file);
  assert.equal(await cache.resolve('mls', 'NEW.png'), null);
});

test('rejects non-PNG bodies and server errors', async () => {
  const { cache } = makeCache({
    'https://example.test/standard/mlb/BAD.png': { status: 200, buffer: Buffer.from('<html>') },
    'https://example.test/standard/mlb/ERR.png': { status: 500 }
  });
  assert.equal(await cache.resolve('mlb', 'BAD.png'), null);
  assert.equal(await cache.resolve('mlb', 'ERR.png'), null);
});

test('download failures are reported through onError', async () => {
  const errors = [];
  const url = 'https://example.test/standard/nhl/BOS.png';
  const { cache } = makeCache({ [url]: new Error('ENOTFOUND raw.githubusercontent.com') }, { onError: (m) => errors.push(m) });
  assert.equal(await cache.resolve('nhl', 'BOS.png'), null);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /nhl\/BOS\.png could not be downloaded \(ENOTFOUND raw\.githubusercontent\.com\)/);
});
