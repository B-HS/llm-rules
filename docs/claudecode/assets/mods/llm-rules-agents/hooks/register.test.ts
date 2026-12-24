import { expect, test } from 'claude-code/testing'

const TOOL = 'mcp__llm-rules-agents__delegate'
const WORK_DIR = '/private/tmp/llm-rules-delegate.test'
const META = {
    cli_ok: true,
    model: 'provider/model-a',
    duration_ms: 4200,
    checks: { result_nonempty: { ok: true, files: ['answer.md'] }, outside_changes: { ok: true, count: 0, items: [] } },
}

const spawnInput = (subagentType: string, prompt: string) => ({
    tool_use_id: 'toolu_1',
    prompt,
    description: '',
    subagentType,
    provider: { plugin: 'llm-rules-agents', tier: 'user' },
    parentModel: 'opus',
    background: true,
    fork: false,
    workflow: { runId: 'wf_1', agentIndex: 1 },
})

const stepInput = (index: number, agentId = 'agent-1') => ({ turnId: 'turn-1', index, model: 'haiku', messageCount: 1, agentId })

const drain = async <Result>(stream: AsyncGenerator<unknown, Result>) => {
    while (true) {
        const piece = await stream.next()
        if (piece.done) return piece.value
    }
}

test('에이전트의 프롬프트를 도구 입력으로 바꾸고 결과 파일을 답으로 돌려준다', async ($, on) => {
    let argv: readonly string[] = []
    on('agent.spawn', () => ({ model: 'haiku', agentId: 'agent-1' }))
    on('process.run', () => ({ value: { stdout: `${WORK_DIR}\n`, stderr: '', exitCode: 0 } }) as never)
    on('process.spawn', async function* (_, e) {
        argv = e.argv
        yield { stream: 'stdout', text: '상태: ok' }
        return { value: { code: 0, signal: null } }
    })
    on('fs.write', () => ({ value: undefined }) as never)
    on('fs.read', (_, e) => ({ value: e.path.endsWith('meta.json') ? JSON.stringify(META) : '근거는 src/a.ts:1' }) as never)

    await $.agent.spawn(spawnInput('llm-rules-agents:opencode', 'read: /r/src\nread: /r/docs\nrule: frontend\n\n호출부를 찾는다') as never)
    const { toolUses } = await drain($.turn.step(stepInput(0) as never))
    expect(toolUses).toEqual([{ name: TOOL, input: { cli: 'opencode', task: '호출부를 찾는다', read: ['/r/src', '/r/docs'], rule: ['frontend'] } }])

    await $.tool.call({ tool: TOOL, agentId: 'agent-1', ...(toolUses[0]?.input as object) } as never)
    expect(argv.slice(2)).toEqual([
        ...['--task', `${WORK_DIR}/task.md`, '--out', `${WORK_DIR}/out`, '--title', 'llm-rules: 호출부를 찾는다'],
        ...['--read', '/r/src', '--read', '/r/docs', '--rule', 'frontend'],
    ])

    const { answer } = await drain($.turn.step(stepInput(1) as never))
    expect(answer).toMatch(/opencode 위임 결과/)
    expect(answer).toMatch(/근거는 src\/a\.ts:1/)
})

test('CLI 가 시작하지 못하면 사용법을 뺀 실패 이유를 답한다', async ($, on) => {
    on('agent.spawn', () => ({ model: 'haiku', agentId: 'agent-1' }))
    on('process.run', () => ({ value: { stdout: `${WORK_DIR}\n`, stderr: '', exitCode: 0 } }) as never)
    on('process.spawn', async function* () {
        yield { stream: 'stderr', text: '오류: --read 경로가 없습니다: /none\n\n사용법: bun agy.ts' }
        return { value: { code: 64, signal: null } }
    })
    on('fs.write', () => ({ value: undefined }) as never)
    on('fs.read', () => {
        throw new Error('ENOENT')
    })

    await $.agent.spawn(spawnInput('llm-rules-agents:agy', 'read: /none\n요약한다') as never)
    await $.tool.call({ tool: TOOL, agentId: 'agent-1', cli: 'agy', task: '요약한다', read: ['/none'] } as never)
    const { answer } = await drain($.turn.step(stepInput(1) as never))
    expect(answer).toMatch(/agy 위임 실패/)
    expect(answer).toMatch(/--read 경로가 없습니다/)
    expect(answer).not.toMatch(/사용법/)
})

test('이어서 실행하는 요청은 거부하고 다른 에이전트는 그대로 둔다', async ($, on) => {
    let forwarded = 0
    on('agent.spawn', () => ({ model: 'haiku', agentId: 'agent-2' }))
    on('turn.step', async function* (_, e) {
        forwarded += 1
        yield { kind: 'text', index: 0, text: 'claude' }
        return { turnId: e.turnId, index: e.index, answer: 'claude', toolUses: [], stopReason: 'end_turn', usage: null }
    })

    const resumed = await $.agent.spawn({ ...spawnInput('llm-rules-agents:agy', '이어서'), resume: { agentId: 'agent-1' } } as never)
    expect(resumed.deny).toMatch(/이어서 실행할 수 없습니다/)
    await $.agent.spawn(spawnInput('Explore', '찾는다') as never)
    expect((await drain($.turn.step(stepInput(0, 'agent-2') as never))).answer).toBe('claude')
    expect(forwarded).toBe(1)
})
