export type Run = {
    out: string
    name: string
    kind: 'opencode' | 'agy'
    model: string
    task: string
    pid: number
    startedAt: number
    status: 'running' | 'finishing' | 'ok' | 'failed'
    endedAt: number
    exitCode: number | null
    metaStatus: string
    eventsSize: number
    tools: number
    steps: number
    cost: number
    tokens: number
    lastTool: string
    lastAt: number
    resultFiles: number
}

export type Job = {
    id: string
    kind: 'shell' | 'monitor' | 'workflow'
    title: string
    startedAt: number
    endedAt: number
    status: 'running' | 'ok' | 'failed' | 'stopped'
    exitCode: number | null
    output: string
    lastLine: string
}

declare module 'claude-code' {
    interface PluginState {
        'llm-rules-watch': { runs: Shaped<Run[]>; jobs: Shaped<Job[]>; opened: boolean }
    }
}
