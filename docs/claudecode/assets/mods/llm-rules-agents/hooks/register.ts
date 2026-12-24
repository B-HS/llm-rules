import type { EngineInterface, Register } from 'claude-code'

type Cli = 'opencode' | 'agy'
type Delegate = { cli: Cli; input: Record<string, unknown>; mismatches: number; hasAnswered: boolean }
type RunReport = { result: string; deny?: undefined } | { deny: string; result?: undefined }

const CLIS: Cli[] = ['opencode', 'agy']
const PLUGIN = 'llm-rules-agents'
const TOOL = 'mcp__llm-rules-agents__delegate'
const SCRIPTS_PATH = '../llm-rules-delegate/scripts'
const LOCK_ENV = 'LLM_RULES_DELEGATE_OK'
const WORK_DIR_TEMPLATE = '/private/tmp/llm-rules-delegate.XXXXXXXX'
const HEADER_PATTERN = /^(read|rule|model|variant|effort|timeout-min):\s*(\S.*)$/
const LIST_KEYS = ['read', 'rule'] as const
const VALUE_KEYS = ['model', 'variant', 'effort', 'timeout-min'] as const
const FINISHING_MODEL = 'haiku'
const TITLE_CHARS = 60
const LOG_TAIL_CHARS = 4000
const USAGE_MARK = '\n\n사용법:'
const MAX_RESULT_CHARS = 60_000
const MAX_LISTED_CHANGES = 5
const MAX_INPUT_MISMATCHES = 2

const TOOL_DESCRIPTION = [
    '외부 모델 CLI(opencode 또는 agy)에 읽기 전용 검색이나 문서 · 코드 초안을 맡기고 결과 파일의 내용을 돌려받는다.',
    '사용자가 opencode · agy · 외부 모델에 맡기라고 요청했을 때만 쓴다. read 경로의 내용과 llm-rules 규칙이 그 모델 제공자로 전송된다.',
].join(' ')

const INPUT_SCHEMA = {
    type: 'object',
    properties: {
        cli: { type: 'string', enum: CLIS, description: '실행할 CLI' },
        task: { type: 'string', description: '모델에게 줄 작업 지시 전문' },
        read: { type: 'array', items: { type: 'string' }, description: '모델이 읽을 파일이나 폴더의 절대 경로' },
        rule: { type: 'array', items: { type: 'string' }, description: '경로와 관계없이 더할 llm-rules 도메인 규칙 이름' },
        model: { type: 'string', description: '기본값 대신 쓸 모델' },
        variant: { type: 'string', description: 'opencode 모델 변형' },
        effort: { type: 'string', description: 'agy effort 단계' },
        'timeout-min': { type: 'string', description: '제한 시간(분)' },
    },
    required: ['cli', 'task'],
}

const delegates = new Map<string, Delegate>()
const outcomes = new Map<string, string>()
const startingSpawns = new Set<Promise<unknown>>()

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const toStrings = (value: unknown) => (Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [])

const parseJson = (text: string): unknown => {
    try {
        return JSON.parse(text)
    } catch {
        return undefined
    }
}

const agentDescription = (cli: Cli) =>
    [
        `${cli} 에 읽기 전용 검색이나 문서 · 코드 초안을 맡긴다. 사용자가 ${cli} 를 쓰라고 요청했을 때만 고른다.`,
        '프롬프트는 read: <절대 경로> 줄(여러 줄 가능)로 시작하고 그 아래에 작업을 적는다.',
        '저장소를 고치거나 빌드 · 테스트를 실행하지는 못한다.',
    ].join(' ')

const agentPrompt = (cli: Cli) =>
    [
        `너는 작업을 외부 CLI ${cli} 에 전달하는 연결 에이전트다. 작업을 직접 수행하거나 판단하지 않는다.`,
        '',
        `- 가장 먼저 ${TOOL} 을 한 번 부른다. 입력은 프롬프트에 있는 JSON 을 글자 하나 고치지 않고 그대로 쓴다.`,
        '- 입력이 다르다는 오류를 받으면 JSON 을 다시 그대로 옮겨 한 번 더 부른다.',
        '- 구조화된 출력을 요청받으면 도구 결과에 있는 값만 옮긴다. 위임이 실패했으면 실패했다고 적고 값을 지어내지 않는다.',
    ].join('\n')

const requestPrompt = (input: Record<string, unknown>) =>
    [`아래 JSON 을 그대로 입력으로 넣어 ${TOOL} 을 부른다.`, '', '```json', JSON.stringify(input, null, 2), '```'].join('\n')

const isSameInput = (expected: Record<string, unknown>, actual: Record<string, unknown>) =>
    Object.keys(INPUT_SCHEMA.properties).every((key) => {
        const [left, right] = [expected[key], actual[key]].map((value) => (typeof value === 'string' ? value.trim() : (value ?? [])))
        return JSON.stringify(left) === JSON.stringify(right)
    })

const parsePrompt = (cli: Cli, prompt: string): Record<string, unknown> => {
    const lines = prompt.trim().split('\n')
    const firstTaskLine = lines.findIndex((line) => !HEADER_PATTERN.test(line))
    const headerEnd = firstTaskLine === -1 ? lines.length : firstTaskLine
    const header = lines.slice(0, headerEnd).flatMap((line) => {
        const [, key, value] = HEADER_PATTERN.exec(line) ?? []
        return key && value ? [{ key, value: value.trim() }] : []
    })
    const valuesOf = (key: string) => header.filter((entry) => entry.key === key).map((entry) => entry.value)
    const lists = LIST_KEYS.flatMap((key) => (valuesOf(key).length > 0 ? [[key, valuesOf(key)] as const] : []))
    const values = VALUE_KEYS.flatMap((key) =>
        valuesOf(key)
            .slice(-1)
            .map((value) => [key, value] as const),
    )
    return { cli, task: lines.slice(headerEnd).join('\n').trim(), ...Object.fromEntries([...lists, ...values]) }
}

const toFlags = (input: Record<string, unknown>) => [
    ...LIST_KEYS.flatMap((key) => toStrings(input[key]).flatMap((value) => [`--${key}`, value])),
    ...VALUE_KEYS.flatMap((key) => {
        const value = input[key]
        return typeof value === 'string' && value ? [`--${key}`, value] : []
    }),
]

const readText = async ($: EngineInterface, path: string) => {
    try {
        return await $.fs.read(path)
    } catch {
        return undefined
    }
}

const readReport = async ($: EngineInterface, cli: Cli, out: string, exitCode: number | null, log: string): Promise<RunReport> => {
    const meta = parseJson((await readText($, `${out}/meta.json`)) ?? '')
    if (!isRecord(meta)) return { deny: `${cli} 를 실행하지 못했습니다(종료 코드 ${exitCode ?? '없음'}).\n${log}` }
    const checks = isRecord(meta.checks) ? meta.checks : {}
    const result = isRecord(checks.result_nonempty) ? checks.result_nonempty : {}
    const outside = isRecord(checks.outside_changes) ? checks.outside_changes : {}
    const files = toStrings(result.files)
    if (meta.cli_ok !== true || result.ok !== true) {
        const reason = meta.timed_out === true ? '제한 시간을 넘겼습니다' : meta.cli_ok === true ? '결과 파일이 비어 있습니다' : 'CLI 가 실패했습니다'
        return { deny: `${cli} 위임이 끝나지 못했습니다: ${reason}. 실행 기록: ${out}\n${log}` }
    }
    const changes = toStrings(outside.items)
    const listedChanges = changes.slice(0, MAX_LISTED_CHANGES).join(', ')
    const sections = await Promise.all(
        files.map(async (file) => `## ${file}\n\n${(await readText($, `${out}/result/${file}`)) ?? '파일을 읽지 못했습니다.'}`),
    )
    const body = sections.join('\n\n')
    const text = [
        `[${cli} 위임 결과] 모델 ${String(meta.model)}, ${Math.round(Number(meta.duration_ms) / 1000)}초, 파일 ${files.length}개`,
        `결과 폴더: ${out}/result`,
        ...(changes.length > 0
            ? [
                  `주의: 실행하는 동안 저장소나 읽기 경로에서 ${String(outside.count)}건이 바뀌었습니다. 다른 작업의 변경인지 확인합니다: ${listedChanges}`,
              ]
            : []),
        '',
        body.slice(0, MAX_RESULT_CHARS),
        ...(body.length > MAX_RESULT_CHARS ? ['', `내용이 길어 앞 ${MAX_RESULT_CHARS}자만 적었습니다. 전체는 결과 폴더에 있습니다.`] : []),
    ].join('\n')
    return { result: text }
}

const runDelegate = async ($: EngineInterface, input: Record<string, unknown>): Promise<RunReport> => {
    const cli = CLIS.find((candidate) => candidate === input.cli)
    const task = typeof input.task === 'string' ? input.task.trim() : ''
    if (!cli) return { deny: `cli 는 ${CLIS.join(' · ')} 중 하나여야 합니다.` }
    if (!task) return { deny: '작업 내용이 없습니다. read · rule 같은 줄 아래에 작업을 적습니다.' }

    const made = await $.process.run(['mktemp', '-d', WORK_DIR_TEMPLATE])
    const workDir = made.stdout.trim()
    if (made.exitCode !== 0 || !workDir) return { deny: `작업 폴더를 만들지 못했습니다: ${made.stderr.trim()}` }

    const taskFile = `${workDir}/task.md`
    const out = `${workDir}/out`
    await $.fs.write(taskFile, task)
    const title = `llm-rules: ${(task.split('\n')[0] ?? '').slice(0, TITLE_CHARS)}`
    const script = `${$.plugin.root}/${SCRIPTS_PATH}/${cli}.ts`
    const child = $.process.spawn({
        argv: ['bun', script, '--task', taskFile, '--out', out, '--title', title, ...toFlags(input)],
        env: { [LOCK_ENV]: '1' },
    })
    let log = ''
    for await (const { text } of child) log = `${log}${text}`.slice(-LOG_TAIL_CHARS)
    const { code } = await child.result
    return readReport($, cli, out, code, (log.split(USAGE_MARK)[0] ?? '').trim())
}

export const register: Register = (on) => {
    on('session.start', async ($, e, next) => {
        await $.tool.register({
            name: 'delegate',
            description: TOOL_DESCRIPTION,
            inputSchema: INPUT_SCHEMA,
            isConcurrencySafe: true,
            title: '외부 모델 위임',
        })
        for (const cli of CLIS) {
            await $.agent.register({
                name: cli,
                description: agentDescription(cli),
                prompt: agentPrompt(cli),
                tools: [TOOL],
                model: FINISHING_MODEL,
            })
        }
        return next(e)
    })

    on('agent.spawn', async ($, e, next) => {
        const cli = CLIS.find((candidate) => e.subagentType === `${PLUGIN}:${candidate}`)
        if (!cli) return next(e)
        if (e.resume) return { deny: `${cli} 에이전트는 이어서 실행할 수 없습니다. 앞 결과를 작업에 적어 새로 시작합니다.` }
        const input = parsePrompt(cli, e.prompt)
        const spawning = next({ ...e, prompt: requestPrompt(input) }).then((started) => {
            if (started.agentId !== undefined) delegates.set(started.agentId, { cli, input, mismatches: 0, hasAnswered: false })
            return started
        })
        startingSpawns.add(spawning)
        try {
            return await spawning
        } finally {
            startingSpawns.delete(spawning)
        }
    })

    on('turn.step', async function* ($, e, next) {
        if (e.agentId === undefined) return yield* next(e)
        await Promise.allSettled(startingSpawns)
        const delegate = delegates.get(e.agentId)
        const answer = outcomes.get(e.agentId)
        if (!delegate || delegate.hasAnswered || answer === undefined) return yield* next(e)
        const { turnId, index } = e
        delegates.set(e.agentId, { ...delegate, hasAnswered: true })
        yield { kind: 'text', index: 0, text: answer }
        yield { kind: 'stop', stopReason: 'end_turn', usage: null }
        return { turnId, index, answer, toolUses: [], stopReason: 'end_turn', usage: null }
    })

    on('tool.call', { tool: 'mcp__llm-rules-agents__delegate' }, async ($, e, next) => {
        const delegate = e.agentId === undefined ? undefined : delegates.get(e.agentId)
        if (e.agentId === undefined || !delegate) return next(e)
        if (!isSameInput(delegate.input, { ...e })) {
            const mismatches = delegate.mismatches + 1
            delegates.set(e.agentId, { ...delegate, mismatches })
            const deny = '받은 작업과 다른 입력이라 실행하지 않았습니다. 프롬프트의 JSON 을 그대로 넣습니다.'
            if (mismatches >= MAX_INPUT_MISMATCHES) outcomes.set(e.agentId, `[${delegate.cli} 위임 실패] ${deny}`)
            return { deny }
        }
        const ran = await next(e)
        const text = ran.deny ?? ran.text ?? String(ran.result)
        const isFailed = ran.deny !== undefined || ran.isError === true
        outcomes.set(e.agentId, isFailed ? `[${delegate.cli} 위임 실패] ${text}` : text)
        return ran
    })

    on('tool.run', { tool: 'mcp__llm-rules-agents__delegate' }, async ($, e) => runDelegate($, { ...e }))

    on('turn.complete', async ($, e, next) => {
        if (e.agentId !== undefined) {
            delegates.delete(e.agentId)
            outcomes.delete(e.agentId)
        }
        return next(e)
    })
}
