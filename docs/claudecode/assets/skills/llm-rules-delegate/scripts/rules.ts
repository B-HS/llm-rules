import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fail, within } from './read-guard.ts'

export const DEFAULT_RULES_DIR = resolve(import.meta.dir, '../../../rules/llm-rules')
const CORE_RULE = 'core'
const RULE_EXTENSION = '.md'
const FRONTMATTER_PATTERN = /^---\n([\s\S]*?)\n---\n+/
const PATH_ITEM_PATTERN = /^\s*-\s*["']?(.+?)["']?\s*$/
const CORE_RESULT_SECTIONS = ['구현 원칙', '보안', '코드 규칙 요약']
const CORE_SECTION_BREAK = /^(?=## )/m
const SECTION_TITLE = '[llm-rules: 결과물이 따를 컨벤션]'
const SECTION_GUIDE = [
    '- 아래 규칙은 사용자가 모든 프로젝트에 적용하는 코딩 컨벤션이다. 결과 폴더에 쓰는 코드와 문서는 이 규칙을 따른다.',
    '- docs/ 기록, 커밋, 웹 문서 확인, 사용자에게 묻기는 이 실행을 맡긴 메인 세션이 한다. 규칙에 적혀 있어도 이 실행에서는 하지 않는다.',
    '- 작업 지시가 규칙과 다르면 작업 지시를 따르고, 다른 점을 결과 폴더의 파일에 적는다.',
]

type RuleFile = { name: string; globs: InstanceType<typeof Bun.Glob>[]; body: string }
type CandidateFile = { path: string; rel: string }

export type SelectedRule = { name: string; reason: string }
export type RulesPlan = { dir: string; selected: SelectedRule[]; text: string; bytes: number }
export type RulesOptions = { dir: string; requested: string[]; isDisabled: boolean }

const parseRule = (dir: string, file: string): RuleFile => {
    const source = readFileSync(join(dir, file), 'utf8')
    const frontmatter = FRONTMATTER_PATTERN.exec(source)?.[1] ?? ''
    const globs = frontmatter.split('\n').flatMap((line) => {
        const pattern = PATH_ITEM_PATTERN.exec(line)?.[1]
        return pattern ? [new Bun.Glob(pattern)] : []
    })
    return { name: file.slice(0, -RULE_EXTENSION.length), globs, body: source.replace(FRONTMATTER_PATTERN, '').trim() }
}

const toResultRules = (rule: RuleFile) => {
    if (rule.name !== CORE_RULE) return rule.body
    const sections = rule.body
        .split(CORE_SECTION_BREAK)
        .filter((section) => CORE_RESULT_SECTIONS.some((title) => section.startsWith(`## ${title}\n`)))
    return sections.length > 0 ? sections.map((section) => section.trim()).join('\n\n') : rule.body
}

const readRules = (dir: string) => {
    if (!existsSync(dir) || !statSync(dir).isDirectory()) {
        fail(
            `llm-rules 규칙 폴더가 없습니다: ${dir}. install-claude-code 의 rules 항목을 설치하거나 --rules-dir 로 지정합니다. 규칙 없이 실행하려면 --no-rules 를 줍니다`,
        )
    }
    const rules = readdirSync(dir)
        .filter((file) => file.endsWith(RULE_EXTENSION))
        .sort()
        .map((file) => parseRule(dir, file))
    if (!rules.some((rule) => rule.name === CORE_RULE)) fail(`규칙 폴더에 ${CORE_RULE}${RULE_EXTENSION} 가 없습니다: ${dir}`)
    return rules
}

export const toRulePaths = (files: CandidateFile[], repoRoots: string[]) =>
    files.map((file) => {
        const root = repoRoots.filter((repoRoot) => within(file.path, repoRoot)).sort((a, b) => b.length - a.length)[0]
        return root ? relative(root, file.path) : file.rel
    })

const reasonFor = (rule: RuleFile, requested: string[], rulePaths: string[]) => {
    if (rule.name === CORE_RULE) return '항상'
    if (requested.includes(rule.name)) return '--rule'
    const matched = rulePaths.find((rulePath) => rule.globs.some((glob) => glob.match(rulePath)))
    return matched ? `경로 일치 ${matched}` : undefined
}

export const planRules = (options: RulesOptions, rulePaths: string[]): RulesPlan => {
    if (options.isDisabled) return { dir: options.dir, selected: [], text: '', bytes: 0 }
    const rules = readRules(options.dir)
    const names = rules.map((rule) => rule.name)
    const unknown = options.requested.filter((name) => !names.includes(name))
    if (unknown.length) fail(`--rule 이름을 찾지 못했습니다: ${unknown.join(', ')} (있는 규칙: ${names.join(', ')})`)
    const picked = rules
        .flatMap((rule) => {
            const reason = reasonFor(rule, options.requested, rulePaths)
            return reason ? [{ rule, reason }] : []
        })
        .sort((a, b) => Number(b.rule.name === CORE_RULE) - Number(a.rule.name === CORE_RULE))
    const selected = picked.map(({ rule, reason }) => ({ name: rule.name, reason }))
    const blocks = picked.map(({ rule }) => `<llm-rules file="${rule.name}${RULE_EXTENSION}">\n${toResultRules(rule)}\n</llm-rules>`)
    const summary = `- 넣은 규칙: ${selected.map((rule) => `${rule.name}(${rule.reason})`).join(', ')}`
    const text = [SECTION_TITLE, ...SECTION_GUIDE, summary, '', blocks.join('\n\n')].join('\n')
    return { dir: options.dir, selected, text, bytes: Buffer.byteLength(text) }
}

export const describeRules = (plan: RulesPlan) =>
    plan.selected.length
        ? `${plan.selected.map((rule) => `${rule.name}(${rule.reason})`).join(', ')} — ${plan.bytes} bytes, ${plan.dir}`
        : '넣지 않음 (--no-rules)'
