#!/bin/bash
# runshard2.sh SET MODEL SHARD NSHARD: fresh process per 40 images (esearch leaks memory); resumes; stops when nothing is left
# MODEL v5raw = old uncapped engine.ocr (eval/out/<set>-ppv5<TAG>), v5 = capped app pipeline (ppv5c<TAG>)
for i in $(seq 1 200); do
  out=$(node /workspace/lumen-fixes/eso_eval.mjs "$1" "$2" 40 "$3" "$4" 2>&1 | tail -1)
  echo "$(date +%H:%M) $out"
  [[ "$out" == "done $1 $2 0" ]] && break
done
