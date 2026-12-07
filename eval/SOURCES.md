# Data sources and licences

Every image is listed in `manifest.jsonl` with `source_url`, `image_url`, `license`, `author` and `label_origin`. Images are **not** committed (about 1 GB); `python3 eval/download.py` fetches them from the original URLs (long side capped at 2000 px; Commons requests are rate limited to 1/s).

## Counts (n = 2221)

| category | script | n |
|---|---|---|
| food_front | en | 200 |
| food_front | zh | 100 |
| food_ingredients | en | 1300 |
| food_ingredients | zh | 442 |
| medicine | en | 104 |
| medicine | zh | 7 |
| menu | en | 58 |
| menu | zh | 10 |

## Licences

| source | licence | n |
|---|---|---|
| Open Food Facts | CC BY-SA 3.0 | 2042 |
| Wikimedia Commons | CC BY 2.0 | 5 |
| Wikimedia Commons | CC BY 3.0 | 3 |
| Wikimedia Commons | CC BY 4.0 | 10 |
| Wikimedia Commons | CC BY-SA 2.0 | 4 |
| Wikimedia Commons | CC BY-SA 2.5 br | 1 |
| Wikimedia Commons | CC BY-SA 3.0 | 14 |
| Wikimedia Commons | CC BY-SA 4.0 | 78 |
| Wikimedia Commons | CC0 | 34 |
| Wikimedia Commons | Public domain | 30 |

## Ground truth and where it comes from

- **Open Food Facts (2,042 images)**: the ingredients text, allergen tags and traces are OFF contributors' own transcriptions (`label_origin: dataset`). OFF images are CC BY-SA 3.0, attribution "Open Food Facts contributors". The tags are *not* verified by us except in the 60-pair sample in `label_noise.json`; see RESULTS.md for the measured noise.
- **Wikimedia Commons (179 images)**: medicine boxes and menus. Names, strengths, menu/price flags were **read by eye by us** from each photo (`label_origin: hand-labelled`). Per-file author and licence come from Commons `extmetadata`. Photos we could not read confidently were skipped, not guessed.
- **Synthetic sets** are listed in `hard/README.md` and `minimax/README.md`.
