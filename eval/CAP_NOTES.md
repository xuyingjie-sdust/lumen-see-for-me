# OCR input size: global 1280 px cap, tried and not shipped

12 December 2026. In the browser the demo medicine label (2000 x 846 px) read `规格：0.25克 x 24片` as `0.25% x 2454`, while the Node harness read it correctly. Downscaling the same image before OCR (long edge 1280 or less) read it correctly in the browser, so a global cap looked like the fix.

## Test

`node eval/run.mjs --set main|hard|mm --variant cap --cap 1280` runs the same OCR settings and the same second-pass rule on a copy of each image whose long edge is at most 1280 px (sharp, lanczos3). The rules are the current `analyzeLabel`. Compared with the `v2` rows (original size). Node, not a browser, so it does not show the browser difference that started this.

| metric | v2 (original size) | cap 1280 |
|---|---|---|
| real, allergen recall (n=1,041 flags) | 58.4% (608) | 58.2% (606) |
| real, false allergen alerts, text-cleaned | 1.5% (79/5147) | 1.6% (82/5147) |
| real, medicine boxes recognised (n=111) | 28.8% (32) | 25.2% (28) |
| real, medicine strength exact (n=47) | 25.5% (12) | 23.4% (11) |
| real, menu prices found (n=59) | 45.8% (27) | 39.0% (23) |
| real, food photos called medicine (n=2,042) | 1.4% (29) | 0.1% (3) |
| real, second OCR pass triggered | 10.1% | 13.1% |
| synthetic degradations, allergen recall (n=55) | 43.6% (24) | 47.3% (26) |
| synthetic degradations, strength exact (n=40) | 20.0% (8) | 17.5% (7) |
| synthetic stamps, expiry exact (n=260) | 4.6% (12) | 4.2% (11) |
| MiniMax scenes (n=324), every metric | same | same |

Most real photos in the set are larger than 1280 px (1,829 of 2,221), so the cap changes most reads. The result is mixed: allergen recall is the same, menus and medicine recognition lose a few images each, and far fewer food photos are called medicine. Differences are a few images each and are not tested for significance.

## Decision

Not shipped as a global step. Shipped instead:

1. A second read at a smaller size, only when the first read has a strength like `0.25% x 2454` (`hasImplausibleStrength` in `src/lib/extract.ts`, used in `src/lib/ocr.ts`). In the 3,045 cached eval reads, none triggers it, so it does not change the numbers in `RESULTS.md`.
2. A rule that never speaks a percent-times-count strength: the field says it is unclear.
3. The demo medicine box is drawn at 1280 px in the browser.

The mixed numbers above leave one open question: whether the lower false-medicine rate (29 to 3 of 2,042) is worth the lost menu prices and medicine boxes. Not looked at further.
