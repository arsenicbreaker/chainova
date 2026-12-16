#!/bin/sh
set -eu
url=${1:-https://chainova.ai.id}
check() {
  curl -fsS --max-time 10 --retry 3 --retry-connrefused -H 'Host: chainova.ai.id' "$@" 
}
case "$url" in
  http://127.0.0.1:*) set -- -H 'CF-Connecting-IP: 192.0.2.1' ;;
  https://chainova.ai.id) set -- ;;
  *) exit 1 ;;
esac
check "$@" "$url/" | grep -q '/entry.mjs'
check "$@" "$url/local.html" | grep -q 'workspace'
check "$@" "$url/local.mjs" | grep -q '/local/model'
check "$@" "$url/api/v1/bounties" | grep -Fx '[]'
check "$@" "$url/local/model" | grep -E '^\{"enabled":(true|false)\}$'
