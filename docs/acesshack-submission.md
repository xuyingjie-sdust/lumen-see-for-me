# 流明 Lumen: Devpost submission draft for Hack4Service: AcessHack

Status: draft, not submitted. Updated 12 December 2026 (Beijing time). Submission deadline: 18 December 2026, 5:00pm EST = 19 December 2026, 06:00 Beijing time.

Everything above the line "INTERNAL NOTES" is paste-ready. Everything below it is not.

---

## Project name

流明 Lumen

## Tagline (under 200 characters)

A web page that reads medicine boxes, food labels and menus aloud, with a Simple mode for ADHD, dyslexia, autism and older users. It says "expired" or the allergen first. The photo stays on the device.

## Description

### Inspiration

Reading a label is one problem. Knowing whether to worry about it is another. A blind or low-vision person can point a phone at a medicine box and have an app read the text back, but the text alone does not say that the box expired last month, or that the snack contains peanuts.

Chinese packs add a step. Many print 生产日期 (production date) and 保质期：12个月 (shelf life: 12 months) and leave the arithmetic to the reader. Ingredient lists use 花生, 牛奶, 鸡蛋 and 麸质, often with no "contains" line.

The same wall of small print is a problem for people who are not blind. A reader with ADHD or dyslexia loses the one fact that matters in a block of dense text. An autistic reader may find a screen that moves, changes layout or speaks too fast hard to use. An older reader may want one clear answer and nothing else. Most reading tools are installed apps, and many send the photo to a volunteer or a cloud service. I wanted a link that opens in the browser, keeps the photo on the phone, works in Chinese first, and puts the one important fact first.

### What it does

Lumen is a static web page. The user opens the camera, uploads a photo, or taps one of eight built-in demo labels, then taps once. Lumen reads the text and speaks the result.

- **Safety comes first.** If the item is expired, expires within 7 days, or contains an allergen on the user's list, that is the first sentence spoken and the first block on the page. The default list is peanut, milk, egg and gluten, and the user can change it. The list is stored on the device.
- **Simple mode (简明模式).** One button turns the result into a single card: one short sentence, such as "别吃：已过期，含花生、牛奶" ("Don't eat: expired, contains peanut, milk"). The card has a large icon, a colour and a word, so colour is never the only signal. Each level also has its own icon shape and border style. Everything else sits behind one "更多" button. The layout is fixed and in the same order every time. The wording is plain. Simple mode only reports what the label says. It never gives medical advice, and for medicine it adds "这不是用药建议" ("this is not medical advice").
- **Reading pace.** The result is spoken one sentence at a time. A "上一句 (R)" button, or the R key, repeats the last sentence. Speech rate has three steps (normal, slow, very slow), with a pause between sentences that grows as the rate drops. In screen-reader mode, R re-announces the sentence through the live region instead of using Lumen's own voice.
- **Calm display.** No animation runs when the system asks for reduced motion, and there is a manual "减少动效" switch for people whose system setting is not on. A "宽松字距" switch adds letter, word and line spacing for dyslexia. Simple mode, motion, spacing and speech rate are saved on the device.
- **Shelf life is computed, not guessed.** 生产日期 plus 保质期 N 个月 becomes a calendar date, with month-end handling, and is compared with today. The result says whether the date was printed or computed.
- **Medicine boxes.** Lumen reads the name, strength and printed dose, and adds that this is not medical advice and to check with a pharmacist or doctor. If the strength line looks like an OCR error (for example "0.25% x 2454"), Lumen does not say it. It says the strength is unclear and to check the pack. Two saved packs that share an active ingredient are announced.
- **Menus, letters, signs.** A menu comes back as items and prices. A letter can be asked for its second paragraph. A bus-stop sign is read as text, and 台阶 (steps) is announced first. There is no map.
- **Follow-up questions** by voice or typing: 什么时候过期, 有花生吗, 怎么吃, 多少钱.
- **It refuses to guess.** On the deliberately blurred demo label, Lumen says it could not read the text and will not guess a date. An ambiguous date such as EXP 10/12/2026 is not turned into an expiry. A cut-off date is spoken as "the date may be incomplete, please check", not as "expired".
- **Privacy.** In the default mode the photo is processed in the browser and never uploaded. There is no Lumen server and no account. After the first load, a service worker keeps the page and the OCR models on the device, so it works offline.
- **Built for assistive tech.** Atkinson Hyperlegible type, large text steps, a high-contrast theme, 48px targets, keyboard control (Space reads, R repeats the last sentence, Esc stops speech), live regions for screen readers, and a screen-reader mode that turns off Lumen's own voice so the two do not talk over each other.

### Who it is for

- People who are blind or have low vision, and older users who find small print on medicine boxes and food packs hard to read.
- People with ADHD, dyslexia or autism, and anyone who gets lost in dense text or finds a busy, moving screen tiring. Simple mode gives them one sentence, a fixed layout, no animation, optional extra spacing and a slower voice that can repeat.
- Anyone on a borrowed phone or with no signal, since it needs no install and no account.

The interface is Chinese first, with an English toggle.

### How it promotes accessibility and inclusion

It lowers three barriers at once: the cost of installing and learning an app, the privacy cost of sending photos of personal medicine to a third party, and the language gap for Chinese labels.

It gives the user the safety judgement, not only the raw text, and it keeps the user in control: the allergy list is theirs, the photo stays theirs, and when the text cannot be read the app says so instead of inventing an answer.

For neurodivergent users, the main change is how little the screen asks of them. The answer is one sentence. The layout does not move between runs. The icon, the colour and the word all say the same thing. Detail is available but never in the way. Motion, spacing and speech pace are the user's choice, and the choice is remembered.

### How it was built

- Vite, React, TypeScript and Tailwind CSS. The build output is a static site on GitHub Pages.
- **Framing, while the camera is open.** YOLOv8n (COCO weights, ONNX, not trained here) runs in the browser through onnxruntime-web and gives coarse directions. Text-region boxes then drive spoken hints (往左一点, 拿近一点, 对准了) and a beep that speeds up as the framing improves. A steady good framing takes the photo.
- **Reading, after the shutter.** Tesseract.js with chi_sim and eng reads the text in a Web Worker. The OCR data is served from the same origin, so no CDN is needed once cached. If the first read gives a strength that looks like a percent times a count, Lumen reads the photo again at a smaller size and keeps the second read only if it is clean.
- **Rules, in plain code.** Expiry dates, the 7-day window, shelf-life arithmetic, allergens, strengths, doses and prices are computed by functions with unit tests. The Simple-mode verdict (level, word, reasons, spoken sentence) is a pure function with its own tests. An optional caption model (Florence-2 or SmolVLM through Transformers.js) can describe the scene, but it cannot change an alert. Phones with 4 GB of memory or less, no WebGPU, or iOS skip the caption model and keep the same alerts.
- **Speech.** Web Speech API, one utterance per sentence so a sentence can be repeated, or an assertive live region in screen-reader mode.
- The framing module was drafted with MiniMax Code (MiniMax-M4) and reviewed before it was wired in. The demo labels are synthetic: most are drawn with Pillow and a CJK font, and the medicine box is drawn in the browser so its expiry date is always three days after today.

### How it was tested

The OCR and rules pipeline was run headless on 2,221 real photos (Open Food Facts and Wikimedia Commons), 500 synthetic degraded images (low light, glare, tilt, blur, finger occlusion, and rendered expiry stamps), and 324 synthetic scenes made from AI-generated backgrounds with exact label text drawn on. The first run found defects. They were fixed and the same cached OCR text was run again. Full report: eval/RESULTS.md in the repo. These numbers were measured before the AcessHack changes, in a Node harness; the Simple-mode verdict and the smaller-size retry were not part of that run.

| | before | after |
|---|---|---|
| Allergen recall, real photos (n=1,041 flags) | 58.1% | 58.4% |
| Medicine strength exact, real boxes (n=47) | 0/47 (0%) | 12/47 (25.5%) |
| Medicine strength exact, synthetic scenes (n=144) | 45.1% | 81.2% |
| Real menus with a price found (n=59) | 1/59 (1.7%) | 27/59 (45.8%) |
| Expiry date exact, synthetic scenes (n=324) | 77.5% | 81.8% |
| Wrong expiry spoken, synthetic scenes (n=324) | 12 (3.7%) | 6 (1.8%) |
| False "expired", synthetic scenes (n=324) | 7 | 2 |
| Dot-matrix, embossed and inkjet expiry stamps read (synthetic, n=198) | 0 | 0 |

The automated test suite has 170 tests, and all pass on current main. After deploying, I also ran the live demo in headless Chrome: the medicine sample read 规格 as "0.25克 x 24片" five times in a row (three taps on the demo, two uploads of the 2000 px picture), the expired snack still read 已过期 with peanut and milk, and Simple mode, the R key, the slow speech rate and the saved settings worked after a reload.

### Limitations

- On real photos, allergen recall is about 58% and did not improve with the fixes. The limit is OCR quality, and Chinese panels are worse than English ones (42.7% vs 61.4%). A plain keyword matcher on the same OCR text scores 59.1%, so Lumen does not detect allergens better than keywords. What it adds is the date and unit logic and the refusal to guess.
- Dot-matrix, embossed and inkjet expiry stamps are not read: 0 of 198 synthetic stamps. A PP-OCR prototype on a separate branch reads some of them, but it is not in the app or the live demo.
- The medicine-strength fix has a cost: 1.4% of real food photos (29 of 2,042) are now classified as medicine, up from 0.
- Browser OCR is sensitive to image size. On the live demo, a 2000 px medicine picture was once read as "0.25% x 2454". The fix is narrow: a smaller second read, and a rule that never speaks an implausible strength. I tested capping every photo at 1280 px on the full image set, and the results were mixed (real allergen recall about the same, medicine recognised 32 to 28 of 111, menu prices 27 to 23 of 59), so it is not shipped. The notes are in eval/CAP_NOTES.md. The smaller second read has not been measured on real phone photos.
- The expiry numbers come only from synthetic images, because the real-photo sources have no expiry ground truth. The degradation set and the generated scenes are synthetic, not phone photos taken by users. The demo labels are synthetic too, and so is the medicine on the demo box.
- No blind, low-vision, ADHD, dyslexic or autistic users have tested it yet. The Simple-mode wording, the icons and the speech pace are my choices, not results from testing with users. Words such as "别吃" and "先别用" report what the label says (expired, or an allergen from the user's own list). They are not medical advice.
- The medicine demo box is drawn in the browser with a system Chinese font, so it needs one on the device.
- Curved, glossy, tilted or handwritten labels often fail. In that case the app says it cannot read the text.

### Challenges

- Chinese shelf life is arithmetic. Turning 保质期：12个月 into a date, including month ends, had to be exact and tested.
- Tesseract puts spaces between Chinese characters and confuses similar shapes. The normalizer had to rejoin characters without eating line breaks, or the price parser saw one long line.
- Allergen patterns had to stay narrow. Matching 乳 alone would flag 乳酸菌, so it does not. The cost is missed matches.
- A cut-off day, 2026.12.1 for 2026.12.14, was once spoken as a real date and announced as expired. Fixing it without hiding real expiries took care.
- A dose read as "0.25%" instead of "0.25克" is the kind of error that should not be spoken as fact. Finding why the browser read differently from the Node test took comparing image sizes.
- Shipping OCR fully offline, with no CDN, took more work than calling an API.
- Cutting a result down to one sentence without hiding the thing that matters, and without drifting into advice.

### Accomplishments

- One tap on the expired-snack demo speaks "already expired" and then "peanut, milk", before the product name, with the date computed from the production date and shelf life. In Simple mode the same demo is one card: 别吃，已过期，含花生、牛奶.
- The blurred demo does not invent a date, and a test locks that in. In Simple mode it shows "没读清" with a dotted border and asks for a new photo.
- Wrong expiry dates spoken on the synthetic scenes fell from 12 to 6 of 324.
- The default path keeps the photo in the browser, and the page works offline after the first load.

### What we learned

"Read the label" and "tell me if I should worry" are different tasks. The second one is mostly date arithmetic and a word list, and it should keep working when a larger model is not available.

Failing closed matters for an accessibility tool. Saying "I could not read this" is better than announcing an expiry date that is not on the pack.

Measuring on real photos changed the story. The rules fixes helped strength and price reading a lot, and barely moved allergen recall, because the OCR text was the limit. Image size changed OCR output in the browser too, and a test that passes in Node does not prove the page.

Accessibility for one group is often calmer for everyone. The same card that helps a reader with ADHD is also quicker for anyone in a hurry.

### What's next

- Test with blind and low-vision users, and with neurodivergent readers, and change the wording, icons and pace based on what they say.
- Finish the PP-OCR stamp reader within the memory limit of a phone, then measure it on all images before shipping.
- A perspective crop so a phone photo of a box reads as well as a flat label.
- 开封后 N 天 (use within N days of opening) as its own clock.
- Let the user correct a misread word so the alerts recompute without a new photo.

## Built with

TypeScript, React, Vite, Tailwind CSS, Tesseract.js (chi_sim + eng), onnxruntime-web, YOLOv8n ONNX (Ultralytics, AGPL-3.0), Transformers.js (Florence-2, SmolVLM, optional), Web Speech API, IndexedDB / localStorage, Service Worker, GitHub Pages, Atkinson Hyperlegible, Vitest, Python and Pillow (demo labels and evaluation)

## Links

- Try it: https://xuyingjie-sdust.github.io/lumen-see-for-me/
- Source code: https://github.com/xuyingjie-sdust/lumen-see-for-me

## Project history

Lumen was first built on 7–9 December 2026 (Beijing time) by one student as an entry for a different hackathon, AI OpenBuild. It existed before AcessHack. AcessHack's rules say that existing projects submitted without meaningful development or modification do not qualify, so these are the changes made for AcessHack, all on 12 December 2026 (Beijing time), in the public repository:

- 6bbf006 Fix medicine strength misread. The live demo read 规格：0.25克 x 24片 as "0.25% x 2454". Strengths of the shape percent times count are no longer spoken as fact, the field says it is unclear, and the photo is read again at a smaller size when the first read looks like that. Regression tests added.
- d6bfa41 Simple-mode verdict logic, sentence-by-sentence read-back with R to repeat and three speech rates, and a medicine demo box whose date is always three days after today (the old sample said it expired in 7 days when it was no longer true). Tests added.
- 5e81815 Simple mode in the interface: one verdict card with icon, colour and word, details behind "更多", fixed layout order, reading settings (speech rate, reduce motion, wider spacing), reduced-motion handling across the page, and a fix for unreadable text on the selected demo button.
- 7cbf320 README: Simple mode, reading pace, and what was added for AcessHack.

Tests went from 128 to 170. The OCR and rules pipeline, the camera framing, the offline setup and the eight demo labels were built before 12 December.

---

# INTERNAL NOTES (do not paste)

## Screenshots (at least 3 required, all captured from the live demo on 12 December 2026 after the deploy)

In /workspace/lumen-acesshack-assets/:

1. acesshack-1-medicine-result.png: medicine demo, full view. Strength 0.25克 x 24片, "3天后到期".
2. acesshack-2-expired-snack.png: expired snack, alert 已过期 plus peanut and milk, date computed from 生产日期 + 保质期. Note: the ingredients line OCR is garbled in this browser read, but the allergens are still found.
3. acesshack-3-simple-mode-medicine.png: Simple mode, 留意 card with warning icon and dashed border, 更多 button.
4. acesshack-4-simple-mode-expired-snack.png: Simple mode, 别吃 card with stop icon and thick border.
5. acesshack-5-reading-settings.png: settings, reading group with speech rate, reduce motion and wide spacing.
6. acesshack-6-mobile-simple-verdict.png: mobile width, Simple mode, 别吃 card.
7. acesshack-7-simple-mode-wide-spacing-slow.png: Simple mode with wide spacing on.

Older screenshots from the morning, including the medicine misread (live-2-medicine.png), are in old-2026-12-12-am/. Do not use them.

## Video (optional for this event)

An earlier showcase video exists on YouTube: https://youtu.be/jGqisq9jX-A . Its channel name shows the author's real name, so do not link it. If a video is wanted, record a new screen capture: Simple mode on, tap the expired snack, tap the medicine box, press R, switch the speech rate to slow, then show 更多. Upload it under a channel that shows only the persona name.

## Before submitting

- Re-read the event page once more for any rule change.
- The repo and demo URLs contain the GitHub handle xuyingjie-sdust. That cannot be avoided.
- The live demo expiry on the medicine box is always today + 3 days, so any screenshot taken later will show a different date.
