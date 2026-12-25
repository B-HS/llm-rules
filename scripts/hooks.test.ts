import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { describe, expect, test } from 'bun:test'

const DOCS_DIR = resolve(import.meta.dir, '..', 'docs')
const CLAUDE_HOOKS = join(DOCS_DIR, 'claudecode', 'assets', 'hooks')
const CODEX_HOOKS = join(DOCS_DIR, 'codex', 'assets', 'hooks')
const OPENCODE_PLUGIN = join(DOCS_DIR, 'opencode', 'assets', 'plugin', 'index.ts')
const PI_EXTENSION = join(DOCS_DIR, 'pi', 'assets', 'extensions', 'llm-rules.ts')
const SHELL_SECRET_PATTERN = /^has '(.*)' && hit=/gm
const PLUGIN_SECRET_PATTERN = /label: '[^']+', pattern: \/(.*)\/ \}/g
const MEMO_LINE = ['const value = use', 'Memo(() => 1, [])'].join('')
const LARGE_FILE_LINES = Array.from({ length: 8000 }, (_, index) => `+export const value${index} = ${index}`)

const LINT_CASES = [
    { name: '새로 넣은 위반', path: 'src/new.tsx', lines: [`+${MEMO_LINE}`], isViolation: true },
    { name: '64KB 를 넘는 편집의 첫 줄', path: 'src/large.tsx', lines: [`+${MEMO_LINE}`, ...LARGE_FILE_LINES], isViolation: true },
    { name: '공백이 든 경로', path: 'my app/a b.tsx', lines: [`+${MEMO_LINE}`], isViolation: true },
    { name: '기존 위반 옆 줄 수정', path: 'src/near.tsx', lines: [` ${MEMO_LINE}`, '-const label = 1', '+const label = 2'], isViolation: false },
    {
        name: '기존 위반의 들여쓰기 변경',
        path: 'src/indent.tsx',
        lines: [`-${MEMO_LINE}`, '+if (isReady) {', `+    ${MEMO_LINE}`, '+}'],
        isViolation: false,
    },
]

const readPatterns = async (path: string, pattern: RegExp) => [...(await Bun.file(path).text()).matchAll(pattern)].map((match) => match[1])

const runHook = async (script: string, cwd: string, input: unknown) => {
    const child = Bun.spawn(['bash', script], { cwd, stdin: new Blob([JSON.stringify(input)]), stdout: 'pipe', stderr: 'pipe' })
    const [exitCode, stdout] = await Promise.all([child.exited, new Response(child.stdout).text()])
    expect(exitCode).toBe(0)
    return stdout
}

describe('편집 hook', () => {
    test('시크릿 패턴이 네 에디션에서 같다', async () => {
        const claude = await readPatterns(join(CLAUDE_HOOKS, 'scan-secrets.sh'), SHELL_SECRET_PATTERN)
        expect(claude).toHaveLength(5)
        expect(await readPatterns(join(CODEX_HOOKS, 'scan-secrets.sh'), SHELL_SECRET_PATTERN)).toEqual(claude)
        expect(await readPatterns(OPENCODE_PLUGIN, PLUGIN_SECRET_PATTERN)).toEqual(claude)
        expect(await readPatterns(PI_EXTENSION, PLUGIN_SECRET_PATTERN)).toEqual(claude)
    })

    test('Claude Code 와 Codex 의 lint 는 새로 넣은 줄의 위반만 지적한다', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'llm-rules-hooks-'))
        try {
            for (const { name, path, lines, isViolation } of LINT_CASES) {
                const file = join(directory, path)
                const content = lines
                    .filter((line) => !line.startsWith('-'))
                    .map((line) => line.slice(1))
                    .join('\n')
                await mkdir(dirname(file), { recursive: true })
                await writeFile(file, content)
                const command = ['*** Begin Patch', `*** Update File: ${path}`, '@@', ...lines, '*** End Patch'].join('\n')
                const outputs = await Promise.all([
                    runHook(join(CLAUDE_HOOKS, 'lint-edit.sh'), directory, {
                        tool_input: { file_path: file },
                        tool_response: { structuredPatch: [{ lines }] },
                    }),
                    runHook(join(CODEX_HOOKS, 'lint-edit.sh'), directory, { tool_input: { command } }),
                ])
                for (const output of outputs) expect(`${name}: ${output.includes('useMemo')}`).toBe(`${name}: ${isViolation}`)
            }
        } finally {
            await rm(directory, { recursive: true, force: true })
        }
    })

    test('Claude Code 의 lint 는 새 파일 전체와 덮어쓴 파일의 달라진 줄을 본다', async () => {
        const directory = await mkdtemp(join(tmpdir(), 'llm-rules-hooks-'))
        try {
            const file = join(directory, 'sample.tsx')
            await writeFile(file, MEMO_LINE)
            const run = (originalFile: string | null) =>
                runHook(join(CLAUDE_HOOKS, 'lint-edit.sh'), directory, {
                    tool_input: { file_path: file, content: MEMO_LINE },
                    tool_response: { structuredPatch: [], originalFile },
                })
            expect(await run(null)).toContain('useMemo')
            expect(await run(MEMO_LINE)).toBe('')
        } finally {
            await rm(directory, { recursive: true, force: true })
        }
    })
})
