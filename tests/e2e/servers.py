"""Local servers: static files, and a fake GitHub API holding one repository."""
import base64
import functools
import json
import sys
import threading
from http.server import BaseHTTPRequestHandler, SimpleHTTPRequestHandler, ThreadingHTTPServer


class QuietServer(ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        # A browser that leaves a page drops its downloads. Anything else is still shown.
        if not isinstance(sys.exception(), ConnectionError):
            super().handle_error(request, client_address)


class Server:
    def __init__(self, handler, port=0):
        self.http = QuietServer(('127.0.0.1', port), handler)
        self.port = self.http.server_address[1]
        threading.Thread(target=self.http.serve_forever, daemon=True).start()

    def close(self):
        self.http.shutdown()
        self.http.server_close()


class QuietFiles(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')  # offline, only the service worker may answer
        super().end_headers()


def static(folder, before=lambda path: None):
    """"before" is called with the path of each file asked for: it can wait, or raise a ConnectionError to lose the connection."""
    class Files(QuietFiles):
        def do_GET(self):
            before(self.path)
            super().do_GET()

    return Server(functools.partial(Files, directory=str(folder)))


class FakeGitHub:
    def __init__(self):
        self.private, self.content, self.sha, self.uploads, self.tokens = True, None, 0, 0, set()
        self.port = 0
        self.photos = {}  # path of a photo, with its branch -> content
        self.branches, self.trees, self.commits = {}, {}, {}  # other branches: name -> (content, sha)
        self.start()

    def start(self):
        hub = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def reply(self, status, body=None):
                data = json.dumps({} if body is None else body).encode()
                self.send_response(status)
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Access-Control-Allow-Headers', 'authorization, content-type')
                self.send_header('Access-Control-Allow-Methods', 'GET, PUT, POST, DELETE')
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_OPTIONS(self):
                self.reply(200)

            def do_GET(self):
                hub.tokens.add(self.headers['Authorization'])
                path, _, ref = self.path.partition('?ref=')
                if '/contents/photos' in path:
                    name = path.partition('/contents/photos')[2].removeprefix('/')
                    found = [{'name': n, 'sha': n[:8]} for b, n in hub.photos if b == ref]
                    if name and (ref, name) in hub.photos:
                        self.reply(200, {'content': hub.photos[ref, name]})
                    elif found and not name:
                        self.reply(200, found)
                    else:
                        self.reply(404)
                elif '/git/matching-refs/' in path:
                    self.reply(200, [{'ref': f'refs/heads/{name}', 'object': {'sha': f'{name}@{sha}'}} for name, (_, sha) in hub.branches.items()])
                elif '/contents/' not in path:
                    self.reply(200, {'private': hub.private})
                elif ref:
                    if ref in hub.branches:
                        content, sha = hub.branches[ref]
                        self.reply(200, {'content': content, 'sha': str(sha)})
                    else:
                        self.reply(404)
                elif hub.content:
                    self.reply(200, {'content': hub.content, 'sha': str(hub.sha)})
                else:
                    self.reply(404)

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                if self.path.endswith('/git/trees'):
                    sha = f't{len(hub.trees)}'
                    hub.trees[sha] = base64.b64encode(body['tree'][0]['content'].encode()).decode()
                elif self.path.endswith('/git/commits'):
                    assert body['parents'] == []
                    sha = f'c{len(hub.commits)}'
                    hub.commits[sha] = body['tree']
                else:
                    name = body['ref'].removeprefix('refs/heads/')
                    if name in hub.branches:
                        self.reply(422)
                        return
                    hub.branches[name] = (hub.trees[hub.commits[body['sha']]], 1)
                    hub.uploads += 1
                    sha = body['sha']
                self.reply(201, {'sha': sha})

            def do_DELETE(self):
                body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                name = self.path.rpartition('/')[2]
                assert body['sha'] == name[:8]
                self.reply(200 if hub.photos.pop((body.get('branch', ''), name), None) else 404)

            def do_PUT(self):
                body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                if '/contents/photos/' in self.path:
                    hub.photos[body.get('branch', ''), self.path.rpartition('/')[2]] = body['content']
                    self.reply(201)
                    return
                if branch := body.get('branch'):
                    if branch not in hub.branches:
                        self.reply(404)
                    elif body.get('sha') != str(hub.branches[branch][1]):
                        self.reply(409)
                    else:
                        hub.branches[branch] = (body['content'], hub.branches[branch][1] + 1)
                        hub.uploads += 1
                        self.reply(200)
                    return
                if hub.content and body.get('sha') != str(hub.sha):
                    self.reply(409)
                    return
                hub.content, hub.sha, hub.uploads = body['content'], hub.sha + 1, hub.uploads + 1
                self.reply(200)

        self.server = Server(Handler, self.port)
        self.port = self.server.port

    def stop(self):
        self.server.close()

    def branch(self, name):
        return json.loads(base64.b64decode(self.branches[name][0]))

    @property
    def data(self):
        return json.loads(base64.b64decode(self.content))

    @data.setter
    def data(self, value):
        self.content, self.sha = base64.b64encode(json.dumps(value).encode()).decode(), self.sha + 1
