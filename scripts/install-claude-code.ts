#!/usr/bin/env bun

import { basename, join, resolve, sep } from 'node:path'
import { cp, mkdir, readdir, rm } from 'node:fs/promises'
import { DEFAULT_CLAUDE_DIR, detectClaudeProfiles, toDisplayPath, type ClaudeProfile } from './lib/claude-profiles'
import {
    backupFile,
    copyRenderedFiles,
    createArgs,
    createAsk,
    die,
    isRecord,
    log,
    parseJsonObject,
    pathExists,
    readTextIfExists,
    removeFiles,
    removeMarkedBlock,
    replaceTokens,
    selectItems,
    warn,
    writeWithBackup,
    type InstallOptions,
} from './lib/install-kit'

const ALL_ITEMS = ['rules', 'settings', 'hooks', 'commands', 'agents', 'output-style', 'skills', 'mods'] as const
const DIRECTORY_ITEMS = ['skills', 'mods'] as const
const RETIRED_DIRECTORIES = { skills: [], mods: ['llm-rules-watch'] } as const
const DEFAULT_DELEGATE_MODELS = { opencode: 'ollama-cloud/deepseek-v4.1-flash:1214', agy: 'gemini-4-neon-high' }
const RENDERED_ASSET_PATTERN = /\.(md|ts|tsx|json)$/
const ENGINE_TYPES_PATH = `${sep}.claude-plugin${sep}types`
const PERMISSION_KINDS = ['allow', 'ask', 'deny'] as const
const OUTPUT_STYLE_NAME = 'llm-rules'
const HOOK_PATH_MARKER = '/hooks/llm-rules/'
const TEMPLATE_HOOK_BASE = '$CLAUDE_PROJECT_DIR/.claude/hooks/llm-rules'
const RETIRED_HOOK_FILES = ['guard-commit.sh', 'guard-push.sh', 'reinject-rules.sh', 'verify-on-stop.sh']
const CURRENT_HOOK_FILES = ['lint-edit.sh', 'scan-secrets.sh', 'session-context.sh']
const MIGRATED_GIT_ASK_PERMISSIONS = ['Bash(git commit:*)', 'Bash(git push:*)']
const RETIRED_MAIN_SETTINGS = { model: 'fable', effortLevel: 'high' } as const
const MAX_LOCATION_QUESTIONS = 5
const ROOT_COMMAND_FILES = ['prepare-new.md']
const LEGACY_IMPORT_BLOCK_BEGIN = '<!-- BEGIN: rules-convention (managed by rules/scripts/sync-claude-md.ts) -->'
const LEGACY_IMPORT_BLOCK_END = '<!-- END: rules-convention -->'
const LEGACY_CONVENTION_MARKER_FILES = ['index.md', 'ai-process.md']
const ASSETS_DIR = resolve(import.meta.dir, '../docs/claudecode/assets')
const RULES_SOURCE_DIR = resolve(import.meta.dir, '../docs/claudecode/rules')

const args = createArgs(process.argv.slice(2))

if (args.has('--help') || args.has('-h')) {
    log(
        [
            'Claude Code 전용 설치 CLI',
            '',
            '사용법: bun run install-claude-code [위치] [항목] [옵션]',
            '',
            '위치: --global | --profile <dir> | --all-profiles | --project | --target <dir>',
            '  --global        홈 폴더에서 찾은 Claude 프로필 중에서 고릅니다. 입력을 받을 수 없거나 -y 면 현재 프로필(CLAUDE_CONFIG_DIR, 없으면 ~/.claude)에 설치합니다.',
            '  --profile       설치할 프로필 폴더. 여러 번 줄 수 있고, 찾은 프로필은 폴더 이름만 적어도 됩니다.',
            '  --all-profiles  찾은 모든 프로필에 설치합니다.',
            `항목: --all | ${ALL_ITEMS.map((item) => `--${item}`).join(' | ')}`,
            `위임 모델: --opencode-model <slug> (기본 ${DEFAULT_DELEGATE_MODELS.opencode}) --agy-model <slug> (기본 ${DEFAULT_DELEGATE_MODELS.agy})`,
            '옵션: --dry-run --yes/-y --no-backup --help/-h',
        ].join('\n'),
    )
    process.exit(0)
}

if (!(await Bun.file(join(ASSETS_DIR, 'settings.json')).exists())) die(`자산을 찾을 수 없습니다: ${ASSETS_DIR}`)

const options: InstallOptions = { isDryRun: args.has('--dry-run'), shouldBackup: !args.has('--no-backup') }
const shouldAcceptDefaults = args.has('--yes') || args.has('-y')
const canAsk = !shouldAcceptDefaults && process.stdin.isTTY
const ask = createAsk(shouldAcceptDefaults)

type Location = { isGlobal: boolean; claudeDir: string }

const toGlobalLocation = (claudeDir: string): Location => ({ isGlobal: true, claudeDir })
const PROJECT_LOCATION: Location = { isGlobal: false, claudeDir: resolve(process.cwd(), '.claude') }

const describeProfile = (profile: ClaudeProfile) => {
    const notes = [profile.isCurrent ? '현재 프로필' : '', profile.hasLlmRules ? 'llm-rules 설치됨' : ''].filter(Boolean)
    return `${toDisplayPath(profile.dir)}${notes.length > 0 ? ` (${notes.join(', ')})` : ''}`
}

const chooseLocations = (profiles: ClaudeProfile[], canChooseProject: boolean) => {
    const choices = [
        ...profiles.map((profile) => ({ label: describeProfile(profile), location: toGlobalLocation(profile.dir) })),
        ...(canChooseProject ? [{ label: '현재 프로젝트 (./.claude)', location: PROJECT_LOCATION }] : []),
    ]
    if (choices.length === 1) return choices.map((choice) => choice.location)
    log('설치 위치 (명령으로 고르려면 --profile <이름> 또는 --all-profiles):')
    choices.forEach((choice, index) => log(`  ${index + 1}) ${choice.label}`))
    if (!canAsk) {
        log('입력을 받을 수 없어 현재 프로필에 설치합니다.')
        return profiles.filter((profile) => profile.isCurrent).map((profile) => toGlobalLocation(profile.dir))
    }
    for (const _ of Array(MAX_LOCATION_QUESTIONS)) {
        const answer = (prompt('설치할 번호를 입력하세요. 여러 곳은 쉼표로 구분하고, a 는 모든 프로필입니다:') ?? '').trim()
        if (answer.toLowerCase() === 'a') return profiles.map((profile) => toGlobalLocation(profile.dir))
        const selected = answer.split(',').map((value) => choices[Number(value.trim()) - 1]?.location)
        const valid = selected.filter((location) => location !== undefined)
        if (valid.length === selected.length) return [...new Set(valid)]
        log(`1 부터 ${choices.length} 까지의 번호나 a 를 입력해야 합니다.`)
    }
    return die('설치 위치를 고르지 않아 아무것도 설치하지 않았습니다.')
}

const resolveLocations = async () => {
    const target = args.get('--target')
    if (target) return [{ isGlobal: false, claudeDir: resolve(target, '.claude') }]
    if (args.has('--project')) return [PROJECT_LOCATION]
    const profiles = await detectClaudeProfiles()
    if (args.has('--all-profiles')) return profiles.map((profile) => toGlobalLocation(profile.dir))
    if (args.has('--profile')) {
        const requested = args.getAll('--profile').filter((value) => !value.startsWith('--'))
        const dirs = requested.map((value) => profiles.find((profile) => basename(profile.dir) === value)?.dir ?? resolve(value))
        return [...new Set(dirs)].map(toGlobalLocation)
    }
    return chooseLocations(profiles, !args.has('--global'))
}

const createContext = ({ isGlobal, claudeDir }: Location) => {
    const isDefaultDir = claudeDir === DEFAULT_CLAUDE_DIR
    const globalDirText = isDefaultDir ? '~/.claude' : claudeDir
    const claudeDirText = isGlobal ? globalDirText : '.claude'
    const globalHookBase = `${isDefaultDir ? '$HOME/.claude' : claudeDir}/hooks/llm-rules`
    return {
        claudeDir,
        rulesDir: join(claudeDir, 'rules', 'llm-rules'),
        hooksDir: join(claudeDir, 'hooks', 'llm-rules'),
        skillsDir: join(claudeDir, 'skills'),
        hookCommandBase: isGlobal ? globalHookBase : TEMPLATE_HOOK_BASE,
        tokens: {
            RULES_DIR: `${claudeDirText}/rules/llm-rules`,
            SKILLS_DIR: `${claudeDirText}/skills`,
            MODEL_OPENCODE: args.get('--opencode-model') ?? DEFAULT_DELEGATE_MODELS.opencode,
            MODEL_AGY: args.get('--agy-model') ?? DEFAULT_DELEGATE_MODELS.agy,
        },
    }
}

type InstallContext = ReturnType<typeof createContext>

const locations = await resolveLocations()
if (locations.length === 0) die('선택된 설치 위치가 없습니다.')
const items = selectItems(ALL_ITEMS, args, ask)
if (items.length === 0) die('선택된 설치 항목이 없습니다.')

const toStringArray = (value: unknown) => (Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [])

const migrateLegacyConvention = async ({ claudeDir }: InstallContext) => {
    const claudeMdPath = join(claudeDir, 'CLAUDE.md')
    const original = await readTextIfExists(claudeMdPath)
    const next = removeMarkedBlock(original, LEGACY_IMPORT_BLOCK_BEGIN, LEGACY_IMPORT_BLOCK_END)
    const conventionDir = join(claudeDir, 'convention')
    const markerChecks = await Promise.all(LEGACY_CONVENTION_MARKER_FILES.map((file) => pathExists(join(conventionDir, file))))
    const hasLegacyConventionDir = markerChecks.every(Boolean)

    if (next !== original) {
        if (options.isDryRun) log(`migration: ${claudeMdPath} 의 구형 @import 블록 제거 예정`)
        else {
            await backupFile(claudeMdPath, options)
            if (next === '') await rm(claudeMdPath, { force: true })
            else await Bun.write(claudeMdPath, next)
            log(`migration: ${claudeMdPath} 의 구형 @import 블록 제거`)
        }
    }
    if (hasLegacyConventionDir) {
        if (options.isDryRun) log(`migration: ${conventionDir} 제거 예정`)
        else {
            await rm(conventionDir, { recursive: true, force: true })
            log(`migration: ${conventionDir} 제거`)
        }
    }
}

const installRules = async (context: InstallContext) => {
    await copyRenderedFiles({
        sourceDir: RULES_SOURCE_DIR,
        targetDir: context.rulesDir,
        extension: '.md',
        label: 'rules',
        options,
        tokens: context.tokens,
        shouldResetTarget: true,
    })
    await migrateLegacyConvention(context)
}

const installHooks = async ({ hooksDir }: InstallContext) => {
    await copyRenderedFiles({
        sourceDir: join(ASSETS_DIR, 'hooks'),
        targetDir: hooksDir,
        extension: '.sh',
        label: 'hooks',
        options,
        isExecutable: true,
    })
    await removeFiles(hooksDir, RETIRED_HOOK_FILES, options)
}

const installCommands = async ({ claudeDir, tokens }: InstallContext) => {
    const sourceDir = join(ASSETS_DIR, 'commands')
    const namespacedDir = join(claudeDir, 'commands', 'llm-rules')
    await copyRenderedFiles({ sourceDir, targetDir: namespacedDir, extension: '.md', label: 'commands', options, tokens, shouldResetTarget: true })
    if (options.isDryRun) return
    await removeFiles(namespacedDir, ROOT_COMMAND_FILES, options)
    for (const file of ROOT_COMMAND_FILES) {
        await writeWithBackup(join(claudeDir, 'commands', file), replaceTokens(await Bun.file(join(sourceDir, file)).text(), tokens), options)
    }
}

const listFilesRecursively = async (directory: string): Promise<string[]> => {
    const entries = await readdir(directory, { withFileTypes: true })
    const nested = await Promise.all(
        entries.map((entry) => (entry.isDirectory() ? listFilesRecursively(join(directory, entry.name)) : [join(directory, entry.name)])),
    )
    return nested.flat()
}

const installDirectories = async ({ skillsDir, tokens }: InstallContext, item: (typeof DIRECTORY_ITEMS)[number]) => {
    const sourceDir = join(ASSETS_DIR, item)
    const names = (await readdir(sourceDir, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
    if (options.isDryRun) {
        log(`${item}: ${names.join(', ')} 설치 예정 → ${skillsDir}`)
        return
    }
    for (const name of names) {
        const destination = join(skillsDir, name)
        await rm(destination, { recursive: true, force: true })
        await cp(join(sourceDir, name), destination, { recursive: true, filter: (source) => !source.includes(ENGINE_TYPES_PATH) })
        const renderedFiles = (await listFilesRecursively(destination)).filter((file) => RENDERED_ASSET_PATTERN.test(file))
        for (const file of renderedFiles) await Bun.write(file, replaceTokens(await Bun.file(file).text(), tokens))
    }
    log(`${item}: ${names.join(', ')} → ${skillsDir}`)
    for (const name of RETIRED_DIRECTORIES[item]) {
        const retiredDir = join(skillsDir, name)
        if (!(await pathExists(retiredDir))) continue
        await rm(retiredDir, { recursive: true, force: true })
        log(`migration: ${retiredDir} 제거`)
    }
}

const isManagedHookHandler = (handler: unknown) => {
    if (!isRecord(handler) || typeof handler.command !== 'string' || !handler.command.includes(HOOK_PATH_MARKER)) return false
    const fileName = handler.command.split('/').at(-1) ?? ''
    return [...RETIRED_HOOK_FILES, ...CURRENT_HOOK_FILES].some((file) => fileName.startsWith(file))
}

const pruneManagedHooks = (entry: unknown) => {
    if (!isRecord(entry) || !Array.isArray(entry.hooks)) return entry
    const hooks = entry.hooks.filter((handler) => !isManagedHookHandler(handler))
    return hooks.length > 0 ? { ...entry, hooks } : undefined
}

const mergePermissions = (current: unknown, template: unknown) => {
    const currentPermissions = isRecord(current) ? current : {}
    const templatePermissions = isRecord(template) ? template : {}
    const merged = PERMISSION_KINDS.map((kind) => {
        const kept = toStringArray(currentPermissions[kind]).filter(
            (permission) => kind !== 'ask' || !MIGRATED_GIT_ASK_PERMISSIONS.includes(permission),
        )
        return [kind, [...new Set([...kept, ...toStringArray(templatePermissions[kind])])]] as const
    })
    const withoutManagedKinds = Object.fromEntries(
        Object.entries(currentPermissions).filter(([key]) => !PERMISSION_KINDS.some((kind) => kind === key)),
    )
    return { ...withoutManagedKinds, ...Object.fromEntries(merged.filter(([, list]) => list.length > 0)) }
}

const mergeHooks = (current: unknown, template: unknown) => {
    const currentHooks = isRecord(current) ? current : {}
    const templateHooks = isRecord(template) ? template : {}
    const events = [...new Set([...Object.keys(currentHooks), ...Object.keys(templateHooks)])]
    const merged = events.map((event) => {
        const kept = (Array.isArray(currentHooks[event]) ? currentHooks[event] : []).map(pruneManagedHooks).filter((entry) => entry !== undefined)
        const added = Array.isArray(templateHooks[event]) ? templateHooks[event] : []
        return [event, [...kept, ...added]] as const
    })
    return Object.fromEntries(merged.filter(([, entries]) => entries.length > 0))
}

const removeRetiredMainModel = (settings: Record<string, unknown>, settingsPath: string) => {
    const { model, effortLevel, ...rest } = settings
    if (model !== RETIRED_MAIN_SETTINGS.model || effortLevel !== RETIRED_MAIN_SETTINGS.effortLevel) return settings
    log(
        `migration: ${settingsPath} 에서 이전 설치기가 넣은 model · effortLevel 제거${options.isDryRun ? ' 예정' : ''}. Fable 을 계속 쓰려면 /model fable 로 다시 고르세요.`,
    )
    return rest
}

const installSettings = async ({ claudeDir, hookCommandBase }: InstallContext) => {
    const settingsPath = join(claudeDir, 'settings.json')
    const templateText = (await Bun.file(join(ASSETS_DIR, 'settings.json')).text()).replaceAll(TEMPLATE_HOOK_BASE, hookCommandBase)
    const template = parseJsonObject(templateText, 'settings.json 템플릿')
    const currentText = await readTextIfExists(settingsPath)
    const current = currentText ? parseJsonObject(currentText, settingsPath) : {}
    const hasOtherOutputStyle = typeof current.outputStyle === 'string' && current.outputStyle !== OUTPUT_STYLE_NAME
    if (hasOtherOutputStyle)
        warn(
            `outputStyle 이 "${String(current.outputStyle)}" 로 설정되어 있어 유지합니다. 응답 형식 규칙은 /output-style ${OUTPUT_STYLE_NAME} 에서 적용됩니다.`,
        )

    const next = {
        ...removeRetiredMainModel(current, settingsPath),
        outputStyle: hasOtherOutputStyle ? current.outputStyle : OUTPUT_STYLE_NAME,
        attribution: template.attribution,
        permissions: mergePermissions(current.permissions, template.permissions),
        hooks: mergeHooks(current.hooks, template.hooks),
    }
    const nextText = `${JSON.stringify(next, null, 2)}\n`
    if (options.isDryRun) {
        log(`settings: ${settingsPath} 병합 예정`)
        return
    }
    if (nextText === currentText) {
        log('settings: 이미 최신')
        return
    }
    await mkdir(claudeDir, { recursive: true })
    await backupFile(settingsPath, options)
    await Bun.write(settingsPath, nextText)
    log(`settings: ${settingsPath}`)
}

const install = async (location: Location) => {
    const context = createContext(location)
    log(`위치: ${location.isGlobal ? 'global' : 'project'} (${context.claudeDir})`)
    if (items.includes('rules')) await installRules(context)
    if (items.includes('hooks')) await installHooks(context)
    if (items.includes('commands')) await installCommands(context)
    if (items.includes('agents')) {
        await copyRenderedFiles({
            sourceDir: join(ASSETS_DIR, 'agents'),
            targetDir: join(context.claudeDir, 'agents'),
            extension: '.md',
            label: 'agents',
            options,
            tokens: context.tokens,
            shouldBackupExisting: true,
        })
    }
    if (items.includes('output-style')) {
        await copyRenderedFiles({
            sourceDir: join(ASSETS_DIR, 'output-styles'),
            targetDir: join(context.claudeDir, 'output-styles'),
            extension: '.md',
            label: 'output-style',
            options,
        })
    }
    for (const item of DIRECTORY_ITEMS) if (items.includes(item)) await installDirectories(context, item)
    if (items.includes('settings')) await installSettings(context)
}

log(`항목: ${items.join(', ')}`)
if (options.isDryRun) log('dry-run: 파일을 수정하지 않습니다.')
if (items.includes('settings') && !items.includes('hooks')) warn('settings 만 선택했습니다. hooks 항목이 없으면 hook 이 동작하지 않습니다.')
if (items.includes('skills') && process.platform !== 'darwin') warn('llm-rules-delegate 는 macOS 의 sandbox-exec 가 있어야 실행됩니다.')
if (items.includes('mods') && !items.includes('skills'))
    warn('mods 만 선택했습니다. skills 항목이 없으면 opencode · agy 에이전트가 실행 스크립트를 찾지 못합니다.')
if (items.includes('skills') && !items.includes('rules')) warn('skills 만 선택했습니다. rules 항목이 없으면 위임 실행이 규칙 폴더를 찾지 못합니다.')

for (const location of locations) await install(location)

log(options.isDryRun ? 'dry-run 완료' : 'Claude Code 설치 완료. 새 세션에서 /context all 과 /hooks 로 확인하세요.')
