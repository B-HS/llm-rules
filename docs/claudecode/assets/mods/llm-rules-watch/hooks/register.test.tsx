import { expect, test } from 'claude-code/testing'

const OUT_DIR = '/t/delegate/r9-out'
const PS_LIVE = `
70001       01:10 bun /h/.claude/skills/llm-rules-delegate/scripts/opencode.ts --task /t/task.md --out ${OUT_DIR} --model ollama-cloud/model-a
70002       00:05 bun /h/.claude/skills/llm-rules-delegate/scripts/agy.ts --dry-run --task /t/task.md --out /t/agy-dry
`
const EVENTS = [
    JSON.stringify({ type: 'tool_use', timestamp: Date.now(), part: { tool: 'shell', state: { input: { command: 'rg -n createAppError /r' } } } }),
    JSON.stringify({ type: 'step_finish', timestamp: Date.now(), part: { cost: 0.0125, tokens: { input: 10, output: 5, reasoning: 1 } } }),
].join('\n')
const META = JSON.stringify({ status: 'checks_failed', exit_code: 0, duration_ms: 5000 })

const pane = (rows: number) =>
    ({
        plugin: 'llm-rules-watch',
        component: 'Pane',
        requestId: 'llm-rules-watch',
        surface: 'terminal',
        viewport: { rows: rows + 20, columns: 200 },
        props: {
            title: '작업 현황',
            isFocused: false,
            bodyColumns: 60,
            placement: 'dock',
            scroll: { offset: 0, bodyRows: rows },
            view: {},
        },
    }) as const

test('the pane shows delegate runs above and background tasks below', async ($, on) => {
    let ps = PS_LIVE
    let output = 'line one\nline two\n'
    let hasMeta = false
    on('command.register', () => ({ value: { command: 'llm-rules-watch' } }))
    on('ui.open', () => ({ value: { isPlaced: true } }))
    on('ui.status', () => ({ value: undefined }))
    on('tool.call', () => ({
        result: {
            stdout: '',
            stderr: '',
            interrupted: false,
            backgroundTaskId: 'bd94nq08s',
            backgroundOutputPath: '/t/tasks/bd94nq08s.output',
        },
    }))
    on('process.run', () => ({ value: { stdout: ps, stderr: '', exitCode: 0 } }) as never)
    on('fs.exists', (_, e) => ({
        value: e.path.endsWith('.output') || e.path.endsWith('events.jsonl') || (hasMeta && e.path.endsWith('meta.json')),
    }))
    on('fs.list', () => ({ value: [] }) as never)
    on(
        'fs.stat',
        (_, e) => ({ value: { size: e.path.endsWith('.output') ? output.length : EVENTS.length, mtimeMs: Date.now(), kind: 'file' } }) as never,
    )
    on('fs.read', (_, e) => ({ value: e.path.endsWith('events.jsonl') ? EVENTS : e.path.endsWith('meta.json') ? META : output }) as never)

    await $.tool.call({ tool: 'Bash', command: 'x', description: '전체 테스트 실행', run_in_background: true })
    await $.command.run({ command: 'llm-rules-watch', args: '' } as never)

    const ui = await $.ui.mount(pane(24) as never)
    const texts = async () => (await ui.findAll({ type: 'Text' })).map((node) => node.text)
    const shown = (await texts()).join('\n')
    expect(shown).toMatch(/r9-out/)
    expect(shown).toMatch(/model-a · 도구 1 · 단계 1/)
    expect(shown).toMatch(/rg -n createAppError/)
    expect(shown).toMatch(/전체 테스트 실행/)
    expect(shown).toMatch(/line two/)
    expect(shown).not.toMatch(/agy-dry/)

    ps = ''
    hasMeta = true
    output += '\n[exited with code 1]\n'
    await $.command.run({ command: 'llm-rules-watch', args: '' } as never)
    const after = (await texts()).join('\n')
    expect(after).toMatch(/실패 r9-out/)
    expect(after).toMatch(/checks_failed/)
    expect(after).toMatch(/코드 1/)
    await ui.unmount()
})
