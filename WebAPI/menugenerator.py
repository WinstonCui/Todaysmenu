import os
import json

BASE_DIR = "dishs"
OUTPUT = "menu.json"

menu = []

IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".gif"}

if not os.path.isdir(BASE_DIR):
    print(f"目录不存在：{BASE_DIR}")
else:
    for entry in sorted(os.listdir(BASE_DIR)):
        dish_dir = os.path.join(BASE_DIR, entry)
        if not os.path.isdir(dish_dir):
            continue

        # --- 重命名阶段：把需要重命名的文件先改为临时名，避免冲突 ---
        files = sorted(os.listdir(dish_dir))
        to_rename = []
        for fn in files:
            name, ext = os.path.splitext(fn)
            lower_name = name.lower()
            lower_ext = ext.lower()
            # 跳过 json 文件，以及封面文件（cover.*）
            if lower_ext == ".json":
                continue
            if lower_name == "cover":
                continue
            # 只处理图片扩展名
            if lower_ext in IMAGE_EXTS:
                to_rename.append(fn)

        # 如果需要重命名，先改为临时名
        temp_names = []
        if to_rename:
            for i, fn in enumerate(to_rename, start=1):
                src = os.path.join(dish_dir, fn)
                temp = os.path.join(dish_dir, f".__tmp__{i}__{fn}")
                try:
                    os.rename(src, temp)
                    temp_names.append(temp)
                except Exception as e:
                    print(f"重命名 {src} 到临时名失败: {e}")

            # 再把临时名按顺序改为 1.ext, 2.ext ... 保留扩展名
            for i, temp in enumerate(sorted(temp_names), start=1):
                _, orig = os.path.split(temp)
                # extract original extension from temp filename suffix
                # temp was created from original fn, so extract extension from suffix after last '__'
                try:
                    parts = orig.split('__')
                    original_fn = '__'.join(parts[2:]) if len(parts) >= 3 else orig
                    _, ext = os.path.splitext(original_fn)
                except Exception:
                    ext = os.path.splitext(orig)[1]
                new_name = f"{i}{ext.lower()}"
                dst = os.path.join(dish_dir, new_name)
                try:
                    # if destination exists, remove it first
                    if os.path.exists(dst):
                        os.remove(dst)
                    os.rename(temp, dst)
                except Exception as e:
                    print(f"将临时文件 {temp} 重命名为 {dst} 失败: {e}")

        # --- 生成 menu 条目 ---
        dish_json = os.path.join(dish_dir, "dish.json")
        if not os.path.isfile(dish_json):
            # 跳过没有 dish.json 的目录
            continue

        try:
            with open(dish_json, "r", encoding="utf-8") as f:
                meta = json.load(f)
        except Exception as e:
            print(f"读取 {dish_json} 失败: {e}")
            continue

        name = meta.get("name")
        dtype = meta.get("type")
        style = meta.get("style")
        category = meta.get("category")

        # cover 支持 cover.jpg|png|gif
        cover_url = None
        for ext in (".jpg", ".png", ".jpeg", ".gif"):
            candidate = os.path.join(dish_dir, f"cover{ext}")
            if os.path.isfile(candidate):
                cover_url = f"/{BASE_DIR}/{entry}/cover{ext}"
                break

        # 收集 recipes：目录下除 dish.json 和 cover.* 之外的所有图片（jpg/png/gif/jpeg）
        recipes = []
        for fn in sorted(os.listdir(dish_dir)):
            lower = fn.lower()
            name_part, ext = os.path.splitext(lower)
            if ext not in IMAGE_EXTS:
                continue
            if name_part == 'cover':
                continue
            # 形成 URL 保持原扩展名大小写与原文件名
            recipes.append(f"/{BASE_DIR}/{entry}/{fn}")

        item = {}
        if name is not None:
            item["name"] = name
        if dtype is not None:
            item["type"] = dtype
        if style is not None:
            item["style"] = style
        if category is not None:
            item["category"] = category
        item["cover"] = cover_url
        item["recipes"] = recipes

        menu.append(item)

# 写出 menu.json（如果已存在直接覆盖）
with open(OUTPUT, "w", encoding="utf-8") as f:
    json.dump(menu, f, ensure_ascii=False, indent=2)

print(f"生成完成：{OUTPUT}（共 {len(menu)} 个菜）")
