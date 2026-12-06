# VERIFY.md — Pump Survival, 6 Dec 2026

## Live CoinGecko fetches (public API, no key, from this VM)

| Check | Result |
|---|---|
| `GET /onchain/networks/solana/new_pools?page=1` | 20 pools, 16 pump-fun / 3 meteora-damm-v2 / 1 pumpswap. Newest created 07:58:26 UTC, minutes old. |
| `GET /onchain/networks/solana/trending_pools` | 20 pools, 13 pumpswap / 3 raydium / 2 meteora / 1 orca / 1 raydium-clmm. Ages 15h–777d, reserves $28k–$3.16M. |
| `GET /coins/categories` | 783 categories. RWA 24h +76.96% (flagged as composition change). |
| `GET /coins/markets?category=…&price_change_percentage=7d` (6 sectors) | All 6 sectors down 7d: AI −10.3%, DePIN −12.8%, Payments −19.5%, RWA −2.9%, Meme −17.3%, Solana Meme −9.7% (mcap-weighted top-5). |
| `GET /onchain/networks/solana/pools/{address}` and `/ohlcv` | **401 without key** — "Requests without API key are not allowed". Pro/Analyst key required. |
| `GET /onchain/networks/solana/pools/multi/{a,b}` | **401 without key**. Same as above. |

## Rate-limit behaviour (important)

`new_pools` intermittently returns the same 401 after a burst of calls, then works
again after a ~45s pause. It is CoinGecko's public-API rate limiting disguised as a
401, not a proxy bug (verified direct, no proxy, 08:01–08:03 UTC). The app retries
once after 2.5s and then falls back to the labelled 6 Dec 08:00 UTC snapshot.
**Analyst key claimed 6 Dec 15:02 WIB** (email to hitssolana@gmail.com pending) —
once it arrives, `server.py` with `COINGECKO_API_KEY` removes this flakiness and
unlocks per-pool lookup + OHLCV.

## Node logic test — `node test/verify.cjs`

14/14 PASS (run 6 Dec 2026 ~08:00 UTC):
- new_pools 20 pools; 16/20 newest are pump-fun
- trending pools all "alive" (survivorship bias, as documented in Methodology)
- new pools contain dead/zombie entries
- all pools have parseable creation times; age buckets span <1h to 30d+
- all 6 sectors have market cap + a 7d weighted move
- RWA 24h outlier is flagged in the generated note
- Day-0 cohort file has 20 pools, dated 2026-12-06
- empty stats → note admits "no data" instead of inventing figures

## Server test — `python3 server.py` (port 8000)

- `GET /index.html` 200 (8,756 bytes)
- `GET /app.js` 200 (20,792 bytes)
- `GET /styles.css` 200 (5,388 bytes)
- `GET /data/cohort-2026-12-06.json` 200 (7,962 bytes)
- `GET /cg/coins/categories?per_page=1` 200 — live data through the proxy
- `GET /cg/onchain/.../new_pools` — 401 during the rate-limit window above, then
  live 20 pools after a pause (see rate-limit note). Fallback snapshot covers the gap.

## Not verified (no headless browser on this VM)

- No screenshot: no Chromium/Playwright installed. The page was verified by
  serving it and by the Node logic test above; visual check needs a real browser.
- Demo video (max 3 min) and Superteam submission are out of scope for this
  build task — see "Still missing" in the handoff report.
