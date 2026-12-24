import { resolve } from 'node:path'
import { describe, expect, test } from 'bun:test'
import { planRules, toRulePaths } from '../docs/claudecode/assets/skills/llm-rules-delegate/scripts/rules.ts'

const RULES_DIR = resolve(import.meta.dir, '..', 'docs', 'claudecode', 'rules')

const selectedNames = (requested: string[], rulePaths: string[]) =>
    planRules({ dir: RULES_DIR, requested, isDisabled: false }, rulePaths).selected.map((rule) => rule.name)

describe('위임 메시지의 llm-rules 규칙', () => {
    test('코어는 항상 넣고 도메인 규칙은 paths 범위가 맞을 때 넣는다', () => {
        expect(selectedNames([], ['README.md'])).toEqual(['core'])
        expect(selectedNames([], ['src/widgets/user/ui/user-card.tsx'])).toEqual([
            'core',
            'comments',
            'common',
            'frontend',
            'fsd',
            'query',
            'security',
        ])
        expect(selectedNames([], ['src/routes/user.ts'])).toEqual(['core', 'backend', 'comments', 'common', 'security'])
    })

    test('코어에서는 결과물에 적용되는 절만 넣는다', () => {
        const { text } = planRules({ dir: RULES_DIR, requested: [], isDisabled: false }, ['README.md'])
        expect(text.match(/^## .+$/gm)).toEqual(['## 구현 원칙', '## 보안', '## 코드 규칙 요약'])
    })

    test('--rule 로 더한 규칙은 경로와 관계없이 넣고 이유를 남긴다', () => {
        const plan = planRules({ dir: RULES_DIR, requested: ['frontend'], isDisabled: false }, ['README.md'])
        expect(plan.selected).toEqual([
            { name: 'core', reason: '항상' },
            { name: 'frontend', reason: '--rule' },
        ])
        expect(plan.text).toContain('<llm-rules file="core.md">')
        expect(plan.text).toContain('<llm-rules file="frontend.md">')
        expect(plan.text).not.toContain('paths:')
        expect(plan.bytes).toBe(Buffer.byteLength(plan.text))
    })

    test('--no-rules 면 규칙을 넣지 않고, 없는 규칙 이름과 규칙 폴더는 거부한다', () => {
        expect(planRules({ dir: RULES_DIR, requested: [], isDisabled: true }, ['a.ts']).text).toBe('')
        expect(() => planRules({ dir: RULES_DIR, requested: ['nope'], isDisabled: false }, [])).toThrow('--rule 이름을 찾지 못했습니다')
        expect(() => planRules({ dir: resolve(RULES_DIR, 'missing'), requested: [], isDisabled: false }, [])).toThrow(
            'llm-rules 규칙 폴더가 없습니다',
        )
    })

    test('저장소 안의 파일은 저장소 루트 기준 경로로 맞춘다', () => {
        const files = [
            { path: '/r/repo/src/a.ts', rel: 'a.ts' },
            { path: '/r/repo/packages/web/src/b.tsx', rel: 'src/b.tsx' },
            { path: '/x/c.ts', rel: 'c.ts' },
        ]
        expect(toRulePaths(files, ['/r/repo', '/r/repo/packages/web'])).toEqual(['src/a.ts', 'src/b.tsx', 'c.ts'])
    })
})
