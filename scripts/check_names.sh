#!/usr/bin/env bash
# Finds misspelt or undefined names in the extension, which `node --check` cannot see.
# The type checker complains about much more in untyped code; only undefined names count here.
cd -- "$(dirname -- "$0")/.." || exit 1
out="$(npx tsc -p scripts/ext.tsconfig.json)"
# If not even the known "chrome" shows up, the checker itself did not run.
grep -q "Cannot find name 'chrome'" <<< "$out" || { echo "The name check did not run:"; head -5 <<< "$out"; exit 1; }
found="$(grep -E 'TS(2304|2552|2448|18004)' <<< "$out" | grep -v "'chrome'")"
[[ -z "$found" ]] || { echo "$found"; exit 1; }
