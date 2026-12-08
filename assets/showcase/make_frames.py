from PIL import Image, ImageDraw, ImageFont
from pathlib import Path

BASE = Path(__file__).resolve().parent
FRAMES = BASE / "frames"
FRAMES.mkdir(exist_ok=True)

W, H = 1280, 720
CREAM = (247, 243, 232)
INK = (24, 24, 24)
FONT = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"

shots = BASE.parent.parent / "shots"
eval_chart = BASE.parent.parent / "eval" / "results.png"

segments = [
    (BASE / "hero-scene.png", "流明 Lumen · 照片不离开这台设备", 30),
    (shots / "home.png", "八个内置示例，无摄像头也能演示", 30),
    (shots / "medicine-result.png", "药盒结果：7 天内到期提醒先行", 30),
    (shots / "snack-result.png", "食品结果：已过期与过敏原先播报", 30),
    (BASE / "safety-scene.png", "安全提醒先说出口", 30),
    (BASE / "offline-scene.png", "离线可用 · 识别在本机完成", 30),
    (eval_chart, "2,221 张真实图 + 评测对比，局限如实标注", 26),
]


def contain(img, max_w, max_h):
    scale = min(max_w / img.width, max_h / img.height)
    return img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS)


def wrap(draw, text, font, max_w):
    lines, line = [], ""
    for ch in text:
        trial = line + ch
        if draw.textlength(trial, font=font) <= max_w:
            line = trial
        else:
            lines.append(line)
            line = ch
    if line:
        lines.append(line)
    return lines


for idx, (src, title, size) in enumerate(segments, 1):
    src = Path(src)
    img = Image.open(src).convert("RGB")
    img = contain(img, 1180, 500)
    canvas = Image.new("RGB", (W, H), CREAM)
    canvas.paste(img, ((W - img.width) // 2, 40 + (500 - img.height) // 2))

    draw = ImageDraw.Draw(canvas)
    font = ImageFont.truetype(FONT, size)
    lines = wrap(draw, title, font, 1100)
    band_h = 64 if len(lines) == 1 else 92
    band_y = H - band_h - 28
    draw.rectangle((50, band_y, W - 50, band_y + band_h), outline=INK, width=3, fill=CREAM)
    total_h = len(lines) * (size + 8)
    text_y = band_y + (band_h - total_h) // 2
    for line in lines:
        tw = draw.textlength(line, font=font)
        draw.text(((W - tw) // 2, text_y), line, font=font, fill=INK)
        text_y += size + 8

    out = FRAMES / f"frame_{idx:02d}.png"
    canvas.save(out)
    print(out)
