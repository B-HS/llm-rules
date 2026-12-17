import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'
import type { Job, Run } from '../types'

type Engine = EngineInterface
type Proc = { pid: number; startedAt: number; cmd: string }
type Live = { pid: number; startedAt: number; kind: Run['kind']; model: string; task: string }
type JobStart = Pick<Job, 'id' | 'kind' | 'title' | 'startedAt'> & { output?: string }
type EventTally = Pick<Run, 'tools' | 'steps' | 'cost' | 'tokens' | 'lastTool' | 'lastAt'>

const PANE = 'llm-rules-watch'
const TITLE = '작업 현황'
const POLL_MS = 3000
const KEEP = 40
const FULL_READ_MAX = 3_500_000
const TAIL_BYTES = 262_144
const JOB_TAIL_BYTES = 4000
const QUIET_MS = 60_000
const META_WAIT_MS = 30_000
const TEXT_LIMIT = 90
const LINE_LIMIT = 160
const MIN_ROWS = 12
const CARD_ROWS = 5
const RESULT_DIR_DEPTH = 8
const RESULT_FILE_CAP = 500
const PS_FIELDS = 3
const WRAPPERS = [
    { match: 'llm-rules-delegate/scripts/opencode.ts', kind: 'opencode' },
    { match: 'llm-rules-delegate/scripts/agy.ts', kind: 'agy' },
] as const
const MODEL_FILES: Record<Run['kind'], string> = { opencode: 'opencode.config.json', agy: 'agy.settings.json' }
const JOB_LABEL: Record<Job['kind'], string> = { shell: '명령', monitor: '감시', workflow: 'workflow' }
const JOB_STATUS: Record<Exclude<Job['status'], 'running'>, { label: string; color: 'success' | 'error' | 'subtle' }> = {
    ok: { label: '성공', color: 'success' },
    failed: { label: '실패', color: 'error' },
    stopped: { label: '멈춤', color: 'subtle' },
}
const NO_RUNS: Run[] = []
const NO_JOBS: Job[] = []

const runs = atom({ plugin: 'llm-rules-watch', key: 'runs' } as const, NO_RUNS, { shape: 'runs-1' })
const jobs = atom({ plugin: 'llm-rules-watch', key: 'jobs' } as const, NO_JOBS, { shape: 'jobs-1' })
const opened = atom({ plugin: 'llm-rules-watch', key: 'opened' } as const, false)

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const parseJson = (text: string): unknown => {
    try {
        return JSON.parse(text)
    } catch {
        return undefined
    }
}

const toNumber = (value: unknown) => {
    const number = Number(value ?? 0)
    return Number.isFinite(number) ? number : 0
}

const oneLine = (text: string, limit = TEXT_LIMIT) => text.replace(/\s+/g, ' ').trim().slice(0, limit)

const argOf = (cmd: string, flag: string) => cmd.match(new RegExp(`(?:^|\\s)${flag}\\s+(\\S+)`))?.[1]

const etimeMs = (etime: string) => {
    const [days, clock] = etime.includes('-') ? etime.split('-') : ['0', etime]
    const parts = (clock ?? '').split(':').map(Number)
    const [hours = 0, minutes = 0, seconds = 0] = [...Array<number>(Math.max(0, PS_FIELDS - parts.length)).fill(0), ...parts]
    return (((Number(days ?? 0) * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000
}

const listProcs = async ($: Engine, now: number): Promise<Proc[]> => {
    const { stdout } = await $.process.run(['ps', '-axo', 'pid=,etime=,command='])
    return stdout.split('\n').flatMap((line) => {
        const [, pid, etime, cmd] = line.trim().match(/^(\d+)\s+(\S+)\s+(.*)$/) ?? []
        return pid && etime && cmd ? [{ pid: Number(pid), startedAt: now - etimeMs(etime), cmd }] : []
    })
}

const findLive = (procs: Proc[]) =>
    new Map(
        procs.flatMap(({ pid, startedAt, cmd }): [string, Live][] => {
            const wrapper = WRAPPERS.find((candidate) => cmd.includes(candidate.match))
            const out = argOf(cmd, '--out')
            if (!wrapper || !out || !/^(\S*\/)?(bun|node)\s/.test(cmd)) return []
            if (cmd.includes('--dry-run') || cmd.includes('--check-config')) return []
            const task = argOf(cmd, '--task')?.split('/').pop() ?? ''
            return [[out, { pid, startedAt, kind: wrapper.kind, model: argOf(cmd, '--model') ?? '', task }]]
        }),
    )

const describeTool = (part: Record<string, unknown>) => {
    const state = isRecord(part.state) ? part.state : {}
    const input = isRecord(state.input) ? state.input : {}
    const target = input.command ?? input.filePath ?? input.path ?? input.pattern ?? ''
    return `${typeof part.tool === 'string' ? part.tool : '?'} ${oneLine(String(target))}`.trim()
}

const tallyEvent = (tally: EventTally, line: string): EventTally => {
    const event = line.startsWith('{') ? parseJson(line) : undefined
    if (!isRecord(event)) return tally
    const lastAt = typeof event.timestamp === 'number' ? Math.max(tally.lastAt, event.timestamp) : tally.lastAt
    const part = isRecord(event.part) ? event.part : undefined
    if (!part) return { ...tally, lastAt }
    if (event.type === 'tool_use') return { ...tally, lastAt, tools: tally.tools + 1, lastTool: describeTool(part) }
    if (event.type === 'step_finish') {
        const tokens = isRecord(part.tokens) ? part.tokens : {}
        const used = toNumber(tokens.input) + toNumber(tokens.output) + toNumber(tokens.reasoning)
        return { ...tally, lastAt, steps: tally.steps + 1, cost: tally.cost + toNumber(part.cost), tokens: tally.tokens + used }
    }
    if (event.type === 'text' && typeof part.text === 'string') return { ...tally, lastAt, lastTool: `글 ${oneLine(part.text)}` }
    return { ...tally, lastAt }
}

const readEvents = async ($: Engine, run: Run): Promise<Run> => {
    const file = `${run.out}/events.jsonl`
    if (!(await $.fs.exists(file))) return run
    const { size } = await $.fs.stat(file)
    if (size === run.eventsSize) return run
    const isWhole = size <= FULL_READ_MAX
    const offset = isWhole ? 0 : size - TAIL_BYTES
    const text = await $.fs.read(file, { offset, length: size - offset })
    const start: EventTally = { tools: 0, steps: 0, cost: 0, tokens: 0, lastTool: run.lastTool, lastAt: run.lastAt }
    const tally = text.split('\n').reduce(tallyEvent, start)
    if (isWhole) return { ...run, ...tally, eventsSize: size }
    return { ...run, eventsSize: size, lastTool: tally.lastTool, lastAt: tally.lastAt }
}

const readModel = async ($: Engine, run: Run): Promise<Run> => {
    const file = `${run.out}/${MODEL_FILES[run.kind]}`
    if (run.model || !(await $.fs.exists(file))) return run
    const config = parseJson(await $.fs.read(file))
    return isRecord(config) && typeof config.model === 'string' ? { ...run, model: config.model } : run
}

const countFiles = async ($: Engine, dir: string, depth = 0): Promise<number> => {
    if (depth > RESULT_DIR_DEPTH || !(await $.fs.exists(dir))) return 0
    let count = 0
    for (const entry of await $.fs.list(dir)) {
        if (entry.kind === 'file') count += 1
        else if (entry.kind === 'dir') count += await countFiles($, `${dir}/${entry.name}`, depth + 1)
        if (count > RESULT_FILE_CAP) break
    }
    return count
}

const readMeta = async ($: Engine, run: Run, now: number): Promise<Run> => {
    const file = `${run.out}/meta.json`
    if (!(await $.fs.exists(file))) return now - run.endedAt > META_WAIT_MS ? { ...run, status: 'failed', metaStatus: 'meta 없음' } : run
    const meta = parseJson(await $.fs.read(file))
    if (!isRecord(meta)) return run
    const exitCode = typeof meta.exit_code === 'number' ? meta.exit_code : null
    const metaStatus = typeof meta.status === 'string' ? meta.status : ''
    const isOk = metaStatus ? metaStatus === 'ok' : exitCode === 0
    const duration = toNumber(meta.duration_ms)
    const endedAt = duration > 0 ? run.startedAt + duration : run.endedAt
    return { ...run, status: isOk ? 'ok' : 'failed', exitCode, metaStatus, endedAt }
}

const createRun = (out: string, live: Live): Run => ({
    out,
    name: out.split('/').pop()?.replace(/^out-/, '') ?? out,
    kind: live.kind,
    model: live.model,
    task: live.task,
    pid: live.pid,
    startedAt: live.startedAt,
    status: 'running',
    endedAt: 0,
    exitCode: null,
    metaStatus: '',
    eventsSize: 0,
    tools: 0,
    steps: 0,
    cost: 0,
    tokens: 0,
    lastTool: '',
    lastAt: 0,
    resultFiles: 0,
})

const refreshRun = async ($: Engine, run: Run, isLive: boolean, now: number): Promise<Run> => {
    if (run.status === 'ok' || run.status === 'failed') return run
    try {
        const withEvents = await readModel($, await readEvents($, run))
        const counted = { ...withEvents, resultFiles: await countFiles($, `${run.out}/result`) }
        if (isLive) return counted
        const finishing: Run = counted.status === 'running' ? { ...counted, status: 'finishing', endedAt: now } : counted
        return await readMeta($, finishing, now)
    } catch {
        return run
    }
}

const track = async ($: Engine, job: JobStart) => {
    if (!/^[\w-]+$/.test(job.id)) return
    const started: Job = { ...job, output: job.output ?? '', status: 'running', endedAt: 0, exitCode: null, lastLine: '' }
    await update($, jobs, (list) => [...list.filter((entry) => entry.id !== job.id), started].slice(-KEEP))
}

const findOutput = async ($: Engine, id: string) => {
    const found = await $.process.run(['sh', '-c', `ls -t /private/tmp/claude-*/*/*/tasks/${id}.output 2>/dev/null | head -1`])
    return found.stdout.trim()
}

const readJob = async ($: Engine, job: Job, now: number): Promise<Job> => {
    const output = job.output !== '' ? job.output : await findOutput($, job.id)
    if (!output) return job
    if (!(await $.fs.exists(output))) return { ...job, output }
    const { size } = await $.fs.stat(output)
    const offset = Math.max(0, size - JOB_TAIL_BYTES)
    const text = size > 0 ? await $.fs.read(output, { offset, length: size - offset }) : ''
    if (job.kind === 'workflow') {
        return /"totalToolCalls":\s*\d+\s*\}\s*$/.test(text) ? { ...job, output, status: 'ok', endedAt: now } : { ...job, output }
    }
    const exit = text.match(/\[exited with code (-?\d+)\]\s*$/)
    const lines = text
        .replace(/\[exited with code -?\d+\]\s*$/, '')
        .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '')
        .split(/[\r\n]+/)
        .map((line) => line.trim())
        .filter(Boolean)
    const lastLine = (lines.at(-1) ?? '').slice(0, LINE_LIMIT)
    if (!exit) return { ...job, output, lastLine }
    const exitCode = Number(exit[1])
    return { ...job, output, lastLine, exitCode, status: exitCode === 0 ? 'ok' : 'failed', endedAt: now }
}

const pollJobs = async ($: Engine, now: number) => {
    const running = (await read($, jobs)).filter((job) => job.status === 'running')
    const refreshed = await Promise.all(running.map((job) => readJob($, job, now).catch(() => job)))
    const byId = new Map(refreshed.map((job) => [job.id, job]))
    if (byId.size > 0) await update($, jobs, (list) => list.map((job) => (job.status === 'running' ? (byId.get(job.id) ?? job) : job)))
    return read($, jobs)
}

const poll = async ($: Engine) => {
    const now = Date.now()
    const live = findLive(await listProcs($, now))
    const jobList = await pollJobs($, now)
    const before = await read($, runs)
    const added = [...live]
        .filter(([out, entry]) => !before.some((run) => run.out === out && run.pid === entry.pid))
        .map(([out, entry]) => createRun(out, entry))
    const merged = [...before.filter((run) => !added.some((entry) => entry.out === run.out)), ...added]
    const kept = (await Promise.all(merged.map((run) => refreshRun($, run, live.has(run.out), now)))).slice(-KEEP)
    await update($, runs, () => kept)

    const runningCount = kept.filter((run) => run.status === 'running').length
    const jobCount = jobList.filter((job) => job.status === 'running').length
    const status = [runningCount > 0 ? `위임 ${runningCount}개` : '', jobCount > 0 ? `백그라운드 ${jobCount}개` : ''].filter(Boolean)
    await $.ui.status(status.length > 0 ? `${status.join(', ')} 실행 중` : undefined)

    if ((live.size > 0 || jobCount > 0) && !(await read($, opened))) {
        await update($, opened, () => true)
        void $.ui.open({ id: PANE, title: TITLE })
    }
}

const clockText = (ms: number) => {
    const total = Math.max(0, Math.round(ms / 1000))
    const hours = Math.floor(total / 3600)
    const minutes = Math.floor((total % 3600) / 60)
    const seconds = String(total % 60).padStart(2, '0')
    return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`
}

const agoText = (ms: number) => {
    const seconds = Math.max(0, Math.round(ms / 1000))
    if (seconds < 60) return `${seconds}초 전`
    if (seconds < 3600) return `${Math.floor(seconds / 60)}분 전`
    return `${Math.floor(seconds / 3600)}시간 전`
}

const shortModel = (model: string) => model.split('/').pop() ?? model

const tagOf = (out: string) => out.split('/').at(-2) ?? ''

export const register: Register = (on) => {
    on('session.start', async ($, e, next) => {
        await $.command.register({ name: PANE, description: 'opencode · agy 위임 실행과 백그라운드 작업을 창으로 지켜본다' })
        $.clock.every(POLL_MS, () => poll($))
        return next(e)
    })

    on('command.run', { command: PANE }, async ($) => {
        await update($, opened, () => true)
        await $.ui.open({ id: PANE, title: TITLE })
        await poll($)
        return { text: '작업 현황 창을 열었어요.' }
    })

    on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
        const startedAt = Date.now()
        const ran = await next(e)
        if (ran.deny === undefined && ran.isError !== true && ran.result.backgroundTaskId) {
            const { backgroundTaskId: id, backgroundOutputPath: output } = ran.result
            const title = e.description ?? oneLine(e.command, 120)
            await track($, { id, kind: 'shell', title, startedAt, output }).catch(() => undefined)
        }
        return ran
    })

    on('tool.call', { tool: 'Monitor' }, async ($, e, next) => {
        const startedAt = Date.now()
        const ran = await next(e)
        if (ran.deny === undefined && ran.isError !== true) {
            await track($, { id: ran.result.taskId, kind: 'monitor', title: e.description, startedAt }).catch(() => undefined)
        }
        return ran
    })

    on('tool.call', { tool: 'Workflow' }, async ($, e, next) => {
        const startedAt = Date.now()
        const ran = await next(e)
        if (ran.deny === undefined && ran.isError !== true && !ran.result.error) {
            const title = ran.result.summary ?? ran.result.workflowName ?? 'workflow'
            await track($, { id: ran.result.taskId, kind: 'workflow', title, startedAt }).catch(() => undefined)
        }
        return ran
    })

    on('tool.call', { tool: 'TaskStop' }, async ($, e, next) => {
        const ran = await next(e)
        const id = e.task_id ?? e.shell_id
        if (ran.deny === undefined && ran.isError !== true && id) {
            const endedAt = Date.now()
            const stop = (job: Job): Job => (job.id === id && job.status === 'running' ? { ...job, status: 'stopped', endedAt } : job)
            await update($, jobs, (list) => list.map(stop)).catch(() => undefined)
        }
        return ran
    })

    on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
        const { Box, Text } = $.ui.resolve(e)
        const now = Date.now()
        const runList = await read($, runs)
        const jobList = await read($, jobs)
        const paneRows = Math.max(MIN_ROWS, e.props.scroll.bodyRows)
        const belowRows = Math.floor(paneRows / 2)
        const aboveRows = paneRows - belowRows

        const running = runList.filter((run) => run.status === 'running' || run.status === 'finishing')
        const done = runList.filter((run) => run.status === 'ok' || run.status === 'failed').reverse()
        const okCount = done.filter((run) => run.status === 'ok').length
        const failCount = done.length - okCount
        const totalCost = runList.reduce((sum, run) => sum + run.cost, 0)
        const cardRoom = Math.max(1, Math.floor((aboveRows - (running.length > 1 ? 3 : 2)) / CARD_ROWS))
        const cards = running.slice(0, cardRoom)
        const doneRoom = Math.max(0, aboveRows - 3 - (cards.length > 0 ? 1 + cards.length * CARD_ROWS : 0))
        const doneShown = done.slice(0, doneRoom)

        const jobLive = jobList.filter((job) => job.status === 'running')
        const jobDone = [...jobList.filter((job) => job.status !== 'running')].sort((a, b) => b.endedAt - a.endedAt)
        const jobRoom = Math.max(0, Math.floor((belowRows - 3) / 2))
        const jobShown = jobRoom > 0 ? jobLive.slice(-jobRoom) : []
        const endedRoom = Math.max(0, belowRows - 4 - jobShown.length * 2)
        const jobEnded = jobDone.slice(0, endedRoom)

        return (
            <Box flexDirection='column' paddingX={1} height={paneRows}>
                <Box flexDirection='column' height={aboveRows}>
                    <Box flexDirection='row' justifyContent='space-between'>
                        <Text wrap='truncate-end'>
                            <Text bold>위임 실행</Text>
                            {'  '}
                            <Text color={running.length > 0 ? 'warning' : 'subtle'}>실행 중 {running.length}</Text>
                            {'  '}
                            <Text color='success'>성공 {okCount}</Text>
                            {'  '}
                            <Text color={failCount > 0 ? 'error' : 'subtle'}>실패 {failCount}</Text>
                        </Text>
                        {totalCost > 0 && <Text dimColor>${totalCost.toFixed(2)}</Text>}
                    </Box>

                    {runList.length === 0 && (
                        <Box marginTop={1}>
                            <Text dimColor wrap='wrap'>
                                아직 본 실행이 없어요. llm-rules-delegate 의 opencode · agy 실행이 시작되면 여기에 나와요.
                            </Text>
                        </Box>
                    )}

                    {cards.length > 0 && (
                        <Box flexDirection='column' marginTop={1}>
                            {cards.map((run) => {
                                const isQuiet = run.lastAt > 0 && now - run.lastAt > QUIET_MS
                                const detail = [
                                    run.kind,
                                    run.model ? shortModel(run.model) : '',
                                    run.kind === 'opencode' ? `도구 ${run.tools} · 단계 ${run.steps}` : '',
                                    run.cost > 0 ? `$${run.cost.toFixed(3)}` : '',
                                    run.resultFiles > 0 ? `결과 ${run.resultFiles}` : '',
                                ]
                                    .filter(Boolean)
                                    .join(' · ')
                                return (
                                    <Box
                                        key={run.out}
                                        flexDirection='column'
                                        borderStyle='round'
                                        borderColor={isQuiet ? 'warning' : 'subtle'}
                                        paddingX={1}>
                                        <Box flexDirection='row' justifyContent='space-between'>
                                            <Text wrap='truncate-end'>
                                                <Text bold>{run.name}</Text>
                                                {tagOf(run.out) && <Text dimColor> {tagOf(run.out)}</Text>}
                                            </Text>
                                            <Text color='claude'>{clockText(now - run.startedAt)}</Text>
                                        </Box>
                                        <Text dimColor wrap='truncate-end'>
                                            {detail}
                                        </Text>
                                        <Text color={isQuiet ? 'warning' : 'subtle'} wrap='truncate-end'>
                                            {run.status === 'finishing' ? '마무리 중 (meta.json 기다림)' : `최근: ${run.lastTool || '시작하는 중'}`}
                                            {run.lastAt > 0 && <Text dimColor> · {agoText(now - run.lastAt)}</Text>}
                                        </Text>
                                    </Box>
                                )
                            })}
                            {running.length > cards.length && <Text dimColor>그 밖에 {running.length - cards.length}개 실행 중</Text>}
                        </Box>
                    )}

                    {doneShown.length > 0 && (
                        <Box flexDirection='column' marginTop={1}>
                            <Text dimColor>끝남</Text>
                            {doneShown.map((run) => {
                                const isOk = run.status === 'ok'
                                const took = (run.endedAt > 0 ? run.endedAt : now) - run.startedAt
                                return (
                                    <Box key={run.out} flexDirection='row' justifyContent='space-between'>
                                        <Text wrap='truncate-end'>
                                            <Text color={isOk ? 'success' : 'error'}>{isOk ? '성공' : '실패'}</Text> {run.name}
                                            {tagOf(run.out) && <Text dimColor> {tagOf(run.out)}</Text>}
                                            {!isOk && (
                                                <Text color='error'>
                                                    {' '}
                                                    {run.metaStatus || 'failed'}
                                                    {run.exitCode !== null ? ` (${run.exitCode})` : ''}
                                                </Text>
                                            )}
                                        </Text>
                                        <Text dimColor>
                                            {run.resultFiles > 0 ? `결과 ${run.resultFiles} · ` : ''}
                                            {clockText(took)}
                                        </Text>
                                    </Box>
                                )
                            })}
                        </Box>
                    )}
                </Box>

                <Box flexDirection='column' height={belowRows}>
                    <Box marginTop={1}>
                        <Text wrap='truncate-end'>
                            <Text bold>백그라운드</Text>
                            {'  '}
                            <Text color={jobLive.length > 0 ? 'warning' : 'subtle'}>실행 중 {jobLive.length}</Text>
                        </Text>
                    </Box>

                    {jobList.length === 0 && (
                        <Text dimColor wrap='truncate-end'>
                            지금 도는 작업이 없어요.
                        </Text>
                    )}

                    {jobShown.map((job) => (
                        <Box key={job.id} flexDirection='column'>
                            <Box flexDirection='row' justifyContent='space-between'>
                                <Text wrap='truncate-end'>
                                    {job.title}
                                    <Text dimColor> {JOB_LABEL[job.kind]}</Text>
                                </Text>
                                <Text color='claude'>{clockText(now - job.startedAt)}</Text>
                            </Box>
                            <Text dimColor wrap='truncate-end'>
                                {'  '}최근 출력: {job.lastLine || '아직 없음'}
                            </Text>
                        </Box>
                    ))}

                    {jobEnded.length > 0 && (
                        <Box flexDirection='column'>
                            <Text dimColor>끝남</Text>
                            {jobEnded.map((job) => {
                                const shown = job.status === 'running' ? JOB_STATUS.stopped : JOB_STATUS[job.status]
                                const result = job.status === 'failed' ? `코드 ${job.exitCode ?? '?'} · ` : ''
                                return (
                                    <Box key={job.id} flexDirection='row' justifyContent='space-between'>
                                        <Text wrap='truncate-end'>
                                            <Text color={shown.color}>{shown.label}</Text> {job.title}
                                            <Text dimColor> {JOB_LABEL[job.kind]}</Text>
                                        </Text>
                                        <Text dimColor>
                                            {result}
                                            {clockText(job.endedAt - job.startedAt)}
                                        </Text>
                                    </Box>
                                )
                            })}
                        </Box>
                    )}
                </Box>
            </Box>
        )
    })
}
