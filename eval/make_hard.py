#!/usr/bin/env python3
"""Build a synthetic hard-case OCR eval set from eval/manifest.jsonl.

Part A degrades real photos (one primary degradation each); Part B renders
expiry / dose stamps onto real photos and optionally degrades them once more.
Same --seed + same inputs => byte-identical output.

    python3 eval/make_hard.py --seed 20261208 --n-degraded 240 --n-stamp 260
"""
from __future__ import annotations

import argparse, calendar, json, math, random
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Callable

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
MANIFEST, IMAGES = ROOT / "manifest.jsonl", ROOT / "images"
OUT_DIR = ROOT / "hard"
OUT_IMAGES, OUT_LABELS = OUT_DIR / "images", OUT_DIR / "labels.jsonl"
FONT_PATH = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
FONT_INDEX = 2  # Simplified Chinese face inside the Noto CJK collection
TODAY, MAX_LONG, JPEG_QUALITY, NL = date(2026, 12, 7), 1600, 90, chr(10)

Img, Params = np.ndarray, dict[str, Any]
Degrade = Callable[[Img, random.Random, np.random.Generator, bool], tuple[Img, Params]]
_FONTS: dict[int, ImageFont.FreeTypeFont] = {}

# --------------------------------------------------------------------------- io
def load_records() -> list[dict[str, Any]]:
    """Manifest rows whose image exists and decodes."""
    rows = []
    for line in MANIFEST.read_text(encoding="utf-8").splitlines():
        if line.strip():
            rec = json.loads(line)
        else:
            continue
        path = IMAGES / f"{rec['id']}.jpg"
        if path.exists() and cv2.imread(str(path)) is not None:
            rows.append(rec)
    return rows

def fit_long_side(img: Img, long_side: int) -> Img:
    """Shrink so the long side is <= long_side (never upscales)."""
    h, w = img.shape[:2]
    s = long_side / max(h, w)
    if s < 1.0:
        img = cv2.resize(img, (max(1, round(w * s)), max(1, round(h * s))), interpolation=cv2.INTER_AREA)
    return img

def load_image(rec_id: str) -> Img | None:
    img = cv2.imread(str(IMAGES / f"{rec_id}.jpg"), cv2.IMREAD_COLOR)
    return None if img is None else fit_long_side(img, MAX_LONG)

def u(rnd: random.Random, lo: float, hi: float, mild: bool = False) -> float:
    """Uniform draw; 'mild' keeps the value in the low 55% of the range."""
    return rnd.uniform(lo, lo + (hi - lo) * 0.55) if mild else rnd.uniform(lo, hi)

# ------------------------------------------------------------------ degradations
def low_light_noise(img: Img, rnd: random.Random, npr: np.random.Generator, mild: bool = False) -> tuple[Img, Params]:
    gamma, sigma = u(rnd, 1.8, 2.8, mild), u(rnd, 12.0, 30.0, mild)
    cast = [round(u(rnd, 0.90, 1.06, mild), 3) for _ in range(3)]  # BGR gains
    x = (img.astype(np.float32) / 255.0) ** gamma * 255.0 * np.array(cast, np.float32)
    x += npr.normal(0.0, sigma, x.shape).astype(np.float32)
    return np.clip(x, 0, 255).astype(np.uint8), {"type": "low_light_noise", "gamma": round(gamma, 3), "noise_sigma": round(sigma, 2), "color_cast_bgr": cast}

def glare(img: Img, rnd: random.Random, npr: np.random.Generator, mild: bool = False) -> tuple[Img, Params]:
    """1-3 near-white specular blobs with gaussian-soft edges; blob 0 hits the centre third."""
    h, w = img.shape[:2]
    short, out, blobs = min(h, w), img.astype(np.float32), []
    n, alpha = int(round(u(rnd, 1, 3, mild))), u(rnd, 0.75, 0.95, mild)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    for i in range(n):
        rx, ang = u(rnd, 0.08, 0.22, mild) * short, u(rnd, 0.0, 180.0, mild)
        ry = min(0.22 * short, max(0.08 * short, rx * u(rnd, 0.6, 1.0, mild)))  # both semi-axes stay within 8-22%
        cx, cy = (u(rnd, w / 3, 2 * w / 3, mild), u(rnd, h / 3, 2 * h / 3, mild)) if i == 0 else (u(rnd, 0.0, w, mild), u(rnd, 0.0, h, mild))
        t = math.radians(ang)
        dx, dy = xx - cx, yy - cy
        a, b = dx * math.cos(t) + dy * math.sin(t), -dx * math.sin(t) + dy * math.cos(t)
        m = (alpha * np.exp(-0.5 * ((a / rx) ** 2 + (b / ry) ** 2) ** 2))[..., None]  # flat core, soft rim
        out = out * (1.0 - m) + np.array([250.0, 252.0, 255.0], np.float32) * m
        blobs.append({"cx": round(cx, 1), "cy": round(cy, 1), "rx": round(rx, 1), "ry": round(ry, 1), "angle_deg": round(ang, 1)})
    return np.clip(out, 0, 255).astype(np.uint8), {"type": "glare", "blobs": blobs, "alpha": round(alpha, 3)}

def perspective_tilt(img: Img, rnd: random.Random, npr: np.random.Generator, mild: bool = False) -> tuple[Img, Params]:
    """Real 3D tilt, pinhole projection (focal = 1.2 * long side), cropped to content."""
    h, w = img.shape[:2]
    deg, axis, f = u(rnd, 20.0, 45.0, mild), rnd.choice(["vertical", "horizontal"]), 1.2 * max(h, w)
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    src = np.array([[0, 0], [w, 0], [w, h], [0, h]], np.float32)
    if axis == "vertical":  # rotate about the y axis
        rot = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    else:  # rotate about the x axis
        rot = np.array([[1, 0, 0], [0, c, s], [0, -s, c]])
    p3 = np.hstack([(src - np.array([w / 2, h / 2], np.float32)).astype(np.float64), np.zeros((4, 1))]) @ rot.T
    proj = np.column_stack([f * p3[:, 0] / (f + p3[:, 2]), f * p3[:, 1] / (f + p3[:, 2])])
    lo = proj.min(axis=0)
    size = (int(math.ceil(proj[:, 0].max() - lo[0])), int(math.ceil(proj[:, 1].max() - lo[1])))
    m = cv2.getPerspectiveTransform(src, (proj - lo).astype(np.float32))
    warped = cv2.warpPerspective(img, m, size, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(238, 242, 245))
    cover = cv2.warpPerspective(np.full((h, w), 255, np.uint8), m, size, flags=cv2.INTER_NEAREST, borderValue=0)
    x, y, bw, bh = cv2.boundingRect(cover)
    return warped[y:y + bh, x:x + bw], {"type": "perspective_tilt", "axis": axis, "angle_deg": round(deg, 2)}

def cylinder_warp(img: Img, rnd: random.Random, npr: np.random.Generator, mild: bool = False) -> tuple[Img, Params]:
    """Label wrapped on a bottle: x -> radius * sin(theta), darker toward the edges."""
    h, w = img.shape[:2]
    radius, shade, half = u(rnd, 0.55, 0.90, mild) * w, u(rnd, 0.5, 0.8, mild), (w - 1) / 2.0
    xo = np.arange(w, dtype=np.float32) - half
    theta = np.arcsin(np.clip(xo / radius, -1.0, 1.0))
    map_x = np.tile((theta / math.asin(min(1.0, half / radius)) * half + half)[None, :], (h, 1)).astype(np.float32)
    map_y = np.tile(np.arange(h, dtype=np.float32)[:, None], (1, w))
    out = cv2.remap(img, map_x, map_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    fall = 1.0 - (1.0 - shade) * (2.0 * xo / max(w - 1, 1)) ** 2
    out = np.clip(out.astype(np.float32) * fall[None, :, None], 0, 255).astype(np.uint8)
    return out, {"type": "cylinder_warp", "radius_ratio": round(radius / w, 3), "edge_shading": round(shade, 3)}

def motion_blur(img: Img, rnd: random.Random, npr: np.random.Generator, mild: bool = False) -> tuple[Img, Params]:
    """Linear kernel, length in px measured at a 1600 px long side."""
    h, w = img.shape[:2]
    length, deg = u(rnd, 9.0, 25.0, mild) * max(h, w) / 1600.0, u(rnd, 0.0, 180.0, mild)
    k = max(3, int(round(length)) | 1)
    ker, c, t = np.zeros((k, k), np.float32), (k - 1) / 2.0, math.radians(deg)
    dx, dy = math.cos(t) * c, math.sin(t) * c
    p0, p1 = (int(round(c - dx)), int(round(c - dy))), (int(round(c + dx)), int(round(c + dy)))
    cv2.line(ker, p0, p1, 1.0, 1)
    ker /= max(float(ker.sum()), 1e-6)
    return cv2.filter2D(img, -1, ker, borderType=cv2.BORDER_REPLICATE), {"type": "motion_blur", "length_px": round(length, 2), "angle_deg": round(deg, 1)}

def finger_occlusion(img: Img, rnd: random.Random, npr: np.random.Generator, mild: bool = False) -> tuple[Img, Params]:
    """One skin-coloured capsule entering from an edge, covering 8-20% of the frame."""
    h, w = img.shape[:2]
    area = u(rnd, 0.08, 0.20, mild) * h * w
    edge = rnd.choice(["left", "right", "top", "bottom"])
    slant, pos = u(rnd, -20.0, 20.0, mild), u(rnd, 0.2, 0.8, mild)
    skin = [round(u(rnd, 135, 170, mild)), round(u(rnd, 165, 200, mild)), round(u(rnd, 205, 240, mild))]  # BGR
    r, mask, frac = math.sqrt(area / 8.0), np.zeros((h, w), np.uint8), 0.0
    t = math.radians(slant)
    target = min(0.195, max(0.085, area / (h * w)))  # aim inside 8-20% so the result always lands in range
    p0, d = {"left": ((0.0, pos * h), (math.cos(t), math.sin(t))), "right": ((float(w), pos * h), (-math.cos(t), math.sin(t))),
                  "top": ((pos * w, 0.0), (math.sin(t), math.cos(t))), "bottom": ((pos * w, float(h)), (math.sin(t), -math.cos(t)))}[edge]
    def draw(length: float) -> float:  # covered share of the frame for a capsule of this length
        mask[:] = 0
        p1 = (int(p0[0] + d[0] * length), int(p0[1] + d[1] * length))
        cv2.line(mask, (int(p0[0]), int(p0[1])), p1, 255, max(1, int(round(2 * r))), cv2.LINE_AA)
        cv2.circle(mask, p1, int(round(r)), 255, -1, cv2.LINE_AA)
        return float(mask.sum()) / (255.0 * h * w)

    lo, hi = 0.0, 2.0 * math.hypot(h, w)  # coverage only grows with length, so bisect onto the target share
    for _ in range(12):
        mid = (lo + hi) / 2.0
        lo, hi = (mid, hi) if draw(mid) < target else (lo, mid)
    frac = draw((lo + hi) / 2.0)
    body = mask.astype(np.float32) / 255.0
    shadow = np.clip(cv2.GaussianBlur(body, (0, 0), max(3.0, r * 0.35)) * 1.6 - body, 0.0, 1.0)
    depth = cv2.distanceTransform(mask, cv2.DIST_L2, 5)
    round_shade = 0.80 + 0.20 * np.sqrt(np.clip(depth / max(r, 1.0), 0.0, 1.0))
    out = img.astype(np.float32) * (1.0 - 0.55 * shadow[..., None])  # soft contact shadow
    out = out * (1.0 - body[..., None]) + np.array(skin, np.float32) * round_shade[..., None] * body[..., None]
    return np.clip(out, 0, 255).astype(np.uint8), {"type": "finger_occlusion", "edge": edge, "radius_px": round(r, 1), "area_fraction": round(frac, 4), "slant_deg": round(slant, 1), "skin_bgr": skin}

def small_text_downscale(img: Img, rnd: random.Random, npr: np.random.Generator, mild: bool = False) -> tuple[Img, Params]:
    """Far-away shot: shrink hard, then bilinear back up to a 1200 px long side."""
    h, w = img.shape[:2]
    small, up = u(rnd, 360.0, 520.0, mild), 1200.0 / max(h, w)
    s = small / max(h, w)
    tiny = cv2.resize(img, (max(1, round(w * s)), max(1, round(h * s))), interpolation=cv2.INTER_AREA)
    out = cv2.resize(tiny, (max(1, round(w * up)), max(1, round(h * up))), interpolation=cv2.INTER_LINEAR)
    return out, {"type": "small_text_downscale", "downscale_long_side": round(small, 1), "upscale_long_side": round(max(h, w) * up, 1)}

DEGRADATIONS: list[Degrade] = [low_light_noise, glare, perspective_tilt, cylinder_warp, motion_blur, finger_occlusion, small_text_downscale]
GEOMETRIC = {"perspective_tilt", "cylinder_warp"}

# ------------------------------------------------------------------- stamp text
TEMPLATES: list[tuple[str, str, str]] = [  # (script, expiry_source, format)
    ("zh", "explicit", "有效期至：{y:04d}.{m:02d}.{d:02d}"),
    ("zh", "explicit", "有效期至 {y:04d}-{m:02d}-{d:02d}"),
    ("zh", "explicit", "有效期至：{y:04d}年{m:02d}月{d:02d}日"),
    ("zh", "computed", "computed"),
    ("en", "explicit", "EXP {y:04d}/{m:02d}/{d:02d}"),
    ("en", "explicit", "BEST BEFORE {y:04d}-{m:02d}-{d:02d}"),
    ("en", "explicit", "USE BY: {y:04d}.{m:02d}.{d:02d}"),
]
SHELF_MONTHS = (6, 9, 12, 18, 24, 36)
STYLES = ("dot_matrix", "inkjet", "embossed", "laser")
INKS = {"black": (18, 18, 20), "dark_blue": (110, 45, 25), "purple": (95, 35, 75)}  # RGB

def add_months(d: date, months: int) -> date:
    y, m = divmod(d.year * 12 + d.month - 1 + months, 12)
    return date(y, m + 1, min(d.day, calendar.monthrange(y, m + 1)[1]))

def status_of(exp: date) -> str:
    days = (exp - TODAY).days
    return "expired" if days < 0 else ("soon" if days <= 7 else "ok")

def draw_expiry(rnd: random.Random, status: str) -> date:
    lo, hi = {"expired": (-900, -1), "soon": (0, 7), "ok": (30, 1500)}[status]
    return TODAY + timedelta(days=rnd.randint(lo, hi))

def build_stamp_text(rnd: random.Random, bg_category: str) -> tuple[list[str], Params]:
    """Pick a template + dates; returns the exact rendered lines and the label fields."""
    script, source, fmt = rnd.choice(TEMPLATES)
    status = rnd.choice(["expired", "soon", "ok"])
    production, months, expiry = None, None, draw_expiry(rnd, status)
    if source == "computed":
        months = rnd.choice(SHELF_MONTHS)
        for _ in range(200):  # month-end clamping can shift the expiry a few days: redraw until it stays in the bucket
            production = add_months(draw_expiry(rnd, status), -months)
            expiry = add_months(production, months)
            if status_of(expiry) == status:
                break
        else:  # practically unreachable; a date well inside the bucket survives any clamp shift
            production = add_months(TODAY + timedelta(days={"expired": -30, "soon": 3, "ok": 100}[status]), -months)
            expiry = add_months(production, months)
    if source == "explicit":
        lines = [fmt.format(y=expiry.year, m=expiry.month, d=expiry.day)]
    else:
        lines = [f"生产日期：{production.year:04d}.{production.month:02d}.{production.day:02d}", f"保质期：{months}个月"]
    dose = None
    if bg_category == "medicine" and rnd.random() < 0.5:
        n, m = rnd.randint(1, 3), rnd.randint(2, 4)
        dose = f"用法用量：一次{n}片，一日{m}次" if script == "zh" else f"Dose: {n} tablets, {m} times a day"
        lines.append(dose)
    meta = {"expiry": expiry.isoformat(), "expiry_source": source, "production": production.isoformat() if production else None,
            "shelf_months": months, "status": status, "days_from_today": (expiry - TODAY).days,
            "stamp_text": NL.join(lines), "dose": dose, "script": script}
    return lines, meta

# ----------------------------------------------------------------- stamp render
def load_font(size: int) -> ImageFont.FreeTypeFont:
    if size not in _FONTS:
        _FONTS[size] = ImageFont.truetype(FONT_PATH, size, index=FONT_INDEX)
    return _FONTS[size]

def block_size(lines: list[str], size: int) -> tuple[int, int]:
    font = load_font(size)
    asc, desc = font.getmetrics()
    return int(math.ceil(max(font.getlength(t) for t in lines))) + 4, (asc + desc) * len(lines) + 4

def text_mask(lines: list[str], size: int) -> Img:
    """Antialiased text block as float 0..1."""
    font = load_font(size)
    im = Image.new("L", block_size(lines, size), 0)
    draw, (asc, desc) = ImageDraw.Draw(im), font.getmetrics()
    for i, text in enumerate(lines):
        draw.text((2, 2 + i * (asc + desc)), text, fill=255, font=font)
    return np.asarray(im, dtype=np.float32) / 255.0

def fit_font_size(lines: list[str], avail_w: int, avail_h: int, scale: float) -> int:
    lo, hi = 6, 220
    for _ in range(9):
        mid = (lo + hi) // 2
        bw, bh = block_size(lines, mid)
        lo, hi = (mid, hi) if bw <= avail_w and bh <= avail_h else (lo, mid)
    return max(6, int(lo * scale))

def pick_patch(img: Img, rnd: random.Random, min_h: int = 0) -> tuple[int, int, int, int]:
    """Flattest of a few random candidate rectangles (35-60% w, 12-25% h)."""
    h, w = img.shape[:2]
    gray, cands = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32), []
    for _ in range(12):
        pw, ph = max(8, int(u(rnd, 0.35, 0.60) * w)), max(8, int(u(rnd, 0.12, 0.25) * h))
        x, y = rnd.randint(0, w - pw), rnd.randint(0, h - ph)
        patch = gray[y:y + ph, x:x + pw]
        cands.append((float(patch.std()) + 4.0 * float(np.abs(cv2.Laplacian(patch, cv2.CV_32F)).mean()), (x, y, pw, ph)))
    return min([c for c in cands if c[1][3] >= min_h] or cands)[1]  # tall enough for the text if any candidate is

def render_stamp(lines: list[str], style: str, pw: int, ph: int, rnd: random.Random, npr: np.random.Generator) -> tuple[Img, Params]:
    """Stamp mask (float 0..1, fits inside pw x ph) plus the recorded style params."""
    size = fit_font_size(lines, pw - 12, ph - 12, 0.85 if style == "laser" else 1.0)
    mask, params = text_mask(lines, size), {"style": style, "font_px": size}
    if style in ("dot_matrix", "inkjet"):
        cell = int(round(min(u(rnd, 5.0, 8.0), max(5.0, size / 8.0))))  # keep >= 8 dots per em when the patch allows
        mh, mw = mask.shape
        gw, gh = max(1, round(mw / cell)), max(1, round(mh / cell))
        big = text_mask(lines, size * 3)  # render at large size, then average down onto the coarse dot grid
        on = np.argwhere(cv2.resize(big, (gw, gh), interpolation=cv2.INTER_AREA) > 0.38)
        if style == "inkjet":
            on = on[npr.random(len(on)) >= 0.10]  # 10% of the dots never fire
        dots, jitter, radius = np.zeros((gh * cell, gw * cell), np.uint8), npr.uniform(-0.12, 0.12, size=(len(on), 2)) * cell, u(rnd, 0.35, 0.45) * cell
        for (gy, gx), (jx, jy) in zip(on, jitter):
            centre = (int(round(((gx + 0.5) * cell + jx) * 8)), int(round(((gy + 0.5) * cell + jy) * 8)))
            cv2.circle(dots, centre, int(round(radius * 8)), 255, -1, cv2.LINE_AA, shift=3)
        params.update(cell_px=cell, dot_radius_ratio=round(radius / cell, 3), dot_jitter_px=round(0.12 * cell, 2))
        if style == "inkjet":
            sigma = u(rnd, 0.8, 1.5)
            dots, params["blur_sigma"], params["missing_dot_ratio"] = cv2.GaussianBlur(dots, (0, 0), sigma), round(sigma, 3), 0.10
        mask = dots.astype(np.float32) / 255.0
    if style == "embossed":
        params.update(highlight_shift_px=rnd.randint(1, 2), shadow_shift_px=rnd.randint(1, 2), delta=round(u(rnd, 18.0, 40.0), 1))
    else:
        ink = rnd.choice(list(INKS))
        params.update(ink=ink, ink_rgb=list(INKS[ink]), alpha=round(u(rnd, 0.85, 1.0), 3))
    return mask, params

def emboss_region(region: Img, mask: Img, hl: int, sh: int, delta: float) -> Img:
    """Inkless relief: shifted highlight (+hl px, lighter) and shadow (-sh px, darker)."""
    pad = 4
    base = cv2.copyMakeBorder(region, pad, pad, pad, pad, cv2.BORDER_REPLICATE)
    m = cv2.copyMakeBorder(mask, pad, pad, pad, pad, cv2.BORDER_CONSTANT, value=0)
    hi, lo = np.roll(np.roll(m, hl, axis=0), hl, axis=1), np.roll(np.roll(m, -sh, axis=0), -sh, axis=1)
    return (base + delta * (hi - lo)[..., None])[pad:-pad, pad:-pad]

def stamp_canvas(img: Img) -> Img:
    """Scale small photos up (short side >= 1000 px, long side <= 1600) so the rendered stamp stays legible."""
    h, w = img.shape[:2]
    s = min(MAX_LONG / max(h, w), max(1.0, 1000.0 / min(h, w)))
    return cv2.resize(img, (round(w * s), round(h * s)), interpolation=cv2.INTER_CUBIC) if s > 1.0 else img

def make_stamp(idx: int, bg: dict[str, Any], img: Img, rnd: random.Random, npr: np.random.Generator) -> tuple[Img, Params, list[Params]]:
    """Composite one stamp onto a real photo; returns the image, its truth and degradations."""
    lines, meta = build_stamp_text(rnd, bg["category"])
    style = rnd.choice(STYLES)
    x, y, pw, ph = pick_patch(img, rnd, 12 + 74 * len(lines))  # ~48 px glyphs => >= 8 dots per em at 5-8 px cells
    mask, params = render_stamp(lines, style, pw, ph, rnd, npr)
    canvas = np.zeros((ph, pw), np.float32)
    mh, mw = min(mask.shape[0], ph), min(mask.shape[1], pw)
    oy, ox = (ph - mh) // 2, (pw - mw) // 2
    canvas[oy:oy + mh, ox:ox + mw] = mask[:mh, :mw]
    bx, by, bw, bh = cv2.boundingRect((canvas > 0.05).astype(np.uint8))
    region = img[y:y + ph, x:x + pw].astype(np.float32)
    if style == "embossed":
        region = emboss_region(region, canvas, params["highlight_shift_px"], params["shadow_shift_px"], params["delta"])
    else:
        a = (canvas * params["alpha"])[..., None]
        region = region * (1.0 - a) + np.array(params["ink_rgb"][::-1], np.float32) * a
    img[y:y + ph, x:x + pw] = np.clip(region, 0, 255).astype(np.uint8)
    bbox, degradations = [x + bx, y + by, bw, bh], []
    if rnd.random() < 0.60:  # one mild-to-moderate degradation on top
        before_w = img.shape[1]
        img, deg = DEGRADATIONS[idx % len(DEGRADATIONS)](img, rnd, npr, True)
        degradations.append(deg)
        if deg["type"] in GEOMETRIC:
            bbox = None
        elif deg["type"] == "small_text_downscale" and bbox:
            bbox = [int(round(v * img.shape[1] / before_w)) for v in bbox]
    truth = {k: meta[k] for k in ("expiry", "expiry_source", "production", "shelf_months", "status", "days_from_today", "stamp_text", "dose", "script")}
    truth.update(style=style, background_id=bg["id"], stamp_bbox=bbox, render=params)
    return img, truth, degradations

# ------------------------------------------------------------------------- main
def take(pool: list[dict[str, Any]], k: int, rnd: random.Random) -> list[dict[str, Any]]:
    """k records from pool, cycling (with replacement) when the pool is too small."""
    out: list[dict[str, Any]] = []
    while len(out) < k:
        out.extend(rnd.sample(pool, len(pool)))
    return out[:k]

def pick_background(records: list[dict[str, Any]], rnd: random.Random) -> dict[str, Any]:
    """Prefer food_front and medicine photos; reuse with replacement."""
    front = [r for r in records if r["category"] == "food_front"]
    med = [r for r in records if r["category"] == "medicine"]
    if front and med:
        return rnd.choice(front if rnd.random() < 0.6 else med)
    return rnd.choice(front or med or records)

def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--seed", type=int, default=20261208)
    ap.add_argument("--n-degraded", type=int, default=240)
    ap.add_argument("--n-stamp", type=int, default=260)
    args = ap.parse_args()
    rnd, npr, records = random.Random(args.seed), np.random.default_rng(args.seed), load_records()
    if not records:
        raise SystemExit("no readable images found in eval/images")
    OUT_IMAGES.mkdir(parents=True, exist_ok=True)
    labels: list[dict[str, Any]] = []

    n, ing = args.n_degraded, round(0.45 * args.n_degraded)
    strata = [(("medicine", None), round(0.40 * n)), (("food_ingredients", "zh"), ing // 2),
              (("food_ingredients", "en"), ing - ing // 2), (("food_front", None), n - round(0.40 * n) - ing)]
    chosen, carry = [], 0
    for (cat, script), quota in strata:  # an empty stratum hands its quota to the next one
        pool = [r for r in records if r["category"] == cat and (script is None or r["script"] == script)]
        if not pool:
            carry += quota
            continue
        chosen.extend(take(pool, quota + carry, rnd))
        carry = 0
    if len(chosen) < n:
        chosen.extend(take(records, n - len(chosen), rnd))
    rnd.shuffle(chosen)  # decorrelate strata from the round-robin degradation order

    for i, src in enumerate(chosen[:n]):
        img = load_image(src["id"])
        if img is None:
            continue
        img, deg = DEGRADATIONS[i % len(DEGRADATIONS)](img, rnd, npr)
        hard_id = f"hard-deg-{i:04d}"
        cv2.imwrite(str(OUT_IMAGES / f"{hard_id}.jpg"), fit_long_side(img, MAX_LONG), [cv2.IMWRITE_JPEG_QUALITY, JPEG_QUALITY])
        labels.append({"id": hard_id, "source_id": src["id"], "synthetic": True, "kind": "degraded",
                       "script": src["script"], "category": src["category"], "degradations": [deg], "truth": dict(src["truth"])})

    for j in range(args.n_stamp):
        bg, img = pick_background(records, rnd), None
        while img is None:  # a background that vanished mid-run is simply re-picked
            img = load_image(bg["id"])
            bg = bg if img is not None else pick_background(records, rnd)
        img, truth, degs = make_stamp(j, bg, stamp_canvas(img), rnd, npr)
        hard_id = f"hard-stamp-{j:04d}"
        cv2.imwrite(str(OUT_IMAGES / f"{hard_id}.jpg"), fit_long_side(img, MAX_LONG), [cv2.IMWRITE_JPEG_QUALITY, JPEG_QUALITY])
        labels.append({"id": hard_id, "source_id": bg["id"], "synthetic": True, "kind": "stamp",
                       "script": truth.pop("script"), "category": bg["category"], "degradations": degs, "truth": truth})

    with OUT_LABELS.open("w", encoding="utf-8") as fh:
        for rec in labels:
            fh.write(json.dumps(rec, ensure_ascii=False) + NL)
    counts: dict[str, dict[str, int]] = {"kind": {}, "style": {}, "degradation": {}}
    for key, values in (("kind", [r["kind"] for r in labels]), ("style", [r["truth"]["style"] for r in labels if "style" in r["truth"]]),
                        ("degradation", [d["type"] for r in labels for d in r["degradations"]])):
        for v in values:
            counts[key][v] = counts[key].get(v, 0) + 1
    print(json.dumps({"written": len(labels), **counts}, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    main()
