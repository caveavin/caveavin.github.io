"""Local servers: static files, and a fake GitHub API holding one repository."""
import base64
import functools
import json
import threading
from http.server import BaseHTTPRequestHandler, SimpleHTTPRequestHandler, ThreadingHTTPServer


class Server:
    def __init__(self, handler, port=0):
        self.http = ThreadingHTTPServer(('127.0.0.1', port), handler)
        self.port = self.http.server_address[1]
        threading.Thread(target=self.http.serve_forever, daemon=True).start()

    def close(self):
        self.http.shutdown()
        self.http.server_close()


class QuietFiles(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def static(folder):
    return Server(functools.partial(QuietFiles, directory=str(folder)))


class FakeGitHub:
    def __init__(self):
        self.private, self.content, self.sha, self.uploads, self.tokens = True, None, 0, 0, set()
        self.port = 0
        self.start()

    def start(self):
        hub = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def reply(self, status, body=None):
                data = json.dumps(body or {}).encode()
                self.send_response(status)
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Access-Control-Allow-Headers', 'authorization, content-type')
                self.send_header('Access-Control-Allow-Methods', 'GET, PUT')
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_OPTIONS(self):
                self.reply(200)

            def do_GET(self):
                hub.tokens.add(self.headers['Authorization'])
                if '/contents/' not in self.path:
                    self.reply(200, {'private': hub.private})
                elif hub.content:
                    self.reply(200, {'content': hub.content, 'sha': str(hub.sha)})
                else:
                    self.reply(404)

            def do_PUT(self):
                body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                if hub.content and body.get('sha') != str(hub.sha):
                    self.reply(409)
                    return
                hub.content, hub.sha, hub.uploads = body['content'], hub.sha + 1, hub.uploads + 1
                self.reply(200)

        self.server = Server(Handler, self.port)
        self.port = self.server.port

    def stop(self):
        self.server.close()

    @property
    def data(self):
        return json.loads(base64.b64decode(self.content))

    @data.setter
    def data(self, value):
        self.content, self.sha = base64.b64encode(json.dumps(value).encode()).decode(), self.sha + 1
