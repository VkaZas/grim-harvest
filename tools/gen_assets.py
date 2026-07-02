"""Grim Harvest 素材流水线（spec §7）。

用法:
  GEMINI_API_KEY=... python tools/gen_assets.py [--force] [--only id1,id2]

流程: manifest 条目 -> Gemini 生图 -> 洋红抠图(阈值+腐蚀清边) -> 按网格切分 ->
      逐帧 bbox 居中到固定 cell -> NEAREST 缩放 -> 拼回 sheet -> assets/gen/{id}.png
raw 原图缓存在 tools/raw/ 便于人工复查; 输出已存在时跳过(--force 覆盖)。
"""

import base64
import json
import os
import sys
import time
from pathlib import Path

import requests
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "tools" / "raw"
OUT = ROOT / "public" / "assets" / "gen"
MODEL = "gemini-3.1-flash-image"
API = f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent"

MAGENTA = (255, 0, 255)
MAGENTA_THRESHOLD = 130  # 颜色距离阈值（宽松，含 jpg 压缩噪声）


def gen_image(prompt: str, api_key: str) -> Image.Image:
    body = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseModalities": ["IMAGE"]},
    }
    for attempt in range(3):
        r = requests.post(API, params={"key": api_key}, json=body, timeout=120)
        if r.status_code == 429:
            wait = 20 * (attempt + 1)
            print(f"  429 rate limited, sleep {wait}s")
            time.sleep(wait)
            continue
        r.raise_for_status()
        data = r.json()
        for part in data["candidates"][0]["content"]["parts"]:
            if "inlineData" in part:
                img_bytes = base64.b64decode(part["inlineData"]["data"])
                from io import BytesIO
                return Image.open(BytesIO(img_bytes)).convert("RGB")
        raise RuntimeError("no image part in response")
    raise RuntimeError("rate limited after retries")


def remove_magenta(img: Image.Image) -> Image.Image:
    """阈值抠图 + alpha 腐蚀清边（review §7：不做精确色匹配）"""
    rgba = img.convert("RGBA")
    px = rgba.load()
    w, h = rgba.size
    mask = Image.new("L", (w, h), 255)
    mp = mask.load()
    for y in range(h):
        for x in range(w):
            r, g, b, _ = px[x, y]
            d2 = (r - MAGENTA[0]) ** 2 + (g - MAGENTA[1]) ** 2 + (b - MAGENTA[2]) ** 2
            if d2 < MAGENTA_THRESHOLD**2:
                mp[x, y] = 0
    # 腐蚀 2px 清除抗锯齿彩边
    mask = mask.filter(ImageFilter.MinFilter(5))
    rgba.putalpha(mask)
    return rgba


def frame_from(region: Image.Image, cell: int) -> Image.Image:
    """bbox 裁剪 -> 等比缩放(NEAREST) -> 居中入 cell"""
    bbox = region.getbbox()
    if bbox is None:
        return Image.new("RGBA", (cell, cell), (0, 0, 0, 0))
    cropped = region.crop(bbox)
    scale = min((cell * 0.92) / cropped.width, (cell * 0.92) / cropped.height)
    nw, nh = max(1, int(cropped.width * scale)), max(1, int(cropped.height * scale))
    resized = cropped.resize((nw, nh), Image.NEAREST)
    out = Image.new("RGBA", (cell, cell), (0, 0, 0, 0))
    out.paste(resized, ((cell - nw) // 2, (cell - nh) // 2))
    return out


def validate(sheet: Image.Image, entry_id: str) -> list[str]:
    warnings = []
    alpha = sheet.getchannel("A")
    coverage = sum(1 for a in alpha.getdata() if a > 10) / (sheet.width * sheet.height)
    if coverage < 0.04:
        warnings.append(f"{entry_id}: alpha coverage too low ({coverage:.2%}) — 可能抠空了")
    if coverage > 0.95:
        warnings.append(f"{entry_id}: alpha coverage too high ({coverage:.2%}) — 洋红可能没抠掉")
    # 洋红残留检测
    px = sheet.convert("RGBA").load()
    residue = 0
    for y in range(0, sheet.height, 4):
        for x in range(0, sheet.width, 4):
            r, g, b, a = px[x, y]
            if a > 128 and r > 200 and b > 200 and g < 90:
                residue += 1
    if residue > 12:
        warnings.append(f"{entry_id}: magenta residue ({residue} sampled px)")
    return warnings


def process(entry: dict, api_key: str, force: bool) -> list[str]:
    entry_id = entry["id"]
    out_path = OUT / f"{entry_id}.png"
    if out_path.exists() and not force:
        print(f"skip {entry_id} (exists)")
        return []
    raw_path = RAW / f"{entry_id}.png"
    if raw_path.exists() and not force:
        img = Image.open(raw_path).convert("RGB")
        print(f"reuse raw {entry_id}")
    else:
        style = MANIFEST["style"] if not entry.get("keepBg") else "painted dark fantasy character portrait, rich detail"
        prompt = f"{entry['prompt']}, {style}"
        print(f"gen {entry_id} ...")
        img = gen_image(prompt, api_key)
        raw_path.parent.mkdir(parents=True, exist_ok=True)
        img.save(raw_path)
        time.sleep(4)  # 免费层限速保护

    cols, rows = entry["grid"]
    cell = entry["cell"]
    if entry.get("keepBg"):
        sheet = img.resize((cell, cell), Image.LANCZOS).convert("RGBA")
        warnings = []
    else:
        rgba = remove_magenta(img)
        fw, fh = rgba.width // cols, rgba.height // rows
        sheet = Image.new("RGBA", (cell * cols, cell * rows), (0, 0, 0, 0))
        for ry in range(rows):
            for rx in range(cols):
                region = rgba.crop((rx * fw, ry * fh, (rx + 1) * fw, (ry + 1) * fh))
                sheet.paste(frame_from(region, cell), (rx * cell, ry * cell))
        warnings = validate(sheet, entry_id)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)
    print(f"  -> {out_path.relative_to(ROOT)} {sheet.size}")
    return warnings


if __name__ == "__main__":
    api_key = os.environ.get("GEMINI_API_KEY", "")
    if not api_key:
        sys.exit("GEMINI_API_KEY not set")
    force = "--force" in sys.argv
    only = None
    if "--only" in sys.argv:
        only = set(sys.argv[sys.argv.index("--only") + 1].split(","))
    MANIFEST = json.loads((ROOT / "tools" / "manifest.json").read_text(encoding="utf-8"))
    all_warnings = []
    for entry in MANIFEST["entries"]:
        if only and entry["id"] not in only:
            continue
        try:
            all_warnings += process(entry, api_key, force)
        except Exception as e:  # noqa: BLE001
            all_warnings.append(f"{entry['id']}: FAILED {e}")
            print(f"  !! {entry['id']} failed: {e}")
    print("\n=== summary ===")
    if all_warnings:
        for w in all_warnings:
            print("WARN", w)
        (ROOT / "tools" / "fallback_needed.txt").write_text("\n".join(all_warnings), encoding="utf-8")
    else:
        print("all clean")
