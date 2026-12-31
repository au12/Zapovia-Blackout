#!/bin/bash
cd /home/claude/zapovia-blackout/game; O=/home/claude/zb/cast3/$1; shift; mkdir -p $O; flock /home/claude/zb/slot.lock timeout 235 node tools/art/stage.mjs $O "$@" > $O/log.txt 2>&1; echo "exit $?" >> $O/log.txt; tail -60 $O/log.txt
