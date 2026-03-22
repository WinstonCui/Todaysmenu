# imager.py
# -*- coding: utf-8 -*-

import os
import json
import random
import time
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
#   全局变量
# =============================
RANDOM_POOL = []
LAST_MTIME = 0  # 用于记录 menu.json 上次的修改时间戳

def load_menu_from_file():
    """从硬盘读取 menu.json 并返回数据"""
    try:
        with open(MENU_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data
    except Exception as e:
        print(f"❌ 读取文件失败: {e}")
        return []

# 初始加载一次，记录初始时间
MENU = load_menu_from_file()
if os.path.exists(MENU_FILE):
    LAST_MTIME = os.path.getmtime(MENU_FILE)

def get_pool():
    """
    获取全局不重复菜池：
    1. 检查 menu.json 是否被修改，如果修改了，强制重载并洗牌。
    2. 如果池子空了，从当前内存中的 MENU 重新填充并洗牌。
    """
    global RANDOM_POOL, MENU, LAST_MTIME

    # 1. 检测文件变化 (Hot Reload)
    try:
        if os.path.exists(MENU_FILE):
            current_mtime = os.path.getmtime(MENU_FILE)
            # 如果当前修改时间 > 上次记录的时间，说明文件变了
            if current_mtime > LAST_MTIME:
                print(f"🔄 检测到 menu.json 更新 (Time: {time.ctime(current_mtime)})")
                new_data = load_menu_from_file()
                if new_data: # 确保读取成功才更新
                    MENU = new_data
                    LAST_MTIME = current_mtime
                    RANDOM_POOL = [] # 强制清空池子，触发下方的重新填充
                    print(f"✅ 菜单已热更新，当前共有 {len(MENU)} 道菜")
    except Exception as e:
        print(f"⚠️ 文件检测出错: {e}")

    # 2. 池子为空时的填充逻辑
    if not RANDOM_POOL:
        # 使用最新的 MENU 填充池子
        if not MENU:
            # 如果万一 MENU 为空（比如文件读坏了），尝试重新读一次兜底
            MENU = load_menu_from_file()
        
        RANDOM_POOL = MENU.copy()
        random.shuffle(RANDOM_POOL)
        print(f"♻️  菜池已洗牌 (Pool Refilled), 剩余: {len(RANDOM_POOL)}")

    return RANDOM_POOL


def pick_one():
    pool = get_pool()
    if not pool:
        return {} # 防止空池报错
    return pool.pop()


# =============================
#   API 接口
# =============================

@app.route("/api/getmenu", methods=["GET"])
def getmenu():
    qty_str = request.args.get("QTY", "1")
    try:
        qty = int(qty_str)
    except ValueError:
        qty = 1

    result = []
    for _ in range(qty):
        item = pick_one()
        if not item: continue # 跳过空数据

        name = item.get("name")
        dish_type = item.get("type")
        
        # ⭐ 新增：获取 version 字段，如果 JSON 里没写，则默认为 1
        version = item.get("version", 1)

        # ---- 确定封面路径 ----
        cover = item.get("cover")
        if not cover:
            recipes = item.get("recipes") or []
            if recipes:
                cover = random.choice(recipes)
            else:
                cover = ""

        if cover and not cover.startswith("/"):
            cover = "/" + cover

        # 防止 cover 为空时的拼接错误
        if cover:
            cover_url = BASE_URL.rstrip("/") + cover
        else:
            cover_url = ""

        # ⭐ 在返回给前端的字典中加入 version
        result.append({
            "name": name,
            "type": dish_type,
            "cover_url": cover_url,
            "version": version
        })

    # 简单打印日志，防止中文编码报错
    try:
        print("🍽 返回:", [f"{x['name']}(v{x['version']})" for x in result])
    except:
        print("🍽 返回: [Encoding Error in Log]")
        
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
    print(f"🚀 DishAPI started on {HOST}:{PORT}")
    print(f"📂 Watching file: {MENU_FILE}")
    app.run(host=HOST, port=PORT, debug=False, threaded=True)