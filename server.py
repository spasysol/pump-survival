#!/usr/bin/env python3
"""Pump Survival — dev server.

Serves the static dashboard and proxies /cg/* to CoinGecko:
  - If COINGECKO_API_KEY is set: pro-api.coingecko.com with x-cg-pro-api-key
    (unlocks per-pool lookup + OHLCV, which the public API refuses).
  - Otherwise: public api.coingecko.com (no key needed).

Usage:
    python3 server.py            # http://localhost:8000
    COINGECKO_API_KEY=xxx python3 server.py
No key is ever printed or embedded in the page.
"""
import json
import os
import urllib.request
import urllib.error
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qsl

KEY = os.environ.get("COINGECKO_API_KEY", "").strip()
BASE = "https://pro-api.coingecko.com/api/v3" if KEY else "https://api.coingecko.com/api/v3"


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path.startswith("/cg/"):
            target = BASE + parsed.path[3:]
            if parsed.query:
                target += "?" + parsed.query
            req = urllib.request.Request(target, headers={"Accept": "application/json"})
            if KEY:
                req.add_header("x-cg-pro-api-key", KEY)
            try:
                with urllib.request.urlopen(req, timeout=30) as resp:
                    body = resp.read()
                    self.send_response(resp.status)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)
            except urllib.error.HTTPError as e:
                body = e.read()
                self.send_response(e.code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except Exception as e:  # noqa: BLE001 - surface as 502
                body = json.dumps({"error": str(e)}).encode()
                self.send_response(502)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            return
        super().do_GET()

    def log_message(self, fmt, *args):  # quieter logging
        print("[server]", fmt % args)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    print(f"Pump Survival on http://localhost:{port}  (CoinGecko: {'pro-api + key' if KEY else 'public, no key'})")
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
