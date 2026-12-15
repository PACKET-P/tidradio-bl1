#!/usr/bin/env python3
"""Serve the project over http and collect a test page's POST to /__result.
   ./tests/serve.py [port]   then open http://localhost:<port>/tests/mock-test.html in Chrome or Edge.
   With --once FILE it exits after the first result and writes it to FILE (used for headless runs)."""
import http.server, sys, os, threading
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
port = 8765
once = None
args = sys.argv[1:]
if "--once" in args:
    i = args.index("--once"); once = args[i + 1]; del args[i:i + 2]
if args: port = int(args[0])

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=root, **k)
    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", 0))).decode("utf8", "replace")
        self.send_response(204); self.end_headers()
        print(body, flush=True)
        if once:
            open(once, "w").write(body)
            threading.Thread(target=srv.shutdown, daemon=True).start()
    def log_message(self, *a): pass

srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), H)
print(f"serving {root} on http://localhost:{port}/", file=sys.stderr, flush=True)
srv.serve_forever()
