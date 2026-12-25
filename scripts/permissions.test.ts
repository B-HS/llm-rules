import { join, resolve } from 'node:path'
import { describe, expect, test } from 'bun:test'

const DOCS_DIR = resolve(import.meta.dir, '..', 'docs')
const DECISION_ORDER = ['deny', 'ask', 'allow'] as const
const PUSH_CASES = {
    allow: ['git push', 'git push origin main', 'git push -u origin feature/x', 'git push origin main --follow-tags', 'git commit -m "docs: git push --force 금지"'],
    ask: [
        'git push origin --delete feature/x',
        'git push -d origin feature/x',
        'git push origin -d feature/x',
        'git push origin feature/x -d',
        'git push --prune origin',
    ],
    deny: [
        'git push --force origin main',
        'git push origin main --force',
        'git push origin feature/x -f',
        'git push -uf origin main',
        'git push origin -uf main',
        'git push origin +main',
        'git push --force-with-lease=main origin main',
        'git push --mirror origin',
        'git push --prune --force origin',
    ],
} as const

type Decision = (typeof DECISION_ORDER)[number]
type ClaudeSettings = { permissions: Record<Decision, string[]> }
type OpenCodeConfig = { permissions: { action: string; resource: string; effect: Decision }[] }

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const matchesWildcard = (pattern: string, command: string) => new RegExp(`^${pattern.split('*').map(escapeRegExp).join('[\\s\\S]*')}$`).test(command)

const matchesClaudeRule = (rule: string, command: string) => {
    const pattern = /^Bash\((.*)\)$/.exec(rule)?.[1].replace(/:\*$/, ' *')
    if (pattern === undefined) return false
    const isBarePrefix = pattern.indexOf('*') === pattern.length - 1 && pattern.endsWith(' *')
    return matchesWildcard(pattern, command) || (isBarePrefix && command === pattern.slice(0, -2))
}

const matchesOpenCodeRule = (resource: string, command: string) =>
    matchesWildcard(resource, command) || (resource.endsWith(' *') && matchesWildcard(resource.slice(0, -2), command))

const readClaudeSettings = async (): Promise<ClaudeSettings> => Bun.file(join(DOCS_DIR, 'claudecode', 'assets', 'settings.json')).json()

const readOpenCodeConfig = async (): Promise<OpenCodeConfig> => Bun.file(join(DOCS_DIR, 'opencode', 'assets', 'opencode.json')).json()

describe('push 권한 규칙', () => {
    test('Claude Code 는 일반 push 만 바로 허용하고 force push 를 위치와 관계없이 거부한다', async () => {
        const { permissions } = await readClaudeSettings()
        const decide = (command: string) => DECISION_ORDER.find((decision) => permissions[decision].some((rule) => matchesClaudeRule(rule, command)))
        for (const decision of DECISION_ORDER)
            for (const command of PUSH_CASES[decision]) expect(`${command} ${decide(command)}`).toBe(`${command} ${decision}`)
    })

    test('OpenCode 는 마지막에 맞은 규칙으로 같은 판정을 낸다', async () => {
        const shellRules = (await readOpenCodeConfig()).permissions.filter(({ action }) => action === 'shell')
        const decide = (command: string) => shellRules.findLast(({ resource }) => matchesOpenCodeRule(resource, command))?.effect ?? 'allow'
        for (const decision of DECISION_ORDER)
            for (const command of PUSH_CASES[decision]) expect(`${command} ${decide(command)}`).toBe(`${command} ${decision}`)
    })
})

describe('서브에이전트 권한 규칙', () => {
    test('Claude Code 는 Agent 도구를 거부하고 Workflow 도구는 막지 않는다', async () => {
        const { deny } = (await readClaudeSettings()).permissions
        expect(deny).toContain('Agent')
        expect(deny.some((rule) => rule.startsWith('Workflow'))).toBe(false)
    })
})

describe('환경 파일 권한 규칙', () => {
    test('Claude Code 의 .env.example 예외는 모든 .env 거부 규칙 뒤에 온다', async () => {
        const { deny } = (await readClaudeSettings()).permissions
        for (const tool of ['Read', 'Edit']) {
            const exceptionIndex = deny.indexOf(`${tool}(!.env.example)`)
            const lastDenyIndex = deny.findLastIndex((rule) => rule.startsWith(`${tool}(./`) && rule.includes('.env'))
            expect(exceptionIndex).toBeGreaterThan(lastDenyIndex)
        }
    })
})
