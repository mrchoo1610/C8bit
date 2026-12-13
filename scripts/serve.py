"""Static dev server for the game: python scripts/serve.py [port] [host]  (default 8137, 127.0.0.1).

Pass host 0.0.0.0 to test from a phone on the same LAN (exposes the folder to the network).

Serves the project root (one level above this script) and sends Cache-Control: no-store
so the browser never keeps stale ES modules after an update.
"""
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), os.pardir))


class NoCacheHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        super().end_headers()


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8137
    host = sys.argv[2] if len(sys.argv) > 2 else "127.0.0.1"
    with ThreadingHTTPServer((host, port), NoCacheHandler) as httpd:
        print(f"Serving {ROOT} on http://{host}:{port} (no-store)")
        httpd.serve_forever()


if __name__ == "__main__":
    main()
