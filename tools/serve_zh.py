#!/usr/bin/env python3
"""Static server for dist/ with correct image/svg+xml MIME (Python 3.13 http.server sends image/svg)."""
import functools
import http.server
import os
import sys

ROOT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist')
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8766

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.svg': 'image/svg+xml',
        '.webp': 'image/webp',
        '.ogg': 'audio/ogg',
        '.mp3': 'audio/mpeg',
        '.js': 'text/javascript',
        '.css': 'text/css',
    }

    def end_headers(self):
        # Bundles are patched in place with stable filenames; never let a browser
        # serve a stale JS/CSS/HTML copy after a rebuild.
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        super().end_headers()

handler = functools.partial(Handler, directory=ROOT)
print(f'Serving {ROOT} on http://127.0.0.1:{PORT}/ (SVG MIME fixed, no-store)', flush=True)
http.server.ThreadingHTTPServer(('127.0.0.1', PORT), handler).serve_forever()
