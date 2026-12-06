/* Pump Survival — client-side analytics.
 * Data: CoinGecko API (public api.coingecko.com/api/v3, or pro-api via server.py proxy).
 * No figure is invented: every number comes from a fetched response or a labelled snapshot.
 * Pure helpers are exported for node testing (see bottom).
 */
'use strict';

const PUBLIC_BASE = 'https://api.coingecko.com/api/v3';
const SNAPSHOT_LABEL = 'Cached snapshot · 6 Dec 2026 08:00 UTC · data/';
const ALIVE_RESERVE_USD = 1000;   // "real liquidity" threshold, stated in the UI
const DEAD_RESERVE_USD = 100;

const SECTORS = [
  { key: 'ai',       label: 'AI',           category: 'artificial-intelligence' },
  { key: 'depin',    label: 'DePIN',        category: 'depin' },
  { key: 'payments', label: 'Payments',     category: 'payment-solutions' },
  { key: 'rwa',      label: 'RWA',          category: 'real-world-assets-rwa' },
  { key: 'meme',     label: 'Memecoins',    category: 'meme-token' },
  { key: 'solmeme',  label: 'Solana Meme',  category: 'solana-meme-coins' },
];

const AGE_BUCKETS = [
  { key: '<1h',   label: '< 1 hour',  minH: 0,     maxH: 1 },
  { key: '1-6h',  label: '1–6 hours', minH: 1,     maxH: 6 },
  { key: '6-24h', label: '6–24 hours',minH: 6,     maxH: 24 },
  { key: '1-7d',  label: '1–7 days',  minH: 24,    maxH: 168 },
  { key: '7-30d', label: '7–30 days', minH: 168,   maxH: 720 },
  { key: '30d+',  label: '30+ days',  minH: 720,   maxH: Infinity },
];

/* ---------- pure helpers (tested in node) ---------- */
function classifyPool(pool) {
  const a = pool.attributes || pool;
  const reserve = parseFloat(a.reserve_in_usd ?? a.reserve_usd_day0 ?? 0) || 0;
  const vol24 = parseFloat((a.volume_usd && a.volume_usd.h24) ?? a.volume_24h_usd_day0 ?? 0) || 0;
  if (reserve >= ALIVE_RESERVE_USD && vol24 > 0) return 'alive';
  if (reserve < DEAD_RESERVE_USD) return 'dead';
  return 'zombie';
}
function poolAgeHours(pool, nowMs) {
  const a = pool.attributes || pool;
  const created = Date.parse(a.pool_created_at);
  if (!created) return null;
  return Math.max(0, (nowMs - created) / 3600000);
}
function bucketFor(ageH) {
  if (ageH === null || ageH === undefined) return null;
  return AGE_BUCKETS.find(b => ageH >= b.minH && ageH < b.maxH) || null;
}
function median(nums) {
  if (!nums.length) return null;
  const s = [...nums].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function fmtUsd(n) {
  if (n === null || n === undefined || isNaN(n)) return '—';
  if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
  if (Math.abs(n) >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'k';
  return '$' + n.toFixed(0);
}
function fmtPct(n, digits = 1) {
  if (n === null || n === undefined || isNaN(n)) return '—';
  return (n >= 0 ? '+' : '') + n.toFixed(digits) + '%';
}
/* Market-cap-weighted 7d move of a sector's top coins (all inputs real API data). */
function sectorWeighted7d(coins) {
  let wSum = 0, mSum = 0;
  for (const c of coins) {
    const m = c.market_cap || 0;
    const ch = c.price_change_percentage_7d_in_currency;
    if (m > 0 && ch !== null && ch !== undefined) { wSum += m * ch; mSum += m; }
  }
  return mSum > 0 ? wSum / mSum : null;
}
/* Weekly note: fixed template, numbers only from the supplied stats object. */
function buildWeeklyNote(stats, asOf) {
  const lines = [];
  lines.push(`Weekly note — ${asOf}. All figures from CoinGecko: /coins/categories and /coins/markets (7d, top 5 coins per sector).`);
  if (!stats || !stats.length) {
    lines.push('No sector data was available for this note — the live fetch failed and no snapshot was loaded.');
    return lines;
  }
  const byCh7 = [...stats].sort((a, b) => (b.ch7 ?? -Infinity) - (a.ch7 ?? -Infinity));
  const leader = byCh7[0], laggard = byCh7[byCh7.length - 1];
  const total = stats.reduce((s, x) => s + (x.mcap || 0), 0);
  if (leader && leader.ch7 !== null && leader.ch7 !== undefined) {
    lines.push(`Rotation leader: ${leader.label} — market-cap-weighted 7-day move ${fmtPct(leader.ch7)} across its top 5 coins, on a ${fmtUsd(leader.mcap)} market cap (${((leader.mcap / total) * 100).toFixed(1)}% of the six tracked sectors).`);
  }
  if (laggard && laggard.ch7 !== null && laggard.ch7 !== undefined && laggard !== leader) {
    lines.push(`Rotation laggard: ${laggard.label} — ${fmtPct(laggard.ch7)} over 7 days, ${fmtUsd(laggard.mcap)} market cap.`);
  }
  const flagged = stats.filter(s => s.ch24 !== null && Math.abs(s.ch24) > 30);
  for (const f of flagged) {
    lines.push(`FLAG — ${f.label} shows ${fmtPct(f.ch24)} in 24h. A move that large in a category index is usually a category-composition change, not a price move. Treat it as data to check, not a trend to chase.`);
  }
  const meme = stats.find(s => s.key === 'meme');
  const solmeme = stats.find(s => s.key === 'solmeme');
  if (meme && solmeme && meme.mcap && solmeme.mcap) {
    lines.push(`Solana memes are ${((solmeme.mcap / meme.mcap) * 100).toFixed(1)}% of the whole meme category by market cap (${fmtUsd(solmeme.mcap)} of ${fmtUsd(meme.mcap)}).`);
  }
  lines.push('What would change this read: a second weekly snapshot (the app stores one locally each visit) turning the 7-day coin moves into a true week-on-week sector-share comparison.');
  return lines;
}

/* ---------- fetching ---------- */
let BASE = PUBLIC_BASE;
let liveMode = true;

async function fetchJSON(path, opts = {}) {
  const url = BASE + path;
  const res = await fetch(url, { headers: { Accept: 'application/json' }, ...opts });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status} on ${path}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}
async function fetchWithRetry(path) {
  try {
    return await fetchJSON(path);
  } catch (e) {
    if (e.status === 401 || e.status === 429) {
      await new Promise(r => setTimeout(r, 2500)); // one retry after a pause
      return await fetchJSON(path);
    }
    throw e;
  }
}
async function loadOrSnapshot(livePath, snapshotFile) {
  try {
    const data = await fetchWithRetry(livePath);
    return { data, live: true };
  } catch (e) {
    console.warn('Live fetch failed, using snapshot:', livePath, e.message);
    const res = await fetch('data/' + snapshotFile);
    if (!res.ok) throw new Error('Snapshot also unavailable: ' + snapshotFile);
    return { data: await res.json(), live: false };
  }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- DOM helpers ---------- */
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function setStatus(text, mode) {
  $('dataStatusText').textContent = text;
  const dot = document.querySelector('.dot');
  dot.className = 'dot ' + (mode === 'live' ? 'ok' : mode === 'warn' ? 'warn' : 'pulse');
}

/* ---------- survival rendering ---------- */
function renderSurvival(newPools, trendingPools) {
  const nowMs = Date.now();
  const pools = [...(newPools.data || []), ...(trendingPools.data || [])];
  const seen = new Set();
  const uniq = pools.filter(p => {
    const id = p.id || (p.attributes && p.attributes.address);
    if (seen.has(id)) return false;
    seen.add(id); return true;
  });
  const alive = uniq.filter(p => classifyPool(p) === 'alive').length;
  $('heroPools').textContent = uniq.length;
  $('heroAlive').textContent = alive + ' (' + Math.round((alive / Math.max(1, uniq.length)) * 100) + '%)';
  const fresh = newPools.data || [];
  const pumpShare = fresh.length ? Math.round((fresh.filter(p => (p.relationships?.dex?.data?.id || '') === 'pump-fun').length / fresh.length) * 100) : null;
  $('heroPump').textContent = pumpShare === null ? '—' : pumpShare + '%';

  // Age buckets
  const rows = AGE_BUCKETS.map(b => ({ ...b, pools: [] }));
  for (const p of uniq) {
    const b = bucketFor(poolAgeHours(p, nowMs));
    if (b) rows.find(r => r.key === b.key).pools.push(p);
  }
  $('ageTable').querySelector('tbody').innerHTML = rows.map(r => {
    const n = r.pools.length;
    const a = r.pools.filter(p => classifyPool(p) === 'alive').length;
    const med = median(r.pools.map(p => parseFloat(p.attributes.reserve_in_usd) || 0));
    return `<tr><td>${esc(r.label)}</td><td class="num">${n}</td><td class="num">${a}</td><td class="num">${n ? Math.round((a / n) * 100) + '%' : '—'}</td><td class="num">${med === null ? '—' : fmtUsd(med)}</td></tr>`;
  }).join('');
  $('survivalNote').textContent = 'Cross-sectional snapshot of ' + uniq.length + ' pools observed at one moment — pools of different ages, not one cohort followed over time. Buckets with n < 5 are weak evidence; the Day-0 cohort in section 2 is the longitudinal answer. Trending pools are survivorship-biased by construction.';

  // Survival curve (SVG)
  const pts = rows.filter(r => r.pools.length > 0).map(r => ({
    label: r.label, n: r.pools.length,
    pct: (r.pools.filter(p => classifyPool(p) === 'alive').length / r.pools.length) * 100,
  }));
  const W = 640, H = 220, PAD = 36;
  const x = i => PAD + (i * (W - 2 * PAD)) / Math.max(1, pts.length - 1);
  const y = v => H - PAD - (v / 100) * (H - 2 * PAD);
  const poly = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.pct).toFixed(1)}`).join(' ');
  $('survivalChart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img">
    <line x1="${PAD}" y1="${H - PAD}" x2="${W - PAD}" y2="${H - PAD}" stroke="#2c2c32"/>
    <line x1="${PAD}" y1="${PAD}" x2="${PAD}" y2="${H - PAD}" stroke="#2c2c32"/>
    <text x="${PAD}" y="18" fill="#9a958c" font-size="11">% alive</text>
    <polyline points="${poly}" fill="none" stroke="#ff5a1f" stroke-width="3"/>
    ${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.pct)}" r="5" fill="#ffb000"/>
      <text x="${x(i)}" y="${y(p.pct) - 10}" fill="#f2ede6" font-size="12" text-anchor="middle">${p.pct.toFixed(0)}% (n=${p.n})</text>
      <text x="${x(i)}" y="${H - 12}" fill="#9a958c" font-size="11" text-anchor="middle">${esc(p.label)}</text>`).join('')}
  </svg>`;

  // By DEX
  const byDex = {};
  for (const p of uniq) {
    const dex = p.relationships?.dex?.data?.id || 'unknown';
    (byDex[dex] = byDex[dex] || []).push(p);
  }
  $('dexTable').querySelector('tbody').innerHTML = Object.entries(byDex)
    .sort((a, b) => b[1].length - a[1].length)
    .map(([dex, list]) => {
      const a = list.filter(p => classifyPool(p) === 'alive').length;
      const med = median(list.map(p => parseFloat(p.attributes.reserve_in_usd) || 0));
      return `<tr><td>${esc(dex)}</td><td class="num">${list.length}</td><td class="num">${a}</td><td class="num">${Math.round((a / list.length) * 100)}%</td><td class="num">${med === null ? '—' : fmtUsd(med)}</td></tr>`;
    }).join('');

  // Newest pools table
  $('newPoolsTable').querySelector('tbody').innerHTML = fresh.slice(0, 12).map(p => {
    const a = p.attributes;
    const v = classifyPool(p);
    const ageH = poolAgeHours(p, nowMs);
    const age = ageH === null ? '—' : ageH < 1 ? Math.round(ageH * 60) + ' min' : ageH < 24 ? ageH.toFixed(1) + ' h' : (ageH / 24).toFixed(1) + ' d';
    return `<tr><td><a href="https://www.coingecko.com/en/pools/solana/${esc(a.address)}" target="_blank" rel="noopener">${esc(a.name)}</a><br><span class="fine">${esc(a.address.slice(0, 12))}…</span></td>
      <td>${esc(p.relationships?.dex?.data?.id || '')}</td><td>${esc((a.pool_created_at || '').replace('T', ' ').replace('Z', ''))}</td>
      <td>${age}</td><td class="num">${fmtUsd(parseFloat(a.reserve_in_usd) || 0)}</td>
      <td class="num">${fmtUsd(parseFloat(a.volume_usd?.h24) || 0)}</td>
      <td><span class="badge ${v}">${v.toUpperCase()}</span></td></tr>`;
  }).join('');
}

/* ---------- rotation rendering ---------- */
async function renderRotation() {
  let cats;
  let liveCats = true;
  try {
    cats = await fetchWithRetry('/coins/categories?order=market_cap_desc');
  } catch (e) {
    console.warn('categories live failed, snapshot', e.message);
    cats = await (await fetch('data/categories_2026-12-06.json')).json();
    liveCats = false;
  }
  const catById = {};
  for (const c of cats) catById[c.id] = c;

  const stats = [];
  const allCoins = [];
  for (const s of SECTORS) {
    const cat = catById[s.category];
    let coins = [];
    let liveM = true;
    try {
      coins = await fetchWithRetry(`/coins/markets?vs_currency=usd&category=${s.category}&order=market_cap_desc&per_page=5&page=1&price_change_percentage=7d`);
    } catch (e) {
      console.warn('markets live failed for', s.category, e.message);
      try { coins = await (await fetch(`data/markets_${s.category}_2026-12-06.json`)).json(); liveM = false; } catch (_) { coins = []; }
    }
    const ch7 = sectorWeighted7d(coins);
    stats.push({
      key: s.key, label: s.label,
      mcap: cat ? cat.market_cap : null,
      ch24: cat ? cat.market_cap_change_24h : null,
      ch7, coins,
    });
    for (const c of coins) allCoins.push({ ...c, sector: s.label });
    await sleep(1200); // stay under the public rate limit
  }
  const total = stats.reduce((sum, x) => sum + (x.mcap || 0), 0);
  const leader = [...stats].filter(s => s.ch7 !== null && s.ch7 !== undefined).sort((a, b) => b.ch7 - a.ch7)[0];
  $('heroSector').textContent = leader ? leader.label + ' ' + fmtPct(leader.ch7) : '—';
  $('heroSectorLbl').textContent = 'sector leading the 7-day rotation';

  $('sectorBars').innerHTML = stats.map(s => {
    const share = total ? (s.mcap || 0) / total * 100 : 0;
    return `<div class="bar-row"><span>${esc(s.label)}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.max(1, share).toFixed(1)}%"></div></div><span class="pct">${share.toFixed(1)}%</span></div>`;
  }).join('');

  $('sectorTable').querySelector('tbody').innerHTML = stats.map(s => {
    const share = total ? ((s.mcap || 0) / total * 100).toFixed(1) + '%' : '—';
    const ch24 = s.ch24 === null || s.ch24 === undefined ? '—' : `<span class="${s.ch24 >= 0 ? 'pos' : 'neg'}">${fmtPct(s.ch24)}</span>`;
    const ch7 = s.ch7 === null || s.ch7 === undefined ? '—' : `<span class="${s.ch7 >= 0 ? 'pos' : 'neg'}">${fmtPct(s.ch7)}</span>`;
    let signal = '—';
    if (s.ch7 !== null && s.ch7 !== undefined) signal = s.ch7 > 5 ? 'Rotating in' : s.ch7 < -5 ? 'Rotating out' : 'Flat';
    if (s.ch24 !== null && Math.abs(s.ch24) > 30) signal = '⚠ check data';
    return `<tr><td>${esc(s.label)}</td><td class="num">${fmtUsd(s.mcap)}</td><td class="num">${share}</td><td class="num">${ch24}</td><td class="num">${ch7}</td><td>${signal}</td></tr>`;
  }).join('');

  const movers = allCoins.filter(c => c.price_change_percentage_7d_in_currency !== null && c.price_change_percentage_7d_in_currency !== undefined)
    .sort((a, b) => b.price_change_percentage_7d_in_currency - a.price_change_percentage_7d_in_currency);
  const top = [...movers.slice(0, 5), ...movers.slice(-5).reverse()];
  $('moversTable').querySelector('tbody').innerHTML = top.map(c => {
    const ch = c.price_change_percentage_7d_in_currency;
    return `<tr><td>${esc(c.name)} (${esc(c.symbol.toUpperCase())})</td><td>${esc(c.sector)}</td><td class="num">${fmtUsd(c.market_cap)}</td><td class="num"><span class="${ch >= 0 ? 'pos' : 'neg'}">${fmtPct(ch)}</span></td></tr>`;
  }).join('');

  const asOf = new Date().toISOString().slice(0, 10);
  $('noteDate').textContent = '· ' + asOf + (liveCats ? ' · live' : ' · snapshot');
  $('weeklyNote').innerHTML = buildWeeklyNote(stats, asOf).map(l =>
    l.startsWith('FLAG') ? `<p><span class="flag">${esc(l)}</span></p>` : `<p>${esc(l)}</p>`).join('');
  return { liveCats, stats };
}

/* ---------- cohort ---------- */
async function loadDay0Cohort() {
  try {
    const res = await fetch('data/cohort-2026-12-06.json');
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; }
}
function renderSavedCohorts() {
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem('pumpSurvival.cohorts') || '[]'); } catch { saved = []; }
  $('savedCohorts').innerHTML = saved.length ? '<h3>Your saved cohorts</h3>' + saved.map((c, i) =>
    `<p>• Cohort ${i + 1} — ${esc(c.snapshot_utc)} — ${c.pools.length} pools — ${esc(c.status || 'not re-checked yet')}</p>`).join('') : '';
}
async function recheckCohorts() {
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem('pumpSurvival.cohorts') || '[]'); } catch { saved = []; }
  if (!saved.length) { $('cohortMsg').textContent = 'No saved cohorts yet — snapshot today\'s pools first.'; return; }
  $('cohortMsg').textContent = 'Re-checking against today\'s new + trending pools…';
  let visible = {};
  try {
    const [np, tp] = await Promise.all([fetchWithRetry('/onchain/networks/solana/new_pools?page=1'), fetchWithRetry('/onchain/networks/solana/trending_pools')]);
    for (const p of [...(np.data || []), ...(tp.data || [])]) visible[p.attributes.address] = p;
  } catch (e) {
    $('cohortMsg').textContent = 'Live re-check failed (rate limit). Try again in a minute — nothing was overwritten.';
    return;
  }
  for (const c of saved) {
    let alive = 0, found = 0;
    for (const pool of c.pools) {
      const cur = visible[pool.pool_address];
      if (cur) { found++; if (classifyPool(cur) === 'alive') alive++; }
    }
    c.status = `${found}/${c.pools.length} still visible in today's lists, ${alive} alive (reserve ≥ $1,000). The rest need a Pro-key direct lookup — see README.`;
  }
  localStorage.setItem('pumpSurvival.cohorts', JSON.stringify(saved));
  renderSavedCohorts();
  $('cohortMsg').textContent = 'Re-check done. Pools that dropped out of the top lists are not necessarily dead — the public API cannot look a single pool up without a key.';
}

/* ---------- boot ---------- */
async function init() {
  // Prefer the local proxy (server.py) when it answers — it adds the Pro key if set.
  try {
    const probe = await fetch('/cg/coins/categories?order=market_cap_desc&per_page=1', { signal: AbortSignal.timeout(2500) });
    if (probe.ok) BASE = '/cg';
  } catch { /* no proxy: use the public API directly */ }

  let anyLive = false;
  try {
    const [np, tp] = await Promise.all([
      loadOrSnapshot('/onchain/networks/solana/new_pools?page=1', 'new_pools_2026-12-06.json'),
      loadOrSnapshot('/onchain/networks/solana/trending_pools', 'trending_pools_2026-12-06.json'),
    ]);
    renderSurvival(np.data, tp.data);
    anyLive = np.live || tp.live;
  } catch (e) {
    $('survivalNote').textContent = 'Could not load pool data live or from snapshot: ' + e.message;
  }
  try {
    const rot = await renderRotation();
    anyLive = anyLive || rot.liveCats;
  } catch (e) {
    $('weeklyNote').innerHTML = '<p>Rotation data failed to load: ' + esc(e.message) + '</p>';
  }
  const cohort = await loadDay0Cohort();
  if (cohort) {
    $('cohortN').textContent = cohort.pools.length;
    $('cohortPump').textContent = cohort.pools.filter(p => p.dex === 'pump-fun').length + ' / ' + cohort.pools.length;
  }
  setStatus(anyLive ? 'Live CoinGecko data' : SNAPSHOT_LABEL, anyLive ? 'live' : 'warn');
  renderSavedCohorts();

  $('btnSnapshot').addEventListener('click', async () => {
    $('cohortMsg').textContent = 'Fetching today\'s newest pools…';
    try {
      const np = await fetchWithRetry('/onchain/networks/solana/new_pools?page=1');
      const cohort = {
        snapshot_utc: new Date().toISOString(),
        source_endpoint: 'GET /onchain/networks/solana/new_pools?page=1',
        pools: (np.data || []).map(p => ({
          pool_address: p.attributes.address, name: p.attributes.name,
          dex: p.relationships?.dex?.data?.id, pool_created_at: p.attributes.pool_created_at,
          reserve_usd_day0: p.attributes.reserve_in_usd, volume_24h_usd_day0: p.attributes.volume_usd?.h24,
        })),
      };
      const saved = JSON.parse(localStorage.getItem('pumpSurvival.cohorts') || '[]');
      saved.push(cohort);
      localStorage.setItem('pumpSurvival.cohorts', JSON.stringify(saved));
      renderSavedCohorts();
      $('cohortMsg').textContent = `Saved cohort of ${cohort.pools.length} pools at ${cohort.snapshot_utc}. Re-check it in 7 days.`;
    } catch (e) {
      $('cohortMsg').textContent = 'Snapshot failed (rate limit?) — try again in a minute. ' + e.message;
    }
  });
  $('btnRecheck').addEventListener('click', recheckCohorts);
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', init);
}
if (typeof module !== 'undefined') {
  module.exports = { classifyPool, poolAgeHours, bucketFor, median, fmtUsd, fmtPct, sectorWeighted7d, buildWeeklyNote, ALIVE_RESERVE_USD };
}
