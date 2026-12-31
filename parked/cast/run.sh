#!/bin/bash
# run.sh <log> <script> args: one Blender job, in turn with the other agents, 230 s at most
cd /home/claude/zb/cast3; L=$1; shift; flock /home/claude/zb/cpu.lock timeout 175 ../art/venv/bin/python "$@" 2>&1 | grep -v 'Saved\|^$\|Fra:\|mpfb\|OBJ import' > $L; echo "exit ${PIPESTATUS[0]}" >> $L
