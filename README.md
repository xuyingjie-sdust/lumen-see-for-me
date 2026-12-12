# 流明 Lumen

流明 is an on-device “see for me” page for people who are blind or have low vision. Point a phone at a medicine box, ingredient list, menu, sign, or letter. Tap once. It reads the text aloud, and it speaks safety first: expired, expiring within 7 days, and allergens on your list.

The photo never leaves the device in the default mode. There is no Lumen server. After the first load, the page works offline.

Live demo: https://xuyingjie-sdust.github.io/lumen-see-for-me/

Showcase: [docs/showcase.md](docs/showcase.md)

Source: https://github.com/xuyingjie-sdust/lumen-see-for-me

Chinese labels come first. A box that prints 生产日期 and 保质期：12个月 does not need a separate expiry line. Lumen adds the months itself. English labels work too.

## How this differs from Be My Eyes, Seeing AI, and Envision

| | Lumen | Be My Eyes | Seeing AI | Envision |
| --- | --- | --- | --- | --- |
| Where recognition runs | On this device | A volunteer or a cloud model | Microsoft’s cloud | Envision’s cloud |
| Install | No. A link, and an optional home-screen install | App | App, often with glasses |
| Photo leaves the phone | No, in the default mode | Yes | Yes | Yes |
| Language | Chinese first, English as well | English first | English first | English first |
| 生产日期 + 保质期 N 个月 | Computed, then checked against today | Read out only if a person or model notices | Not the product’s job | Not the product’s job |
| Allergy list | Yours, stored on the device, spoken first | You can ask a person | Not the core feature | Not the core feature |

Those three are useful products. They need an account or an install, and the picture goes somewhere else. Lumen is the page you can open on a borrowed phone, on a train with no signal, without creating an account.

## What you can do

1. Tap **读取并朗读**, or press Space, or say “读取”.
2. Use the camera, upload a photo, or tap one of the eight synthetic demos.
3. Listen. If there is a safety alert, it is the first thing spoken and the first thing on the page.
4. Ask a follow-up by voice or by typing: “什么时候过期？”, “有花生吗？”, “怎么吃？”, “读第二段”, “多少钱？”.

Spoken order: safety alert, then the name and dose, then “请遵医嘱”. The long line “这不是用药建议……” is spoken on the first launch and again whenever a danger alert fired (expired, within 7 days, allergen, a saved medicine, or the same active ingredient). A later read with no danger alert keeps the short line.

On a result, tap anywhere to stop speech and start a follow-up. Hold longer than 600ms to take another photo. Space does the tap. Escape stops speech.

Turn on **我在用读屏** if a screen reader is already talking. Lumen then writes into an assertive live region and does not use Web Speech. Haptics stay off when the system asks for reduced motion.

A phone with 4GB of memory or less, no WebGPU, or iOS skips Florence-2 and SmolVLM. It says “已切换到省内存模式” once and keeps YOLO, OCR, the rules, and the ingredient list. Settings can force 省内存 or 完整. Model files load one at a time. A first download is spoken at 25, 50, 75, and 100 percent.

Two packs that share an active ingredient are announced, including different brand names. The list is `src/data/otc-ingredients.json`. It records names only. It has no doses.

## How the reading works

Three stages. The first two run while the camera is open. The third runs after the shutter.

1. **CNN, real time.** YOLOv8n (COCO weights, ONNX, not trained here) runs in the browser with onnxruntime-web. WebGPU if the device has it, otherwise WASM, about 12 frames per second on a small frame. It looks for a held object (bottle, cup, book, phone, and similar COCO classes) and calls `computeGuidance` for coarse direction: center it, move closer, or move back. The weights are `public/models/yolov8n.onnx`. If the file or the runtime fails to load, the camera skips this stage and uses text boxes only.
2. **Text region.** Once that object fills enough of the frame (`distance === 'ok'`), edge boxes from the same frame go to the same `computeGuidance`. Hints (往左一点, 拿近一点, 拿远一点, 对准了) are spoken at most every 1.5s. Beeps get faster as the score rises. A score above 0.75 held for 600ms takes the photo.
3. **Understanding, after capture.** Tesseract.js (`chi_sim` + `eng`) reads the words. Dates, doses, prices, allergens, and expiry are computed in code, not by a model. A vision-language model can add a caption: Florence-2, then SmolVLM, then a small vit-gpt2 captioner if those two fail. WebGPU first, WASM otherwise. Weights download once and stay in the browser cache. Chrome’s built-in Prompt API (Gemini Nano) can answer a follow-up the rules do not cover. None of these models can overwrite an expiry or an allergen alert. An optional OpenAI-compatible endpoint accepts a key only at runtime (`localStorage`). The photo is not sent. Only recognized text is sent, and only if that box is checked.

The framing module was drafted with MiniMax Code (MiniMax-M4) and reviewed by us.

### Ultralytics license

YOLOv8n weights are from Ultralytics, pretrained on COCO, exported to ONNX. Ultralytics publishes those weights under **AGPL-3.0**. This repository bundles that file, so the project is AGPL-3.0. See `LICENSE`. We did not train a model. Source: [Ultralytics YOLOv8](https://github.com/ultralytics/ultralytics). onnxruntime-web itself is MIT.

### Why the split

A transformer that understands a Chinese label is too slow and too willing to invent a date to run on every camera frame. A small CNN is fast enough to say “move left” while the phone is still moving. After the shutter, OCR plus rules decide expiry and allergens. The transformer, when it runs, only captions.

The tradeoff is OCR quality. Printed labels with a clean photo work. Curved bottles, glare, blur, and handwriting often do not. That is a documented failure, not a hidden one.

## Sample inputs and outputs

The pictures in `public/samples/` are drawn by `scripts/make_samples.py`. They are not photographs of real products. Dates below assume the device date is **7 December 2026** (the week of the AI OpenBuild deadline). The page uses the real device clock, so after 10 December 2026 the medicine demo correctly becomes “expired”.

**药盒，3天后到期** (drawn in the browser, `src/lib/sampleRender.ts`)

The expiry line is the device date plus 3 days, so the demo never goes stale. The static `public/samples/medicine-soon.png` (expiry 10 December 2026) is kept for the OCR integration test. Strength line: `规格：0.25克 x 24片`. Dose: `一次2片，一日3次`.

Spoken order:

1. Safety alert: within 7 days, 3 days left, expiry taken from the printed date.
2. Name 安稳片, then the printed dose, then the expiry.
3. “请遵医嘱”. The long line “这不是用药建议……” is the first-launch and danger-alert version of that sentence.

**食品，已过期，含花生和牛奶** (`snack-expired.png`)

`生产日期：2024年01月15日` and `保质期：12个月` become **15 January 2025**. On 7 December 2026 that is expired. Peanut and milk are on the default list.

Spoken order: expired, then the allergen alert, then the name. There is no dosing advice, because it is a food label.

**咖啡菜单** (`cafe-menu.png`)

Prices 18, 22, 26, 28, and 16 yuan. Peanut, milk, and egg are spoken before the prices. A latte line is not called milk unless the characters 牛奶 or the word milk are on it. The demo writes 热牛奶 separately, and the peanut drink is also labeled `peanut` so a misread 花 character still matches.

**饼干配料表** (`biscuit-label.png`)

Production 1 November 2026 plus 12 months is 1 November 2027, so it is not expired. Gluten (小麦粉), peanut, milk, and egg are still announced first.

**公交站牌** (`bus-sign.png`)

Text only. No map. “请留意脚下台阶” is a safety alert and is spoken first. The times are not an expiry.

**通知** (`letter.png`)

Two paragraphs. The date 20 December 2026 is a homework deadline. Lumen says it is not a shelf life and does not call the letter expired. “读第二段” returns the second paragraph.

**洗发水** (`shampoo.png`)

Production 1 December 2026 plus 36 months. No safety alert.

**故意模糊的标签** (`blurry-label.png`)

The pixels are a real label that was rotated, blurred, and downsampled. OCR returns almost nothing. Lumen says it cannot read the text and will not guess a date.

## Stack and credits

- [Vite](https://vite.dev/), React, TypeScript, Tailwind CSS
- [Tesseract.js](https://github.com/naptha/tesseract.js) and [tesseract.js-core](https://github.com/naptha/tesseract.js-core), Apache-2.0, with `@tesseract.js-data/chi_sim` and `@tesseract.js-data/eng`
- [Transformers.js](https://huggingface.co/docs/transformers.js) for the optional caption model
- [Atkinson Hyperlegible](https://www.brailleinstitute.org/freefont/) by the Braille Institute, SIL Open Font License
- Web Speech API for speaking and for speech recognition where the browser has it
- A small service worker generated at build time. Demo images are drawn with WenQuanYi Micro Hei

No API key is in the repository or in the built page.

## Run it

```bash
npm install
npm run dev
```

Open http://127.0.0.1:47291 . `npm install` copies the OCR models into `public/` from the Tesseract data packages. The dev server does not register the service worker.

## Production build

```bash
npm run build
npm run preview
```

`dist/` is a static site. The service worker precaches the app, the demo images, the Chinese and English OCR models, and the Tesseract core. The optional caption runtime is not precached; it is cached the first time you use “描述场景”.

Surge, from the repo root:

```bash
npx surge dist
```

GitHub Pages: the live site is https://xuyingjie-sdust.github.io/lumen-see-for-me/ . `dist/` is published from the `gh-pages` branch. Asset paths are relative (`base: './'` in `vite.config.ts`).

To try offline: open the preview once while online, then switch the browser to offline and reload. Reading a demo still works.

Install: in Chromium, use “安装到主屏幕” when the browser offers it, or the browser’s own install menu.

## What was built for AI OpenBuild

This repository is the hackathon entry. It was built in December 2026 by one student for the Devpost AI OpenBuild deadline (10 December 2026, 11:45pm EST). The page, the Chinese expiry and allergen rules, the eight synthetic labels, the tests, the service worker, and these notes were all made for that entry.

The camera framing module (`src/framing`) was drafted with MiniMax Code (MiniMax-M4) and reviewed by us. It turns detection boxes into a direction, a closer/farther cue, a 0–1 score, spoken hints, a beep that speeds up as the score rises, and an auto-capture after the score stays above 0.75 for 600ms. The live camera loop feeds it text-region boxes from the preview.

## Framing

While the camera is open, a downscaled frame is scanned for text-like edges. Those boxes go to `computeGuidance`. The phone is told 往左一点 / 拿近一点 / 拿远一点 / 对准了. The same hint is not repeated within 1.5s. A steady high score takes the photo.

Known limit, pinned in `tests/fragmented-label.test.ts`: a glossy curved label that breaks into scattered boxes, plus a stray box near the edge, makes the union look wide and clipped. Guidance can say “拿远一点” or point the wrong way even when the bottle is roughly centered. That case is not special-cased.

## Tests

```bash
npm test
```

Vitest covers:

- month arithmetic, including 31 January plus one month
- 保质期 in months, days, years, and 二十四
- the 7-day window, including today and day 7
- yuan and `¥` prices, and doses
- speech order: danger alert, then name, dose, and expiry, then “请遵医嘱”; the long disclaimer is the full-speech variant
- a letter deadline that must not become an expiry
- turning an allergen off and watching the alert disappear

`src/lib/ocr.integration.test.ts` runs Tesseract on the real demo images and checks the medicine box, the expired snack, the menu, the bus sign, and the blurry failure.

### Failure cases

Documented in `src/lib/failures.test.ts` and in the blurry demo:

- Almost no OCR text does not become an expiry. The app says it will not guess.
- `生产日期：2024年` with no month and day is not expired.
- Two dates with no 生产日期 or 有效期至 label are not assigned a role.
- `EXP 10/12/2026` is ambiguous (10 December or 12 October) and is ignored.
- Two printed expiry dates that disagree stop the judgment.
- 乳酸菌 is not milk. 拿铁 is not inferred to contain milk.
- A curved, glossy, or handwritten label often fails the same way as the blurry demo. Lumen would rather say “读不到” than announce a date that is not there.
- Scattered boxes from a glossy bottle, plus a stray box at the edge, make framing point the wrong way. `tests/fragmented-label.test.ts` pins that result.

Other limits: 开封后 N 天 is not a printed expiry. OCR mixes up similar characters (花 and 伦, 麸 and 款, 末 and 未). Wheat flour still counts as gluten when 麸质 is misread, and the menu demo repeats `peanut` in English for the same reason. iOS speech recognition is limited. The Chrome built-in model only exists on browsers that ship it, and it was not available in the browser used to test this entry. The caption model was not downloaded during testing; the button is there, and a failure stays on that button instead of replacing the OCR result.

## Evaluation

We measured the OCR + rules pipeline on **2,221 real photos** (Open Food Facts and Wikimedia Commons, licences per image in `eval/manifest.jsonl`), plus **500 synthetic degradations** and **324 AI-generated scenes with drawn labels**. The first run found defects; we fixed them and re-ran on the same cached OCR text, so the table compares the app before (`48b8095`) and after (current `main`). Full tables, definitions, failure cases and label-noise numbers: [`eval/RESULTS.md`](eval/RESULTS.md). Wilson 95% intervals; per-cell n in the report.

![Evaluation results](eval/results.png)

| | before `48b8095` | after |
|---|---|---|
| Allergen recall, real photos (n=1,041 flags) | 58.1% [55.1–61.1] | **58.4%** [55.4–61.4]; a keyword matcher on the same OCR text gets 59.1% |
| Chinese / English ingredient panels | 42.1% / 61.1% | 42.7% [35.4–50.3] (n=164) / 61.4% [58.1–64.5] (n=877) |
| False allergen alerts (text-cleaned) | 1.5% [1.2–1.9] | 1.5% [1.2–1.9] |
| Medicine strength exact, real boxes (n=47) | 0.0% [0.0–7.6] | 25.5% [15.2–39.5] |
| Medicine strength exact, synthetic scenes (n=144) | 45.1% [37.2–53.3] | 81.2% [74.1–86.8] |
| Menu prices found, real menus (n=59) | 1.7% [0.3–9.0] | 45.8% [33.7–58.3] |
| Food photos wrongly called medicine (n=2,042) | 0.0% [0.0–0.2] | 1.4% [1.0–2.0] (cost of the English medicine cues) |
| Expiry date exact, scenes (synthetic, n=324) | 77.5% [72.6–81.7] | 81.8% [77.2–85.6] |
| Wrong expiry spoken, same scenes | 3.7% [2.1–6.4] | 1.8% [0.9–4.0]; false "expired" 7 → 2 of 324 |
| Dot-matrix / embossed / inkjet stamps read (synthetic, n=198) | 0 | **0**; not shipped, a prototype is on branch `ppocr-wip` |
| Time to first alert (OCR + rules), low-memory path | median 1.76 s [1.65–1.82] | median 1.72 s [1.63–1.78], p90 4.3 s, headless on a server CPU |
| `analyzeLabel` rules stage, median | 58 ms | 2.5 ms |

What changed: a cut-off date (`2026.12.1` for `2026.12.14`) is now spoken as "日期可能读不全，请确认" and never as "expired"; one full date after a garbled label word is spoken as "日期不确定"; English and European medicine boxes, `mg/mcg/µg/g/ml/IU` strengths, month-only and `dd.mm.yyyy` expiries, `$ € £` prices and traditional Chinese allergen words are read; a second OCR pass runs only when the first read little ingredient text. What did not change: on real photos the limit is OCR quality (median ingredient character error 0.48; Chinese 0.71), so allergen recall stays near 58% and the app is not better than keywords at allergens. Its value over keywords is the date and unit logic and refusing to guess. The synthetic sets are **synthetic degradations**, not real photos, and Open Food Facts has no expiry-stamp ground truth, so expiry numbers come only from synthetic images. Danger output is identical in low-memory and full mode, because the caption model cannot change alerts; only the low-memory path was timed. OFF allergen tags are noisy (74% image-level agreement with our hand check of 35 packs), so we report recall against the tags and false alerts against text-cleaned truth. A MiniMax vision model was used as a second annotator and as an image generator (`eval/minimax/`).

## Simple mode and reading pace

Added for Hack4Service: AcessHack (see the next section). Aimed at ADHD, dyslexia, autism, auditory processing differences, and anyone who is overloaded by a full result page.

- **简明模式 / Simple mode** (toolbar button, saved on the device). One word and one icon first: 别吃, 先别用, 留意, 没发现问题, 已读, or 没读清. The reasons follow in one short line ("已过期，含花生、牛奶"). The icon shape, the word and the border style differ per level, so colour is never the only cue. Everything else is behind one **更多** button. The layout is one fixed column: read button, result, demos. Speech is the verdict only. The verdict reports what the label shows. It never says something is safe, and a medicine verdict ends with "这不是用药建议". Logic and tests: `src/lib/verdict.ts`, `src/lib/verdict.test.ts`.
- **Reading pace.** Speech speed: very slow (0.5), slow (0.7), normal (0.96), with a pause between sentences at the slow speeds. **R** or the 上一句 button repeats the current sentence and carries on, or the last sentence once speech has ended. With a screen reader on, R re-announces the last sentence in the live region.
- **Reduce motion.** Follows `prefers-reduced-motion`, and has its own switch in Settings. The indeterminate progress bar becomes a static bar.
- **Wide spacing.** Letter spacing 0.07em, word spacing 0.2em, line height 1.9, larger paragraph gaps, for dyslexia (WCAG 1.4.12 values or above).

## Added for Hack4Service: AcessHack

The project was built on 7–9 December 2026 for another hackathon (AI OpenBuild). These changes were made on 12 December 2026 for AcessHack:

- Simple mode, reading pace, reduce motion and wide spacing (above).
- The medicine strength misread on the live demo (`0.25克 x 24片` read as `0.25% x 2454`) is fixed in two layers: a second read at a smaller size when the first read has a percent-times-count strength, and a rule that never speaks such a strength (the field says it is unclear).
- The demo medicine box is drawn in the browser with an expiry of today + 3 days, so its label and result never go stale.
- The selected demo button was unreadable (dark text on a dark background); fixed.
- An OCR input-size experiment on all 3,045 eval images, and why it is not shipped: [`eval/CAP_NOTES.md`](eval/CAP_NOTES.md).

## Accessibility

- Atkinson Hyperlegible, 18px base, two larger steps
- Black on warm white, and a yellow-on-black higher-contrast theme. Alerts are yellow with the words 安全提醒, not color alone
- Targets are at least 48px. The main control is taller
- Native buttons, a native dialog, labels on fields, a skip link, and focus moved to the result
- A polite live region for progress. The alert is an `role="alert"` region
- Space reads. Esc stops speech. Vibration for alerts can be turned off
- `prefers-reduced-motion` removes animation
- If the browser cannot speak, the same text is on the page for a screen reader

## Privacy

Default mode: the image, the OCR, and the allergy list stay in the browser. The allergy list and an optional endpoint key are in `localStorage` on this device. Clearing the endpoint in Settings removes the key. Do not commit a key. There is nowhere in the source to put one.
