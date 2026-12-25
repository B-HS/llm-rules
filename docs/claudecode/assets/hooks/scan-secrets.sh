#!/usr/bin/env bash
set -uo pipefail

command -v jq >/dev/null 2>&1 || {
    echo "llm-rules: jq 가 없어 시크릿 검사를 하지 못했습니다. jq 를 설치하세요." >&2
    exit 1
}

input="$(cat)"
case "$(jq -r '.tool_input.file_path // empty' <<< "$input" 2>/dev/null)" in
    *.md | *.mdx | *.txt) exit 0 ;;
esac

payload="$(jq -r '[.tool_input.content, .tool_input.new_string, .tool_input.edits[]?.new_string] | map(strings) | join("\n")' <<< "$input" 2>/dev/null)" || {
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
    echo "→ security §1: 시크릿은 코드에 하드코딩하지 말고 .env + getEnv() 로 분리하세요." >&2
    exit 2
fi
exit 0
