### A. Synthetic composites (n=324): intended label vs MiniMax vs Lumen

Intended = text we drew (exact). Lumen = current app OCR→rules. MiniMax = MiniMax-M3.1-Flash reading the image blind.

| field | intended vs MiniMax | intended vs Lumen | MiniMax vs Lumen |
|---|---|---|---|
| expiry date exact | 100.0% [98.8–100.0] (324/324) | 77.5% [72.6–81.7] (251/324) | 77.5% [72.6–81.7] (251/324) |
| strength exact (medicine) | 100.0% [97.4–100.0] (144/144) | 45.1% [37.2–53.3] (65/144) | 45.1% [37.2–53.3] (65/144) |
| product name exact | 98.1% [96.0–99.1] (318/324) | 29.9% [25.2–35.1] (97/324) | 29.0% [24.3–34.2] (94/324) |
| allergen set exact (food, default 4) | 91.1% [86.0–94.5] (164/180) | 83.9% [77.8–88.5] (151/180) | 76.1% [69.4–81.8] (137/180) |
| Cohen κ, expiry status (expired/soon/ok) | 1.0 | 0.712 | 0.712 |
| Cohen κ, allergen flags (4 allergens × food images) | 0.952 | 0.867 | 0.82 |

Lumen "product name" compares the app's spoken *title* (first text line), which is not a product-name extractor, so its name row is not a fair accuracy number. Expiry exact by script: zh: MiniMax 100.0% [97.9–100.0] (182/182), Lumen 73.6% [66.8–79.5] (134/182); en: MiniMax 100.0% [97.4–100.0] (142/142), Lumen 82.4% [75.3–87.8] (117/142).

MiniMax and Lumen disagree on the expiry date in 73 of 324 images; in every one MiniMax matches the intended date (it reads the picture), so these are Lumen OCR failures.

### B. Text-to-image attempt: 10 images, 0 kept

MiniMax read the intended expiry in 1/10 and the intended name in 2/10; the generator did not render the requested text (see `README.md`). Excluded from all metrics.

### C. Real OFF ingredient panels (n=157 labelled by MiniMax, random sample, seed 11): second annotator

Agreement on the four default allergens (traces excluded):

| pair | Cohen κ | raw agreement (Wilson 95%) | n flag-pairs |
|---|---|---|---|
| OFF tags vs MiniMax | 0.724 | 91.4% [88.9–93.4] (544/595) | 595 |
| OFF tags vs Lumen | 0.646 | 91.4% [88.9–93.4] (544/595) | 595 |
| MiniMax vs Lumen | 0.622 | 88.9% [86.1–91.2] (529/595) | 595 |

Per-allergen κ (OFF vs MiniMax): peanut 0.479, milk 0.784, egg 0.585, gluten 0.698. By script: zh κ=0.533 (n=119), en κ=0.761 (n=476).

Where OFF and MiniMax disagree: MiniMax sees an allergen OFF did not tag in 46 flags; OFF tags one MiniMax does not see in 5. Images with at least one disagreement: 19.7% [14.3–26.7] (31/157).

### D. Real medicine boxes with a hand-labelled strength (n=47)

| | exact |
|---|---|
| our hand label vs MiniMax strength (same numbers) | 93.6% [82.8–97.8] (44/47) |
| our hand label vs Lumen strength | 0.0% [0.0–7.6] (0/47) |
| MiniMax says category=medicine | 97.9% [88.9–99.6] (46/47) |
| Lumen says kind=medicine | 0.0% [0.0–7.6] (0/47) |

The 3 strength disagreements with MiniMax: `14g` vs `(400 j.m. + 5 mg + 5000 j.m.)/g`; `300mg` vs `300 mg/2mL`; `80` vs `50`.

### E. API usage

| endpoint / model / outcome | calls |
|---|---|
| /v1/chat/completions MiniMax-M3.1-Flash fail:400/None | 1 |
| /v1/chat/completions MiniMax-M3.1-Flash fail:401/None | 1 |
| /v1/chat/completions MiniMax-M3.1-Flash fail:429/None | 7 |
| /v1/chat/completions MiniMax-M3.1-Flash ok | 687 |
| /v1/chat/completions MiniMax-M4 ok | 11 |
| /v1/image_generation image-01 fail:200/1002 | 16 |
| /v1/image_generation image-01 ok | 72 |

Tokens: MiniMax-M3.1-Flash in 1,201,373, MiniMax-M3.1-Flash out 327,894, MiniMax-M4 in 18,091, MiniMax-M4 out 15,863. Pay-as-you-go equivalent at list price: about ¥4.72; the plan was billed in quota percent, not yuan.

Plan quota (`general`): weekly remaining 39% at first snapshot (2026-12-08T00:33:24+0800) → 20% at last (2026-12-08T01:47:05+0800); 5-hour window 99% → 80%. Snapshots: `quota.jsonl`. Image generation was the expensive part; labelling cost about 1% weekly per 80 images.
