#!/bin/bash
cd /home/claude/zb/cast3; for n in "$@"; do timeout 85 ../art/venv/bin/python build.py $n > b_$n.log 2>&1; echo "exit $?" >> b_$n.log; done
