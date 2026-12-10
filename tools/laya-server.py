"""Servidor HTTP mínimo de Laya (solo para pruebas locales): POST {text, questions} -> respuestas. Uso: python tools/laya-server.py  (puerto 8098)."""
import json, sys, laya
from http.server import BaseHTTPRequestHandler, HTTPServer
agent = laya.Agent("convaiinnovations/laya-multilingual")
class H(BaseHTTPRequestHandler):
    def do_POST(self):
        b = json.loads(self.rfile.read(int(self.headers["content-length"])))
        try:
            out = agent.predict(b["text"], b["questions"])["answers"]
            r = {k: {kk: v.get(kk) for kk in ("choice","noul","score","probabilities","abstain","route")} for k, v in out.items()}
        except Exception as e:
            r = {"error": str(e)}
        d = json.dumps(r).encode(); self.send_response(200); self.send_header("content-type","application/json"); self.end_headers(); self.wfile.write(d)
    def log_message(self,*a): pass
print("listo", flush=True)
HTTPServer(("127.0.0.1", 8098), H).serve_forever()
