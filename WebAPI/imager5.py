# imager.py
# -*- coding: utf-8 -*-

import os
import json
import random
from flask import Flask, jsonify, request, send_from_directory, abort
from flask_cors import CORS

HOST = "0.0.0.0"
PORT = 8000
BASE_URL = "https://cuizhengkun.cn"

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MENU_FILE = os.path.join(BASE_DIR, "menu.json")
DISHS_ROOT = os.path.join(BASE_DIR, "dishs")

app = Flask(__name__)
CORS(app)


@app.route("/api/getmenu", methods=["GET"])
def getmenu():
    qty = int(request.args.get("QTY", 1))

    with open(MENU_FILE, "r", encoding="utf-8") as f:
        menu = json.load(f)

    result = []

    for _ in range(qty):
        item = random.choice(menu)

        name = item.get("name")
        dish_type = item.get("type")

        # ===== 关键：兜底选图逻辑 =====
        cover = item.get("cover")

        if not cover:
            recipes = item.get("recipes") or []
            if not recipes:
                # 这个菜没有任何图片，跳过，重新选
                print(f"⚠️ {name} 没有 cover 也没有 recipes，跳过")
                continue
            cover = random.choice(recipes)

        # ===== 关键：强制修正路径 =====
        if not cover.startswith("/"):
            cover = "/" + cover

        cover_url = BASE_URL.rstrip("/") + cover

        print("RETURN ITEM:", {
            "name": name,
            "type": dish_type,
            "cover_url": cover_url
        })

        result.append({
            "name": name,
            "type": dish_type,       # 中文
            "cover_url": cover_url   # 永远非 None
        })

    return jsonify(result)


@app.route("/dishs/<path:filepath>")
def serve_dish(filepath):
    abs_path = os.path.abspath(os.path.join(DISHS_ROOT, filepath))
    if not abs_path.startswith(DISHS_ROOT):
        abort(400)
    if not os.path.isfile(abs_path):
        abort(404)
    return send_from_directory(
        os.path.dirname(abs_path),
        os.path.basename(abs_path)
    )


@app.route("/api/health")
def health():
    return jsonify({"status": "ok"})


if __name__ == "__main__":
    print("🚀 imager.py started")
    app.run(host=HOST, port=PORT, debug=False, threaded=True)
