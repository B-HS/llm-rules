#!/usr/bin/env bash
set -uo pipefail

command -v jq >/dev/null 2>&1 || exit 0

patch="$(jq -r '.tool_input.command // empty' 2>/dev/null)"
[ -z "$patch" ] && exit 0

list_files() {
    awk '
        function path_of(line) { line = substr(line, index(line, ": ") + 2); sub(/[[:space:]]+$/, "", line); return line }
        /^\*\*\* (Add|Update|Delete) File: / { if (file != "") print file; file = /^\*\*\* Delete/ ? "" : path_of($0) }
        /^\*\*\* Move to: / { file = path_of($0) }
        END { if (file != "") print file }
    ' <<< "$patch" | awk '!seen[$0]++'
}

list_added_lines() {
    TARGET="$1" awk '
        function path_of(line) { line = substr(line, index(line, ": ") + 2); sub(/[[:space:]]+$/, "", line); return line }
        /^\*\*\* (Add|Update|Delete) File: |^\*\*\* Move to: / { file = path_of($0); next }
        file != ENVIRON["TARGET"] { next }
        { text = substr($0, 2); key = text; gsub(/^[[:space:]]+|[[:space:]]+$/, "", key) }
        /^-/ { known[key] = 1 }
        /^\+/ { added[++count] = text; keys[count] = key }
        END { for (i = 1; i <= count; i++) if (!(keys[i] in known)) print added[i] }
    ' <<< "$patch"
}

hard=()
soft=()
has() { grep -Eq -- "$1" <<< "$added"; }

while IFS= read -r file; do
    case "$file" in
        *.ts | *.tsx | *.js | *.jsx | *.mts | *.cts) ;;
        *) continue ;;
    esac
    [ -f "$file" ] || continue

    prettier_bin="./node_modules/.bin/prettier"
    [ -x "$prettier_bin" ] || prettier_bin="$(command -v prettier || true)"
    if [ -n "$prettier_bin" ] && "$prettier_bin" --find-config-path "$file" >/dev/null 2>&1; then
        "$prettier_bin" --write "$file" >/dev/null 2>&1 || true
    fi

    added="$(list_added_lines "$file")"
    [ -z "$added" ] && continue

    has '\buse(Callback|Memo)\(' && hard+=("$file: frontend §4 useCallback/useMemo 금지")

    case "$file" in
        *service/* | *route/* | *compose/* | *dto/* | */server/*)
            has 'throw[[:space:]]+new[[:space:]]+Error\(' && hard+=("$file: backend §6.1 throw new Error 금지")
            has 'process\.env\.' && hard+=("$file: backend §14 process.env 직접 접근 금지")
            ;;
    esac

    case "$file" in
        *page.tsx | *layout.tsx | *route.ts | *app/* | *pages/*) ;;
        *) has '^[[:space:]]*export default' && soft+=("$file: common §6 named export 기본") ;;
    esac
    has '^[[:space:]]*function[[:space:]]|=[[:space:]]*function[[:space:]]*\(' && soft+=("$file: common §3.1 arrow function 사용")
    has '\b(HACK|FIXME|XXX|TODO)\b|@ts-ignore|eslint-disable' && soft+=("$file: 임시 우회·검사 억제 대신 근본 원인 해결")
    has '\bdangerouslySetInnerHTML\b' && ! grep -Eiq 'sanitize|DOMPurify' "$file" && soft+=("$file: security §4 sanitize 없는 HTML 주입 금지")
done < <(list_files)

if [ "${#hard[@]}" -gt 0 ]; then
    reason="[llm-rules] 컨벤션 위반: $(IFS='; '; echo "${hard[*]}")"
    [ "${#soft[@]}" -gt 0 ] && reason="$reason; 참고: $(IFS='; '; echo "${soft[*]}")"
    jq -nc --arg reason "$reason" '{decision:"block",reason:$reason}'
    exit 0
fi

if [ "${#soft[@]}" -gt 0 ]; then
    message="[llm-rules] 컨벤션 점검: $(IFS='; '; echo "${soft[*]}")"
    jq -nc --arg message "$message" '{systemMessage:$message}'
fi
