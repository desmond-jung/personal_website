"""Local preview: python serve.py, then open http://127.0.0.1:8765
Tells the browser never to cache, so a plain refresh always shows the latest files."""
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


os.chdir(os.path.dirname(os.path.abspath(__file__)))
print('http://127.0.0.1:8765')
ThreadingHTTPServer(('127.0.0.1', 8765), Handler).serve_forever()
