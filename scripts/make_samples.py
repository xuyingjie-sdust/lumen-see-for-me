#!/usr/bin/env python3
"""Render synthetic demo labels. These are not photographs of real products."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

FONT_PATH = "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc"
OUT = Path(__file__).resolve().parents[1] / "public" / "samples"
ICONS = Path(__file__).resolve().parents[1] / "public" / "icons"

SAMPLES = {
    "medicine-soon.png": [
        "演示药盒",
        "品名：安稳片",
        "规格：0.25克 x 24片",
        "用法用量：一次2片，一日3次",
        "有效期至：2026年12月10日",
        "演示专用不是真实药品",
    ],
    "snack-expired.png": [
        "演示食品",
        "品名：花生牛奶燕麦棒",
        "配料：燕麦、花生、全脂牛奶粉、白砂糖",
        "生产日期：2024年01月15日",
        "保质期：12个月",
        "演示专用不是真实商品",
    ],
    "cafe-menu.png": [
        "街角咖啡菜单",
        "美式咖啡 18元",
        "拿铁 22元",
        "花生摩卡 peanut 26元",
        "鸡蛋三明治 28元",
        "热牛奶 16元",
        "演示专用不是真实商品",
    ],
    "biscuit-label.png": [
        "燕麦饼干配料表",
        "品名：燕麦夹心饼干",
        "配料：小麦粉、花生酱、全脂牛奶粉、",
        "白砂糖、鸡蛋、食用盐",
        "生产日期：2026年11月01日",
        "保质期：12个月",
        "过敏原：含麸质、花生、牛奶、鸡蛋",
        "演示专用不是真实商品",
    ],
    "bus-sign.png": [
        "示范路公交站",
        "12路 开往图书馆",
        "首班 06:30 末班 21:00",
        "36路 开往体育馆",
        "首班 06:00 末班 20:30",
        "请留意脚下台阶",
        "演示专用不是真实站牌",
    ],
    "letter.png": [
        "学生事务处",
        "尊敬的林同学",
        "第一段",
        "图书馆周六延长开放到晚上八点，请带学生证。",
        "第二段",
        "请于2026年12月20日前提交读书笔记。",
        "此致",
        "学生事务处",
        "演示专用不是真实信件",
    ],
    "shampoo.png": [
        "清风洗发水",
        "品牌：清风",
        "品名：清爽去屑洗发水",
        "净含量：500毫升",
        "生产日期：2026年12月01日",
        "保质期：36个月",
        "演示专用不是真实商品",
    ],
    "blurry-label.png": [
        "品名：手写药膏",
        "生产日期：2023年08月02日",
        "保质期：6个月",
        "演示专用失败样本",
    ],
}


def render(lines: list[str], blur: bool) -> Image.Image:
    font = ImageFont.truetype(FONT_PATH, 58, index=0)
    small = ImageFont.truetype(FONT_PATH, 36, index=0)
    padding = 100
    line_h = 96
    width = 2000
    height = padding * 2 + line_h * len(lines) + 70
    img = Image.new("RGB", (width, height), "white")
    draw = ImageDraw.Draw(img)
    draw.rectangle([24, 24, width - 24, height - 24], outline="black", width=8)
    y = padding
    for index, line in enumerate(lines):
        face = font if index == 0 else font
        draw.text((padding, y), line, fill="black", font=face)
        y += line_h
    draw.text((padding, height - 78), "合成演示图", fill="#222222", font=small)
    if blur:
        img = img.rotate(8, expand=True, fillcolor=(176, 176, 176))
        img = ImageEnhance.Contrast(img).enhance(0.4)
        img = img.filter(ImageFilter.GaussianBlur(radius=4.4))
        small_img = img.resize((img.width // 3, img.height // 3), Image.Resampling.BILINEAR)
        img = small_img.resize((small_img.width * 2, small_img.height * 2), Image.Resampling.BILINEAR)
    return img


def icon(size: int) -> Image.Image:
    img = Image.new("RGB", (size, size), "#fffdf6")
    draw = ImageDraw.Draw(img)
    margin = int(size * 0.08)
    draw.rounded_rectangle(
        [margin, margin, size - margin, size - margin],
        radius=int(size * 0.14),
        outline="#111111",
        width=max(6, size // 28),
    )
    cx = size // 2
    cy = int(size * 0.42)
    radius = int(size * 0.16)
    draw.ellipse(
        [cx - radius, cy - radius, cx + radius, cy + radius],
        fill="#ffe14a",
        outline="#111111",
        width=max(4, size // 40),
    )
    stem_w = int(size * 0.06)
    stem_top = cy + radius + int(size * 0.03)
    draw.rectangle([cx - stem_w, stem_top, cx + stem_w, stem_top + int(size * 0.12)], fill="#111111")
    base_w = int(size * 0.22)
    base_top = stem_top + int(size * 0.12)
    draw.rectangle([cx - base_w, base_top, cx + base_w, base_top + int(size * 0.05)], fill="#111111")
    return img


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    ICONS.mkdir(parents=True, exist_ok=True)
    for name, lines in SAMPLES.items():
        img = render(lines, blur=name.startswith("blurry"))
        img.save(OUT / name, "PNG", dpi=(300, 300))
        print(name, img.size)
    icon(192).save(ICONS / "icon-192.png", "PNG")
    icon(512).save(ICONS / "icon-512.png", "PNG")


if __name__ == "__main__":
    main()
