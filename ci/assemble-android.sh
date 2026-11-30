#!/usr/bin/env bash
# Retry only transient repository failures; compiler/test failures remain failures.
set -euo pipefail
for attempt in 1 2 3; do
    log=$(mktemp)
    set +e
    bash gradlew --no-daemon --max-workers=2 assembleDebug assembleRelease 2>&1 | tee "$log"
    result=${PIPESTATUS[0]}
    set -e
    if [ "$result" -eq 0 ]; then rm -f "$log"; exit 0; fi
    if [ "$attempt" -eq 3 ] || ! grep -Eq 'Received status code (429|502|503|504)|Too Many Requests|Connection reset|Read timed out' "$log"; then
        rm -f "$log"
        exit "$result"
    fi
    rm -f "$log"
    echo "Dependency repository temporarily unavailable; retry $attempt/3"
    sleep "$((attempt * 20))"
done
