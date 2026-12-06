/* Node verification for Pump Survival pure logic, using the real 6 Dec snapshots. */
const fs = require('fs');
const path = require('path');
const { classifyPool, poolAgeHours, bucketFor, sectorWeighted7d, buildWeeklyNote } = require('../app.js');
const D = path.join(__dirname, '..', 'data');
const now = Date.parse('2026-12-06T08:00:00Z');
let fail = 0;
const check = (name, cond, extra = '') => {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (extra ? ' — ' + extra : ''));
  if (!cond) fail++;
};

const np = JSON.parse(fs.readFileSync(path.join(D, 'new_pools_2026-12-06.json'), 'utf8'));
const tp = JSON.parse(fs.readFileSync(path.join(D, 'trending_pools_2026-12-06.json'), 'utf8'));
const pools = [...np.data, ...tp.data];
check('new_pools has 20 pools', np.data.length === 20, `got ${np.data.length}`);
check('trending_pools has 20 pools', tp.data.length === 20, `got ${tp.data.length}`);
const pumpNew = np.data.filter(p => p.relationships.dex.data.id === 'pump-fun').length;
check('16/20 newest pools are pump-fun', pumpNew === 16, `got ${pumpNew}`);

// classification sanity: newest tiny pools mostly dead/zombie, trending pools all alive
const newVerdicts = np.data.map(classifyPool);
const trendVerdicts = tp.data.map(classifyPool);
check('trending pools all alive (survivorship bias, as documented)',
  trendVerdicts.every(v => v === 'alive'), trendVerdicts.join(','));
check('new pools contain dead/zombie (not all alive)',
  newVerdicts.some(v => v !== 'alive'), newVerdicts.join(','));

// age buckets
const ages = pools.map(p => poolAgeHours(p, now));
check('all pools have parseable creation times', ages.every(a => a !== null && a >= 0));
const buckets = {};
for (const a of ages) { const b = bucketFor(a); buckets[b.key] = (buckets[b.key] || 0) + 1; }
console.log('  age buckets:', JSON.stringify(buckets));
check('buckets span <1h to 30d+', Object.keys(buckets).length >= 4, JSON.stringify(buckets));

// sectors: real 7d weighted moves from snapshot market files
const cats = JSON.parse(fs.readFileSync(path.join(D, 'categories_2026-12-06.json'), 'utf8'));
const catById = Object.fromEntries(cats.map(c => [c.id, c]));
const sectors = [
  ['AI', 'artificial-intelligence'], ['DePIN', 'depin'], ['Payments', 'payment-solutions'],
  ['RWA', 'real-world-assets-rwa'], ['Memecoins', 'meme-token'], ['Solana Meme', 'solana-meme-coins'],
];
const stats = sectors.map(([label, id]) => {
  const coins = JSON.parse(fs.readFileSync(path.join(D, `markets_${id}_2026-12-06.json`), 'utf8'));
  return { label, mcap: catById[id].market_cap, ch24: catById[id].market_cap_change_24h, ch7: sectorWeighted7d(coins) };
});
for (const s of stats) console.log(`  ${s.label}: mcap=${s.mcap} ch24=${s.ch24} ch7=${s.ch7 === null ? 'null' : s.ch7.toFixed(2)}`);
check('all 6 sectors have market cap', stats.every(s => s.mcap > 0));
check('all 6 sectors have a 7d weighted move', stats.every(s => s.ch7 !== null));
check('RWA 24h outlier flagged in note',
  buildWeeklyNote(stats.map((s, i) => ({ ...s, key: ['ai', 'depin', 'payments', 'rwa', 'meme', 'solmeme'][i] })), '2026-12-06').some(l => l.startsWith('FLAG') && l.includes('RWA')));

// cohort file
const cohort = JSON.parse(fs.readFileSync(path.join(D, 'cohort-2026-12-06.json'), 'utf8'));
check('Day-0 cohort has 20 pools', cohort.pools.length === 20);
check('cohort snapshot date is 2026-12-06', cohort.snapshot_utc.startsWith('2026-12-06'));

// no invented numbers: weekly note only uses supplied stats
const note = buildWeeklyNote([], '2026-12-06');
check('empty stats -> note admits no data', note.some(l => l.includes('No sector data')));

console.log(fail === 0 ? '\nALL CHECKS PASSED' : `\n${fail} CHECK(S) FAILED`);
process.exit(fail === 0 ? 0 : 1);
