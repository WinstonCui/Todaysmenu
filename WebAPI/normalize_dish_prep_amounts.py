import json
import os
import re
from typing import Any, Dict

BASE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dish_prep")

_UNIT_NORMALIZE = {
    "千克": "kg",
    "公斤": "kg",
    "克": "g",
    "毫升": "ml",
    "升": "L",
    "汤匙": "勺",
    "茶匙": "勺",
    "大勺": "勺",
    "小勺": "勺",
    "匙": "勺",
}


def _strip_noise(text: Any) -> str:
    if text is None:
        return ""
    s = str(text).strip()

    # Remove bracketed notes
    s = re.sub(r"\([^)]*\)", "", s)
    s = re.sub(r"（[^）]*）", "", s)
    s = re.sub(r"\[[^\]]*\]", "", s)
    s = re.sub(r"【[^】]*】", "", s)

    # Remove obvious preparation descriptors
    s = re.sub(
        r"(切(?:片|丝|段|块|丁)?|剁碎|拍碎|洗净|去皮|去核|去籽|焯水|泡发|沥干|备用|按需|根据口味)",
        "",
        s,
    )

    s = re.sub(r"\s+", " ", s).strip()
    return s


def _normalize_units(s: str) -> str:
    out = s
    # Full-width digits -> half-width
    trans = str.maketrans("０１２３４５６７８９", "0123456789")
    out = out.translate(trans)

    for k, v in _UNIT_NORMALIZE.items():
        out = out.replace(k, v)

    # normalize spaces between number and unit: "1 勺" -> "1勺"
    out = re.sub(r"(\d+(?:\.\d+)?)\s*(g|kg|ml|L|勺|个|根|片|瓣|把|颗|块|条|张)", r"\1\2", out)
    return out


def normalize_amount(amount: Any) -> str:
    s = _strip_noise(amount)
    if not s:
        return "适量"
    if "适量" in s:
        return "适量"

    s = _normalize_units(s)

    # Extract first explicit number+unit
    m = re.search(r"(\d+(?:\.\d+)?)(g|kg|ml|L|勺|个|根|片|瓣|把|颗|块|条|张)", s)
    if m:
        return f"{m.group(1)}{m.group(2)}"

    # Pure number fallback => 个
    m2 = re.search(r"\d+(?:\.\d+)?", s)
    if m2 and len(s) <= 6:
        return f"{m2.group(0)}个"

    # Keep short meaningful strings, else default
    s = s.strip()
    return s if 0 < len(s) <= 12 else "适量"


def _normalize_list(items: Any) -> Any:
    if not isinstance(items, list):
        return items
    out = []
    for it in items:
        if not isinstance(it, dict):
            continue
        item_name = (it.get("item") or "").strip()
        if not item_name:
            continue
        it["amount"] = normalize_amount(it.get("amount"))
        out.append(it)
    return out


def normalize_dish_json(path: str) -> bool:
    try:
        with open(path, "r", encoding="utf-8") as f:
            data: Dict[str, Any] = json.load(f)
    except Exception as e:
        print(f"❌ 读取失败: {path} ({e})")
        return False

    cat = data.get("ingredients_category")
    if not isinstance(cat, dict):
        return False

    changed = False

    if "main_ingredients" in cat:
        before = json.dumps(cat.get("main_ingredients"), ensure_ascii=False, sort_keys=True)
        cat["main_ingredients"] = _normalize_list(cat.get("main_ingredients"))
        after = json.dumps(cat.get("main_ingredients"), ensure_ascii=False, sort_keys=True)
        changed = changed or (before != after)

    if "side_ingredients" in cat:
        before = json.dumps(cat.get("side_ingredients"), ensure_ascii=False, sort_keys=True)
        cat["side_ingredients"] = _normalize_list(cat.get("side_ingredients"))
        after = json.dumps(cat.get("side_ingredients"), ensure_ascii=False, sort_keys=True)
        changed = changed or (before != after)

    if changed:
        data["ingredients_category"] = cat
        try:
            with open(path, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=4)
            return True
        except Exception as e:
            print(f"❌ 写入失败: {path} ({e})")
            return False

    return False


def main():
    if not os.path.isdir(BASE_DIR):
        print(f"目录不存在: {BASE_DIR}")
        return

    dish_files = []
    for root, dirs, files in os.walk(BASE_DIR):
        if os.path.abspath(root) == os.path.abspath(BASE_DIR):
            continue
        if "dish.json" in files:
            dish_files.append(os.path.join(root, "dish.json"))

    if not dish_files:
        print("未找到任何子目录 dish.json")
        return

    updated = 0
    for p in sorted(dish_files):
        if normalize_dish_json(p):
            updated += 1
            print(f"✅ 已规范化: {p}")
        else:
            print(f"- 无需修改/无数据: {p}")

    print(f"\n完成: 共扫描 {len(dish_files)} 个 dish.json，修改 {updated} 个。")


if __name__ == "__main__":
    main()
