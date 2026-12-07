# MiniMax cross-check

Purpose: an independent second annotator (MiniMax vision model) and a source of phone-photo-style scenes, using the owner's MiniMax Token Plan key (read from `MCODE_PROVIDER_API_KEY`, never logged).

| file | what |
|---|---|
| `mm.py` | tiny client; appends every call (endpoint, model, status, token usage, latency, no key) to `calls.jsonl` |
| `make_synth.py` | attempt 1: **text-to-image with the exact on-pack text in the prompt** (10 images → `images/`, `synth_specs.jsonl`). Result: unusable, see below |
| `make_synth2.py` | attempt 2 (used): `image-01` makes a photo of a **blank** box (`bg/`, 50 backgrounds, reviewed → 27 usable); we then perspective-warp exact label text onto the detected front face (`images2/`, 12 labels per background → **324 images**). Truth = the drawn text, exact by construction. `python3 make_synth2.py compose --variants 12` regenerates `images2/` from `bg/` + `bg_review.json` |
| `label.py` | MiniMax-M3.1-Flash labels (`labels_<set>_<model>.jsonl`), same JSON schema on every set |
| `compare.py` | intended vs MiniMax vs Lumen vs our labels → `compare.json` |
| `quota.py` / `quota.jsonl` | snapshots of the plan's remaining-quota percentages |

## Why attempt 1 was dropped
`image-01` cannot render exact text. In 10/10 images the requested Chinese came out as English or gibberish, dates were malformed (`EXP 202612/10`), and 0/10 kept the intended text, so `text_rendered_correctly=false` for all of them (`synth_specs.jsonl` has a per-image note). Keeping them would have meant labels that do not match pixels, so they are excluded from every metric. The labelled-composite method fixes this and is described honestly as *AI-generated scene + programmatically drawn label*, not as AI-rendered text.

Every composite is **synthetic**. The package is an `image-01` scene (plain boxes, bags and hands, several lighting setups); the label is flat vector text warped onto the box face, so it is cleaner than most real print.
