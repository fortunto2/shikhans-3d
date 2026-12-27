#!/bin/bash
# Every check that needs no browser, side by side (about 40 s). Exit 1 if one is red.
#   scripts/check.sh          all of them (before a merge or a release)
#   scripts/check.sh quick    what is public and where files live (every commit, every agent turn; 1 s)
cd "$(dirname "$0")/.." || exit 1
if [ "$1" = quick ]; then node scripts/public.mjs && python3 scripts/entropy.py --check > /dev/null || { python3 scripts/entropy.py --check | grep -vE '^ +ok'; exit 1; }; exit 0; fi
out=$(mktemp -d); names=()
run() { names+=("$1"); ( "${@:2}" > "$out/$1" 2>&1; echo $? > "$out/$1.code" ) & }
run tests npm test --silent
run types npm run --silent typecheck
run rides node src/ride/test.ts
run quick bash scripts/check.sh quick
run guard node scripts/public.mjs --selftest
wait
red=0
for name in "${names[@]}"; do
  code=$(cat "$out/$name.code"); echo "$name: $([ "$code" = 0 ] && echo ok || echo "RED, $out/$name")"
  [ "$code" = 0 ] || { red=1; grep -E '^not ok|error|FAIL|NOT PUBLIC|^  ' "$out/$name" | head -8; }
done
grep -E '^# (pass|fail)' "$out/tests" | tr '\n' ' '; echo
exit $red
