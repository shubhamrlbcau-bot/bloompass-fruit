"""Loopback-only inference for the Fruit page and its offline copy."""
import json
import secrets
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PAGES = "https://shubhamrlbcau-bot.github.io"
APP = PAGES + "/bloompass-fruit/"
LIMIT = 16_000_000

class FruitHandler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(30)

    def log_message(self, *args):
        pass

    def valid_origin(self):
        return (self.headers.get("Host") == self.server.authority
                and self.headers.get("Origin") in (self.server.origin, PAGES))

    def reply(self, code, data=b"", kind="text/plain; charset=utf-8", allow=False):
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        if allow and self.valid_origin() and self.headers.get("Origin")==PAGES:
            self.send_header("Access-Control-Allow-Origin", PAGES)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods","POST")
            self.send_header("Access-Control-Allow-Headers","X-BloomPass, Content-Type")
            self.send_header("Access-Control-Max-Age","3600")
            if self.headers.get("Access-Control-Request-Private-Network")=="true":
                self.send_header("Access-Control-Allow-Private-Network","true")
        self.send_header("Content-Security-Policy", "default-src 'none'; img-src 'self' blob: data:; media-src blob:; connect-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        try:
            self.wfile.write(data)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_GET(self):
        if self.headers.get("Host") != self.server.authority:
            return self.reply(403)
        if self.path == "/":
            return self.reply(200, self.server.panel, "text/html; charset=utf-8")
        return self.reply(204 if self.path == "/favicon.ico" else 404)

    def do_OPTIONS(self):
        if self.valid_origin() and self.path in ("/analyze","/ready"):
            return self.reply(204,allow=True)
        self.reply(403)

    def do_POST(self):
        srv=self.server
        if not self.valid_origin() or self.headers.get("X-BloomPass") != srv.session:
            return self.reply(403)
        if self.path=="/ready":
            return self.reply(200,b'{"engine":"sam3"}',"application/json",True)
        if self.path!="/analyze":
            return self.reply(404)
        if self.headers.get_content_type() != "image/jpeg" or self.headers.get("Transfer-Encoding"):
            return self.reply(415)
        try:
            n=int(self.headers.get("Content-Length","0"))
        except ValueError:
            return self.reply(400)
        if not 0<n<=LIMIT:
            return self.reply(413)
        data=self.rfile.read(n)
        if len(data)!=n or not data.startswith(b'\xff\xd8'):
            return self.reply(400)
        with srv.gpu_lock:
            result=srv.analyze(data)
        self.reply(200,json.dumps(result,allow_nan=False).encode(),"application/json",True)

def make_server(analyze):
    here=Path(__file__).resolve().parent
    packaged=here/"panel.html"
    if packaged.exists():
        content=packaged.read_text(encoding="utf-8")
    else:
        # Local development from a source checkout.
        root=here.parent.parent
        content=(root/"index.html").read_text(encoding="utf-8").replace('data-engine="browser"', 'data-engine="local"')
        for fn in ("tracker.js","detector.js","app.js"):
            content=content.replace(f'<script src="{fn}"></script>',"<script>"+(root/fn).read_text(encoding="utf-8")+"</script>")
        content=content.replace('<link rel="stylesheet" href="style.css">',"<style>"+(root/"style.css").read_text(encoding="utf-8")+"</style>")
    srv=ThreadingHTTPServer(("127.0.0.1",0), FruitHandler)
    srv.authority="127.0.0.1:"+str(srv.server_port)
    srv.origin="http://"+srv.authority
    srv.session=secrets.token_urlsafe(28)
    srv.panel=content.replace("__SESSION__",srv.session).encode("utf-8")
    srv.gpu_lock=threading.Lock()
    srv.analyze=analyze
    return srv

def serve(analyze):
    with make_server(analyze) as srv:
        print("\nBloomPass Fruit is ready. Keep this window open.")
        print("Opening the GitHub page with a temporary connection to this PC.")
        print("If the browser cannot connect, use the offline panel at",srv.origin)
        print("Export your CSV before closing. Press Ctrl+C here to stop.\n",flush=True)
        # This random per-process pairing value only connects to this local server.
        # It is unrelated to Hugging Face. URL fragments stay in the browser.
        link=APP+"#gpu="+str(srv.server_port)+"."+srv.session
        threading.Timer(0.5,webbrowser.open,args=(link,)).start()
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            print("BloomPass stopped.")
