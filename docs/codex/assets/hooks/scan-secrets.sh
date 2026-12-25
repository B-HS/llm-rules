#!/usr/bin/env bash
set -uo pipefail

command -v jq >/dev/null 2>&1 || {
    echo "llm-rules: jq 가 없어 시크릿 검사를 하지 못했습니다. jq 를 설치하세요." >&2
    exit 1
}

payload="$(jq -r '.tool_input.command // empty' 2>/dev/null | awk '
    function path_of(line) { line = substr(line, index(line, ": ") + 2); sub(/[[:space:]]+$/, "", line); return line }
    /^\*\*\* (Add|Update) File: |^\*\*\* Move to: / { file = path_of($0) }
    /^\+/ && file !~ /\.(md|mdx|txt)$/ { print substr($0, 2) }
')" || {
    echo "llm-rules: 입력을 읽지 못해 시크릿 검사를 하지 못했습니다. jq 를 확인하세요." >&2
    exit 1
}
[ -z "$payload" ] && exit 0

hit=""
has() { LC_ALL=C grep -Eq -- "$1" <<< "$payload"; }
has '\b(AKIA|ASIA)[0-9A-Z]{16}\b' && hit="AWS Access Key"
has 'gh[pousr]_[A-Za-z0-9]{30,}|ghs_[0-9]+_eyJ[A-Za-z0-9_-]{10,}|github_pat_[A-Za-z0-9_]{30,}' && hit="GitHub token"
has '\bsk-([A-Za-z0-9]{20,}|(proj|svcacct|admin|ant|or)-[A-Za-z0-9_-]{20,})' && hit="API secret key (sk-)"
has '-----BEGIN [A-Z ]*PRIVATE KEY-----' && hit="Private key block"
has 'xox[baprs]-[A-Za-z0-9-]{10,}' && hit="Slack token"

if [ -n "$hit" ]; then
    echo "차단: 작성하려는 코드에 시크릿으로 보이는 값이 있습니다 ($hit)." >&2
    echo "security.md에 따라 값은 저장소 밖에서 관리하세요." >&2
    exit 2
fi
exit 0
