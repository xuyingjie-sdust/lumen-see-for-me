# Devpost draft — 流明 Lumen

Hackathon: AI OpenBuild (https://ai-openbuild.devpost.com/)
Deadline: 10 December 2026, 11:45pm EST
Team: one student

Repo: https://github.com/xuyingjie-sdust/lumen-see-for-me
Live demo: https://xuyingjie-sdust.github.io/lumen-see-for-me/
Demo video (YouTube): https://youtu.be/jGqisq9jX-A?is=t8H8Iy68Zn2aUT-g

## Inspiration

Chinese medicine boxes and food packs often do not print a single expiry date. They print 生产日期 and 保质期：12个月, and they expect you to add. Ingredient lists use 花生, 牛奶, 鸡蛋, 麸质, sometimes without an English “contains” line.

The tools people already know — Be My Eyes, Seeing AI, Envision — are installed apps. The photo or the video leaves the phone. They are built around English. A volunteer or a cloud model might read the date aloud and still not tell you that the box expired last January, or that the biscuit contains something on your list.

I wanted a link, not an install. The picture should stay on the phone. The first sentence should be the dangerous one.

## What it does

流明 (Lumen) reads a label with the camera, an upload, or a built-in demo, then speaks.

- On a medicine box it says the name, the strength, and the printed dose, and it always adds: this is not medical advice, check with a pharmacist or doctor.
- If the pack is expired, or expires within 7 days, that is sentence one. “Within 7 days” includes a pack that expires today.
- If you listed 花生, 牛奶, 鸡蛋, or 麸质 (you can change the list), a match is also sentence one, right after the expiry alert.
- 生产日期 plus 保质期 N 个月 is added in code. The model is not asked for the date.
- A menu comes back as items and prices. A letter can be asked for “the second paragraph”. A bus-stop sign is text only. There is no map. “台阶” is announced before the timetable.
- Follow-up questions work by voice or by typing. If the rules can answer, they answer. A browser built-in model or your own endpoint is used only for a question the rules cannot answer, and only the recognized text is sent — and only if you turn that on.
- Eight synthetic demos let a judge try it without a camera, including one label that is deliberately blurred. On that one, Lumen says it cannot read the text and will not guess a date.

The default path never uploads the photo. After the first load, a service worker keeps the page and the OCR models on the device.

## Sample input and output

Input: the synthetic medicine label (`medicine-soon.png`), device date 7 December 2026. Printed line `有效期至：2026年12月10日`. Dose `一次2片，一日3次`.

Spoken order: safety alert, then the name 安稳片 and the dose, then “请遵医嘱”. The long disclaimer is spoken on first launch and when a danger alert fired.

Input: `snack-expired.png`. `生产日期：2024年01月15日` plus `保质期：12个月` is 15 January 2025. Spoken order: already expired, then peanut and milk, then the name.

Follow-ups on that same photo, no new picture: 多少钱, 什么时候过期, 怎么吃.

## Stack

Vite, React, TypeScript, Tailwind, Tesseract.js (chi_sim+eng), onnxruntime-web + YOLOv8n ONNX, Transformers.js (Florence-2, SmolVLM, vit-gpt2 fallback, skipped on low-memory devices), an on-device OTC ingredient list, Web Speech API or an assertive live region, IndexedDB profile, service worker. No paid API. Team: one student.

## How we built it

The page is a static Vite + React + TypeScript app. Tailwind handles layout. The type is Atkinson Hyperlegible, with a system Chinese font behind it.

OCR is Tesseract.js with Chinese simplified and English, running in a Web Worker. The traineddata and the WASM core are copied out of the npm packages at build time and served same-origin so the app does not depend on a CDN once it is cached.

Everything that can hurt someone — expiry, the 7-day window, allergen matches — is a plain function with unit tests. The speech string is built so the alert is a prefix. A vision-language model is optional and cannot overwrite those fields. Chrome’s on-device Prompt API is used the same way, when the browser actually has it. An OpenAI-compatible box is opt-in, key kept in localStorage, images never attached.

The demo pictures are drawn with Pillow and a CJK font, then one of them is blurred on purpose. An integration test OCRs those files and checks the alerts.

The framing module was drafted with MiniMax Code (MiniMax-M4) and reviewed by us. Stage 1 is YOLOv8n ONNX (Ultralytics COCO weights, AGPL-3.0, not trained here) via onnxruntime-web. Once the object fills the frame, stage 2 text boxes call `computeGuidance`. Stage 3 is Tesseract plus rules, then Florence-2 or SmolVLM for a caption. If YOLO fails to load, the camera stays on text guidance.

## Evaluation (measured, with the limits)

We ran the real OCR + rules pipeline headless on 2,221 real photos from Open Food Facts and Wikimedia Commons, 500 synthetic degradations (low light, glare, tilt, cylinder warp, blur, finger occlusion, rendered stamps) and 324 AI-generated scenes with drawn labels. The first run found defects, we fixed them, and we re-ran on the same OCR text. Report: `eval/RESULTS.md` in the repo; chart: `eval/results.png`.

- Allergen recall on real photos is 58.4% after the fixes (Wilson 95% CI 55.4–61.4, n=1,041; 58.1% before). It is OCR-limited: Chinese 43%, English 61%. A keyword matcher on the same OCR text scores the same, so we do not claim better allergen detection than keywords.
- Safety bug found and fixed: a cut-off date such as `2026.12.1` used to be read as a different date and, in 7 of 324 synthetic scenes, announced as "expired". Now the app says the date may be cut off and asks the user to check. Wrong expiry spoken fell from 3.7% [2.1–6.4] to 1.8% [0.9–4.0] (n=324, synthetic); false "expired" from 7 to 2.
- English medicine strengths: real boxes 0/47 → 12/47 exact (25.5% [15.2–39.5]); synthetic scenes 45.1% → 81.2% (n=144). The price: 1.4% of food photos are now called medicine. Real menus with a price found: 1/59 → 27/59.
- Dot-matrix, embossed and inkjet expiry stamps are still not read (0 of 198, synthetic). A PP-OCR prototype reads about 28% of rendered stamps in a partial run, but it is not in the app. We do not claim stamp reading.
- Danger output is the same in low-memory and full mode by construction. We timed the low-memory path: median 1.72 s from shutter to first alert on a server CPU.
- Honest limits: no photos from blind users, no real expiry-stamp photos, Open Food Facts labels have measured noise (74% agreement with our hand check), and the degradation and generated-scene sets are synthetic. A MiniMax vision model served as an independent second annotator.

## Failure case

A blurred label returns almost no text. The app says it will not guess a date (`src/lib/failures.test.ts`, demo `blurry-label.png`). Glossy bottle labels that split into scattered boxes plus a stray edge box make framing point the wrong way. That result is pinned in `tests/fragmented-label.test.ts`, not special-cased.

## Challenges

Chinese shelf life is a calculation, not a string to read. Getting 保质期：12个月 onto a civil date, including month-end clamping, had to be boring and testable.

Tesseract inserts spaces between characters and confuses 花 with similar shapes. The normalizer rejoins Chinese without deleting line breaks (the first version ate newlines and then the price parser saw one giant line). Allergen patterns are deliberately narrow: 乳 alone would flag 乳酸菌, so it does not. The cost is false negatives. 拿铁 is not called milk.

A big multimodal model would look more like “AI” in a demo and would be worse at the one fact that matters. Shipping the OCR runtime fully offline, without a CDN, took more care than calling an API. The optional caption model is still a large download, so it stays off the critical path.

Speech and a screen reader will both talk if both are on. Esc stops the spoken voice. The alert is also text.

## Accomplishments that we're proud of

- A judge can tap a demo and hear “已经过期” before the product name, with the date computed from 生产日期 and 保质期.
- The same tap on the medicine demo hears the 7-day warning before the disclaimer, and the disclaimer before the dose.
- The blurry demo does not invent a date. The tests lock that in.
- The photo path for the default mode is the browser. No key in the repo. `npm run build` emits a static `dist/` that can go on Surge or GitHub Pages, and the service worker caches the OCR models.

## What we learned

“Read the label” is not the same as “tell me if I should worry”. The worrying part is a small amount of arithmetic and a list of words, and it should run even when the fancy model is unavailable.

Failing closed is a feature. An accessibility tool that guesses an expiry is worse than one that says it could not read the line.

On-device Chinese OCR is good enough for a clean, flat, printed label and not good enough for a curved bottle. The product has to say that in the interface, not only in a README.

## What's next

- A perspective crop so a phone photo of a box is as clean as the demos.
- 开封后 N 天 as its own clock, separate from the printed shelf life.
- More allergen synonyms checked by a person, not guessed by a model.
- A caption model that actually reads Chinese scenes, once a small enough one exists to cache on a phone.
- A user correction: if OCR misreads 花生, the person can fix the text and the alerts recompute without a new photo.
