import os
import json
from flask import Flask, jsonify, send_from_directory, abort, request

# ======================
# 基础配置
# ======================

HOST = "127.0.0.1"
PORT = 8000

BASE_URL = os.environ.get("BASE_URL", "https://cuizhengkun.cn")

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
MENU_FILE = os.path.join(CURRENT_DIR, "menu.json")

# 菜品图片根目录（示例：Dinner_image/dishs/红烧肉/cover.png）
DISHS_ROOT = os.path.join(CURRENT_DIR, "dishs")

app = Flask(__name__)

# ======================
# API: 获取菜单
# ======================

@app.route("/api/getmenu", methods=["GET"])
def get_menu():
    print("==== /api/getmenu called ====")
    print("REMOTE_ADDR:", request.remote_addr)
    print("ARGS:", dict(request.args))

    qty = request.args.get("QTY") or request.args.get("qty")
    try:
        qty = int(qty) if qty is not None else None
    except ValueError:
        print("❌ invalid QTY")
        return jsonify({"error": "invalid QTY"}), 400

    try:
        with open(MENU_FILE, "r", encoding="utf-8") as f:
            menu = json.load(f)
    except Exception as e:
        print("❌ load menu.json failed:", e)
        menu = []

    result = []
    for item in menu:
        if qty is not None and len(result) >= qty:
            break

        cover = item.get("cover")
        result.append({
            "name": item.get("name"),
            "cover_url": BASE_URL.rstrip("/") + cover if cover else None
        })

    print("RETURN:", result)
    print("==== /api/getmenu end ====")

    return jsonify(result)


# ======================
# 静态图片服务
# ======================

@app.route("/dishs/<path:filepath>")
def serve_dish_file(filepath):
    """
    例如：
    /dishs/hongshaorou/cover.png
    """
    abs_path = os.path.abspath(os.path.join(DISHS_ROOT, filepath))

    # 路径穿越保护
    if not abs_path.startswith(os.path.abspath(DISHS_ROOT)):
        abort(400)

    if not os.path.isfile(abs_path):
        abort(404)

    directory = os.path.dirname(abs_path)
    filename = os.path.basename(abs_path)

    return send_from_directory(directory, filename)


# ======================
# 本地调试用（⚠️ 线上不要用）
# ======================

if __name__ == "__main__":
    print("⚠️ 开发模式启动，仅用于本地调试")
    app.run(host=HOST, port=PORT, debug=True)
