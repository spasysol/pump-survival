# Pump Survival — Launchpad survival + narrative rotation

**Track:** Long Tail hackathon (Superteam × CoinGecko API) — Analytics, Data & Media.
**Built:** 6 Dec 2026, fresh for this hackathon. **Name:** "Pump Survival — Launchpad survival + narrative rotation".

## What it does

A working web dashboard that answers two questions traders actually argue about, with
numbers instead of vibes:

1. **Launchpad survival** — of the Solana pools being born right now, how many still
   hold real liquidity, split by pool age and by DEX/launchpad (pump.fun vs PumpSwap
   vs Raydium/Meteora/Orca)? "Alive" = reserve ≥ $1,000 and 24h volume > $0 — the
   threshold is shown in the UI so you can disagree with it.
2. **Narrative rotation** — which sector is getting the money this week? AI, DePIN,
   payments, RWA, memecoins, Solana memes: market-cap share plus the market-cap-weighted
   7-day move of each sector's top 5 coins, biggest movers, and an auto-written weekly
   note generated from those numbers by a fixed template. No figure in the note is
   invented; a ±30% 24h category move is flagged as a likely composition change, not
   a price move.
3. **The Day-0 cohort** — a frozen snapshot of the 20 newest Solana pools at
   6 Dec 2026 08:00 UTC (`data/cohort-2026-12-06.json`). Re-check on Day 7 (13 Dec)
   and Day 30 (5 Jan) for the true longitudinal survival rate. Until then the
   dashboard honestly says PENDING — it does not fake a 7/30-day number.

## CoinGecko API role (core to the product)

| Endpoint | Used for |
|---|---|
| `GET /onchain/networks/solana/new_pools` | Births — the newest Solana pools, with DEX, creation time, reserve, volume |
| `GET /onchain/networks/solana/trending_pools` | Older pools for the age-bucket survival curve |
| `GET /coins/categories` | Sector market caps + 24h change |
| `GET /coins/markets?category=…&price_change_percentage=7d` | Sector top-5 coins, real 7-day moves |
| `GET /onchain/networks/solana/pools/{address}` (+ OHLCV) | Per-pool re-check — **Pro/Analyst key only**; used automatically when served via `server.py` with a key |

Public API first (`https://api.coingecko.com/api/v3`, no key). If a live call is
rate-limited (the public API sometimes answers 401/429 when busy), the app retries
once, then falls back to the labelled snapshot in `data/` dated **6 Dec 2026 08:00 UTC**
instead of showing nothing or inventing data.

## Solana use

Every pool row is Solana onchain data: pool address, DEX, creation time, reserve and
volume — all on Solana. No wallet is needed to read it.

## Screenshots

Taken 6 Dec 2026 from the app running locally with live CoinGecko data
(keyless — no key is shown anywhere):

![Dashboard — hero stats and survival curve](screenshots/01-dashboard.png)
![Launchpad survival — curve and age-bucket table](screenshots/02-survival.png)
![Narrative rotation — sector share, movers and weekly note](screenshots/03-narrative.png)

## How to run locally

```bash
python3 server.py        # http://localhost:8000
# With your Analyst key (optional — see .env.example; never commit a real key):
COINGECKO_API_KEY=your_key_here python3 server.py
```

Or serve statically (`python3 -m http.server`) — the app then calls the public API
directly from the browser. Do **not** open `index.html` via `file://`: the JSON
snapshots won't load.

## Verified live data (6 Dec 2026, ~08:00 UTC, public API, no key)

- `new_pools`: 20 pools, 16 pump-fun / 3 meteora-damm-v2 / 1 pumpswap — newest pool
  created 07:58:26 UTC, minutes old at fetch time.
- `trending_pools`: 20 pools, 13 pumpswap / 3 raydium / 2 meteora / 1 orca /
  1 raydium-clmm. Ages 15h–777 days; reserves $28k–$3.16M — every trending pool
  is a survivor, which is exactly the survivorship bias the Methodology section
  warns about.
- `coins/categories`: 783 categories. RWA (`real-world-assets-rwa`) 24h change
  +76.96% — flagged in the app as a likely composition change, not a price move.
- Sector 7d moves come from real per-coin data, e.g. AI top-5: NEAR −3.4%,
  Bittensor −18.8%, Venice −8.9% (7d, at fetch time).

Full fetch log: `VERIFY.md`.

## Honest limitations

- The survival curve is **cross-sectional** (pools of different ages, one moment),
  not longitudinal. The longitudinal answer is the Day-0 cohort, maturing 13 Dec / 5 Jan.
- The public API refuses single-pool lookup and OHLCV without a key (verified 401),
  so cohort re-check in public mode matches pools still visible in the new/trending
  lists; a pool that dropped out is "not visible", not "dead". With the Analyst key
  (via `server.py`) direct lookup works. **Key status:** Analyst access claimed 6 Dec 2026 15:02 WIB via the CoinGecko form and connected the same day (6 Dec 2026 15:07 WIB). When served via `server.py` with `COINGECKO_API_KEY` set, the app uses the key automatically; otherwise it runs keyless on the public API + labelled snapshots.
- `coins/categories` has no week-on-week history endpoint; sector 7d is the
  market-cap-weighted 7d move of each sector's top 5 coins, and true week-on-week
  share comparison unlocks after a second weekly snapshot (the app stores one
  locally per visit).

## Attribution

Data: CoinGecko API. Not affiliated with CoinGecko, Pump.fun, Raydium, Meteora or Orca.
