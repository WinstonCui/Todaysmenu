# imager.py
# -*- coding: utf-8 -*-

import os
import json
import random
from flask import Flask, jsonify, request, send_from_directory, abort
from flask_cors import CORS

HOST = "0.0.0.0"
PORT = 8000
BASE_URL = "https://cuizhengkun.cn"     # 用于拼接图片 URL

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MENU_FILE = os.path.join(BASE_DIR, "menu.json")
DISHS_ROOT = os.path.join(BASE_DIR, "dishs")

app = Flask(__name__)
CORS(app)

# =============================
#   全局不重复随机菜池（单用户）
# =============================
with open(MENU_FILE, "r", encoding="utf-8") as f:
    MENU = json.load(f)

RANDOM_POOL = []


def get_pool():
    """
    获取全局不重复菜池：
    - 空时自动复制 menu.json
    - 洗牌（random.shuffle）
    """
    global RANDOM_POOL
    if not RANDOM_POOL:
        RANDOM_POOL = MENU.copy()
        random.shuffle(RANDOM_POOL)
        print("♻️  菜池已重建 & 洗牌:", [x["name"] for x in RANDOM_POOL])
    return RANDOM_POOL


def pick_one():
    """
    从洗好的池子中 pop 1 个菜
    - pop 确保不重复
    - 若池空 → 重新洗牌
    """
    pool = get_pool()
    if not pool:
        pool = get_pool()
    return RANDOM_POOL.pop()


# =============================
#   API 接口
# =============================

@app.route("/api/getmenu", methods=["GET"])
def getmenu():
    qty = int(request.args.get("QTY", 1))

    result = []
    for _ in range(qty):
        item = pick_one()
        name = item.get("name")
        dish_type = item.get("type")

        # ---- 确定封面路径 ----
        cover = item.get("cover")
        if not cover:
            recipes = item.get("recipes") or []
            if recipes:
                cover = random.choice(recipes)
            else:
                cover = ""  # 理论不会发生

        if not cover.startswith("/"):
            cover = "/" + cover

        cover_url = BASE_URL.rstrip("/") + cover

        result.append({
            "name": name,
            "type": dish_type,
            "cover_url": cover_url
        })

    print("🍽 返回:", [x["name"] for x in result])
    return jsonify(result)


@app.route("/dishs/<path:filepath>")
def serve_dish(filepath):
    """
    图片真实读取接口：从服务器硬盘读取图片返回
    https://cuizhengkun.cn/dishs/红烧肉/cover.png
    """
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
