#!/usr/bin/env python3
"""Skat Meister local server.

Serves the game on http://localhost:8888 and passes its model requests on to
Ollama, so the browser never has to talk to Ollama directly (which browsers
block for pages opened from a file).

Usage:
  1. Put this file in the same folder as the game (index.html or
     skat-meister.html).
  2. Run:   python3 skat-proxy.py
  3. The game opens at http://localhost:8888

Ollama must be running. Set OLLAMA_HOST if it is not at http://localhost:11434.

The server listens on this computer only (127.0.0.1). It serves the game page
and nothing else from the folder, and forwards only the two Ollama calls the
game makes: listing models and chatting.

Needs Python 3.7 or later and no extra packages.
"""

import http.server
import json
import os
import sys
import threading
import urllib.error
import urllib.request
import webbrowser

PORT = 8888
OLLAMA_HOST = os.environ.get("OLLAMA_HOST", "http://localhost:11434").rstrip("/")
GAME_FILES = ("index.html", "skat-meister.html")
HERE = os.path.dirname(os.path.abspath(__file__))

# The only Ollama endpoints the game uses.
ALLOWED = {("GET", "/api/tags"), ("POST", "/api/chat")}
MAX_BODY = 1024 * 1024  # 1 MB is far more than any prompt the game sends


def find_game():
    for name in GAME_FILES:
        path = os.path.join(HERE, name)
        if os.path.isfile(path):
            return path
    return None


class Handler(http.server.BaseHTTPRequestHandler):
    server_version = "SkatProxy/2"

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path in ("/", "/index.html", "/skat-meister.html"):
            self._serve_game()
        elif path.startswith("/api/"):
            self._proxy("GET", path)
        else:
            self.send_error(404)

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if path.startswith("/api/"):
            self._proxy("POST", path)
        else:
            self.send_error(405)

    def _serve_game(self):
        game = find_game()
        if not game:
            self.send_error(404, "Game file not found next to skat-proxy.py")
            return
        with open(game, "rb") as handle:
            data = handle.read()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _send_json(self, status, payload):
        data = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _proxy(self, method, path):
        if (method, path) not in ALLOWED:
            self._send_json(403, {"error": "This server only forwards /api/tags and /api/chat."})
            return
        # Refuse requests that another website makes through the visitor's browser.
        origin = self.headers.get("Origin")
        if origin and origin not in (f"http://localhost:{PORT}", f"http://127.0.0.1:{PORT}"):
            self._send_json(403, {"error": "Requests from other sites are not accepted."})
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = -1
        if length < 0 or length > MAX_BODY:
            self._send_json(413, {"error": "Request too large."})
            return
        body = self.rfile.read(length) if length else None

        request = urllib.request.Request(OLLAMA_HOST + path, data=body, method=method)
        request.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                data = response.read()
                self.send_response(response.status)
                self.send_header("Content-Type", response.headers.get("Content-Type", "application/json"))
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
        except urllib.error.HTTPError as error:
            self._send_json(error.code, {"error": f"Ollama answered {error.code}: {error.reason}"})
        except urllib.error.URLError as error:
            self._send_json(502, {
                "error": f"Cannot reach Ollama at {OLLAMA_HOST}: {error.reason}",
                "hint": "Is Ollama running? Try: ollama serve",
            })
        except Exception as error:  # keep the server alive whatever happens
            self._send_json(500, {"error": str(error)})

    def log_message(self, fmt, *args):
        if args and "/api/" in str(args[0]):
            sys.stderr.write(f"  [proxy] {args[0]}\n")


def check_ollama():
    """Return (True, [model names]) or (False, reason)."""
    try:
        with urllib.request.urlopen(OLLAMA_HOST + "/api/tags", timeout=5) as response:
            data = json.loads(response.read())
        return True, [model["name"] for model in data.get("models", [])]
    except Exception as error:
        return False, str(error)


def main():
    if sys.version_info < (3, 7):
        sys.exit(f"Python 3.7 or later is required (this is {sys.version.split()[0]}).")

    print()
    print("  Skat Meister local server")
    print("  -------------------------")
    game = find_game()
    if game:
        print(f"  Game file: {os.path.basename(game)}")
    else:
        print("  WARNING: no game file found. Put this script next to index.html.")

    print(f"  Checking Ollama at {OLLAMA_HOST} ...")
    ok, info = check_ollama()
    if ok:
        print(f"  Ollama is running. Models: {', '.join(info) if info else '(none installed)'}")
        if not info:
            print("  Install one with, for example:  ollama pull llama3.1:8b")
    else:
        print(f"  Ollama is not reachable: {info}")
        print("  Start it with:  ollama serve   (or open the Ollama app)")
        print("  Download:       https://ollama.com/download")
        print("  The game still works without it; opponents use the built-in strategy.")

    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError as error:
        sys.exit(f"\n  Could not start on port {PORT}: {error.strerror}. Is another copy running?")

    url = f"http://localhost:{PORT}"
    print()
    print(f"  Game:  {url}")
    print("  Press Ctrl+C to stop.")
    print()
    threading.Timer(0.5, webbrowser.open, args=(url,)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n  Stopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
