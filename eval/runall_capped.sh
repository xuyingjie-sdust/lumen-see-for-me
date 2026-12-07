#!/bin/bash
# capped PP-OCR (app pipeline, ppocrCore) on every set: 6 shard slots, each runs main, hard, mm in turn
cd /tmp/eso
for N in 0 1 2 3 4 5; do
  ( for S in main hard mm; do TAG=_s$N /workspace/lumen-fixes/runshard2.sh $S v5 $N 6 >> /tmp/eso/capped_${S}_s$N.log 2>&1; done ) &
done
wait
echo ALLDONE >> /tmp/eso/capped_done.log
