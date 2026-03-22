import os
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import unquote, urlparse, parse_qs
import mimetypes
import json

PORT = 8000
HOST = "127.0.0.1"   # 只监听本机，供 nginx 反代
# 可通过环境变量覆盖 BASE_URL，用于生成完整的 cover_url
BASE_URL = os.environ.get("BASE_URL", "https://cuizhengkun.cn")
current_directory = os.path.dirname(os.path.abspath(__file__))
target_directory = os.path.join(current_directory, "红烧肉")
MENU_FILE = os.path.join(current_directory, "menu.json")


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)

        # API: /api/getmenu?QTY=number
        if path == "/api/getmenu":
            qs = parse_qs(parsed.query)
            qty_vals = qs.get("QTY") or qs.get("qty")
            try:
                qty = int(qty_vals[0]) if qty_vals else None
            except Exception:
                self.send_response(400)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.end_headers()
                self.wfile.write(b"{\"error\": \"invalid QTY\"}")
                return

            # Load menu.json
            try:
                with open(MENU_FILE, "r", encoding="utf-8") as f:
                    menu = json.load(f)
            except Exception:
                menu = []

            result = []
            for item in menu:
                if qty is not None and len(result) >= qty:
                    break
                name = item.get("name")
                cover = item.get("cover")
                if cover:
                    # make absolute URL
                    cover_url = BASE_URL.rstrip("/") + cover
                else:
                    cover_url = None
                obj = {"name": name, "cover_url": cover_url}
                result.append(obj)

            body = json.dumps(result, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        # 默认返回目录下的 index.png
        if path in ("", "/", "/index.png"):
            if not os.path.isdir(target_directory):
                self.send_response(404)
                self.end_headers()
                self.wfile.write(b"Directory not found")
                return

            file_path = os.path.join(target_directory, "index.png")
            if not os.path.isfile(file_path):
                self.send_response(404)
                self.end_headers()
                self.wfile.write(b"index.png not found")
                return

            self.send_response(200)
            self.send_header("Content-Type", "image/png")
            self.end_headers()
            with open(file_path, "rb") as f:
                self.wfile.write(f.read())
            return

        # 支持访问目录下的其他文件，例如 /subdir/foo.jpg
        rel = path.lstrip("/")
        candidate = os.path.normpath(os.path.join(target_directory, rel))

        # 路径穿越保护
        if not candidate.startswith(os.path.abspath(target_directory)):
            self.send_response(400)
            self.end_headers()
            self.wfile.write(b"Invalid path")
            return

        if os.path.isfile(candidate):
            mime = mimetypes.guess_type(candidate)[0] or "application/octet-stream"
            self.send_response(200)
            self.send_header("Content-Type", mime)
            self.end_headers()
            with open(candidate, "rb") as f:
                self.wfile.write(f.read())
            return

        self.send_response(404)
        self.end_headers()
        self.wfile.write(b"File not found")


if __name__ == "__main__":
    print(f"Serving files from: {target_directory}")
    print(f"Backend listening on http://{HOST}:{PORT}")

    httpd = HTTPServer((HOST, PORT), Handler)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        httpd.server_close()
        print("Server stopped")
