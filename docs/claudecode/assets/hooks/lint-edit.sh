#!/usr/bin/env bash
set -uo pipefail

command -v jq >/dev/null 2>&1 || exit 0

input="$(cat)"
file="$(jq -r '.tool_input.file_path // empty' <<< "$input" 2>/dev/null)"
case "$file" in
    *.ts | *.tsx | *.js | *.jsx | *.mts | *.cts) ;;
    *) exit 0 ;;
esac
[ -f "$file" ] || exit 0

run_prettier() {
    local prettier_bin="./node_modules/.bin/prettier"
    [ -x "$prettier_bin" ] || prettier_bin="$(command -v prettier)" || return 0
    "$prettier_bin" --find-config-path "$1" >/dev/null 2>&1 || return 0
    "$prettier_bin" --write "$1" >/dev/null 2>&1
}
run_prettier "$file"

list_changes() {
    jq -r '
        [.tool_response | objects | .structuredPatch[]?.lines[]] as $patch
        | if ($patch | length) > 0 then $patch[]
          else
              ((.tool_input.old_string, (.tool_response | objects | .originalFile)) | strings | split("\n")[] | "-" + .),
              ((.tool_input.content // .tool_input.new_string // "") | split("\n")[] | "+" + .)
          end' <<< "$input" 2>/dev/null
}

added="$(list_changes | awk '
        { text = substr($0, 2); key = text; gsub(/^[[:space:]]+|[[:space:]]+$/, "", key) }
        /^-/ { known[key] = 1 }
        /^\+/ { added[++count] = text; keys[count] = key }
        END { for (i = 1; i <= count; i++) if (!(keys[i] in known)) print added[i] }
')"
[ -z "$added" ] && exit 0

hard=()
soft=()
has() { grep -Eq -- "$1" <<< "$added"; }

has '\buse(Callback|Memo)\(' && hard+=("frontend §4: useCallback/useMemo 금지 — React Compiler 에 위임하세요.")

case "$file" in
    *service/* | *route/* | *compose/* | *dto/* | */server/*)
        has 'throw[[:space:]]+new[[:space:]]+Error\(' && hard+=("backend §6.1: throw new Error 금지 — createAppError('CODE') 를 쓰세요.")
        has 'process\.env\.' && hard+=("backend §14 · security §1: process.env 직접접근 금지 — getEnv() 싱글톤을 쓰세요.")
        ;;
esac

case "$file" in
    *page.tsx | *layout.tsx | *route.ts | *app/* | *pages/*) ;;
    *) has '^[[:space:]]*export default' && soft+=("common §6: named export 를 기본으로 (default export 는 page/layout 만).") ;;
esac
has '^[[:space:]]*function[[:space:]]|=[[:space:]]*function[[:space:]]*\(' && soft+=("common §3.1: function 키워드 대신 arrow function 을 쓰세요.")
has '(^|[^:])//[^/]|/\*[^*]' && ! has '/\*\*' && soft+=("comments §1: 코드 주석 금지(JSDoc 만 예외). 설명은 docs/ 로.")
has '\b(HACK|FIXME|XXX|TODO)\b|@ts-ignore|eslint-disable' && soft+=("근본 원인 해결 원칙: HACK/FIXME/@ts-ignore/eslint-disable — 근본 해결하거나 docs/ 에 기록.")
has '\bdangerouslySetInnerHTML\b' && ! grep -Eiq 'sanitize|DOMPurify' "$file" && soft+=("security §4: dangerouslySetInnerHTML 은 sanitize(DOMPurify) 와 함께만.")

esc() { printf '%s' "$1" | jq -Rs .; }
join() { local IFS='; '; echo "$*"; }

if [ ${#hard[@]} -gt 0 ]; then
    reason="[llm-rules] 컨벤션 위반 — 수정하세요: $(join "${hard[@]}")"
    [ ${#soft[@]} -gt 0 ] && reason="$reason  (참고: $(join "${soft[@]}"))"
    jq -nc --arg r "$reason" '{decision:"block", reason:$r}'
    exit 0
fi
if [ ${#soft[@]} -gt 0 ]; then
    msg="[llm-rules] 컨벤션 점검: $(join "${soft[@]}")"
    jq -nc --arg m "$msg" '{systemMessage:$m}'
    exit 0
fi
exit 0
