#!/usr/bin/env bun
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import {
    type GitRepo,
    type ReadTarget,
    type SecretScan,
    LIST_CAP,
    PRINT_CAP,
    SECRET_FILES,
    SECRET_REGEX,
    LOCK_ENV,
    SECRETS_BUNDLE_EXTS,
    UsageError,
    WALK_SKIP_DIRS,
    absPath,
    assertPlainPath,
    compareSnapshots,
    fail,
    forwardStopSignals,
    gitConfigFiles,
    gitRepoOf,
    isLocked,
    listResultFiles,
    lockRefusal,
    looksSecret,
    resolveReads,
    ruleCounts,
    scanGitConfigs,
    scanSecrets,
    secretScanReport,
    sh,
    sha256,
    shQuote,
    takeSnapshot,
    tryLstat,
    within,
} from './read-guard.ts'
import { type RulesPlan, DEFAULT_RULES_DIR, describeRules, planRules, toRulePaths } from './rules.ts'

const DEFAULT_MODEL = '{{MODEL_OPENCODE}}'
const DEFAULT_VARIANT = 'max'
const DEFAULT_TIMEOUT_MIN = 30
const AGENT_ID = 'llm-rules-delegate'
const TOOL_NAME = 'llm-rules-delegate opencode'
const SANDBOX_EXEC = '/usr/bin/sandbox-exec'
const MAX_MESSAGE_BYTES = 200 * 1024

const OUT = {
    result: 'result',
    events: 'events.jsonl',
    stderr: 'stderr.log',
    meta: 'meta.json',
    config: 'opencode.config.json',
    prompt: 'prompt.md',
    shellProfile: 'sandbox-shell.sb',
} as const

const SHELL_ALLOW = ['ls', 'cat', 'sed -n', 'grep', 'rg', 'wc', 'head', 'tail', 'find']
const SHELL_ALLOW_GIT = ['git show', 'git log', 'git grep']

const GIT_MUTATING = [
    'commit',
    'push',
    'checkout',
    'switch',
    'restore',
    'reset',
    'stash',
    'worktree',
    'add',
    'rm',
    'mv',
    'merge',
    'rebase',
    'cherry-pick',
    'revert',
    'clean',
    'fetch',
    'pull',
    'clone',
    'config',
    'apply',
    'am',
    'tag',
    'branch',
    'remote',
    'submodule',
    'update-ref',
    'gc',
    'init',
]

const SHELL_DENY = [
    ...GIT_MUTATING.map((v) => `git ${v} *`),
    'npm *',
    'npx *',
    'pnpm *',
    'pnpx *',
    'yarn *',
    'bun *',
    'bunx *',
    'deno *',
    'node *',
    'pip *',
    'pip3 *',
    'pipx *',
    'uv *',
    'poetry *',
    'python *',
    'python3 *',
    'brew *',
    'cargo *',
    'go *',
    'gem *',
    'bundle *',
    'composer *',
    'curl *',
    'wget *',
    'nc *',
    'ncat *',
    'telnet *',
    'ssh *',
    'scp *',
    'sftp *',
    'rsync *',
    'ftp *',
    'http *',
    'https *',
    'rm *',
    'mv *',
    'cp *',
    'ln *',
    'chmod *',
    'touch *',
    'mkdir *',
    'tee *',
    'dd *',
    'sudo *',
    'xargs *',
    'env *',
    'printenv *',
    'sh *',
    'bash *',
    'zsh *',
    'eval *',
    'exec *',
    'osascript *',
    'open *',
    'find *-exec*',
    'find *-ok*',
    'find *-delete*',
    'find *-fprint*',
    'find *-fls*',
    'rg *--pre*',
    'git *--output*',
    'git *--ext-diff*',
    'git *--textconv*',
    'git grep *--open-files-in-pager*',
    'git grep *-O*',
    'tail -f*',
    'tail * -f*',
    'tail -F*',
    'tail * -F*',
    '*>*',
    '*$(*',
    '*`*',
    '*<(*',
    '* .env*',
    '*/.env*',
    "*'.env*",
    '*".env*',
    '*=.env*',
    '*:.env*',
    '*id_rsa*',
    '*id_dsa*',
    '*id_ecdsa*',
    '*id_ed25519*',
    '*.pem*',
    '*.p12*',
    '*.pfx*',
    '*.jks*',
    '*.keystore*',
    '*.ovpn*',
    '*.tfvars*',
    '*.tfstate*',
    '*.htpasswd*',
    '*.boto*',
    '*.s3cfg*',
    '*service-account*.json*',
    '*.sqlite*',
    ...['key', 'p8', 'db', 'db3'].flatMap((x) => [`*.${x}`, `*.${x} *`]),
    '*.ssh*',
    '*.aws*',
    '*.gnupg*',
    '*.docker/config*',
    '*.kube/config*',
    '*.netrc*',
    '*.npmrc*',
    '*.pypirc*',
    '*.git-credentials*',
    '*.pgpass*',
    '*credentials*',
    '*auth.json*',
    '*.git/config*',
    ...SECRETS_BUNDLE_EXTS.map((x) => `*secrets.${x}*`),
    '*.local/share/opencode*',
    '*.config/opencode*',
    '*opencode.db*',
]

const SECRET_PATH_GLOBS = SECRET_FILES.map((s) => s.glob)

const DENIED_ACTIONS = [
    'glob',
    'grep',
    'webfetch',
    'websearch',
    'subagent',
    'skill',
    'question',
    'execute',
    'generate_image',
    'generate_video',
    'browser',
]

const DENIED_PLUGINS = [
    'opencode.tool.session-search',
    'opencode.tool.machine',
    'opencode.tool.automation',
    'opencode.tool.artifact',
    'opencode.home-memory',
    'opencode.warming',
]

type Mode = 'run' | 'dry-run' | 'check-config'
type Effect = 'allow' | 'deny'
type Rule = {
    action: string
    resource: string
    effect: Effect
}
type Options = {
    mode: Mode
    task?: string
    out?: string
    reads: string[]
    model: string
    variant: string
    title?: string
    timeoutMin: number
    osSandbox: boolean
    allowGit: boolean
    rules: string[]
    rulesDir: string
    isRulesDisabled: boolean
}
type Ctx = {
    opts: Options
    home: string
    opencodeBin: string
    taskFile?: string
    outDir: string
    resultDir: string
    reads: ReadTarget[]
    provider: string
    runTmp: string
    configDir: string
    workDir: string
    shellWrapper: string
    ocPaths: Record<string, string>
    developerDir: string
    repos: GitRepo[]
    secrets: SecretScan
    rules: RulesPlan
}

const USAGE = `사용법: bun ${import.meta.path} --task <프롬프트 파일> --out <출력 폴더> [옵션]

  --task <파일>        모델에게 줄 작업 지시 (실행 · --dry-run 에 필요)
  --out <폴더>         출력 폴더. 없거나 비어 있어야 한다. 모델은 <폴더>/result/ 에만 쓴다
  --read <경로>        모델이 읽을 수 있는 파일 · 폴더 (여러 번 지정)
  --model <id>         기본 ${DEFAULT_MODEL}
  --variant <이름>     기본 ${DEFAULT_VARIANT} (none 이면 지정하지 않음)
  --title <제목>       세션 제목 (기본: 작업 파일 이름)
  --timeout-min <분>   제한 시간 (기본 ${DEFAULT_TIMEOUT_MIN})
  --rule <이름>        경로가 맞지 않아도 넣을 llm-rules 도메인 규칙 (여러 번 지정, 예: frontend)
  --rules-dir <폴더>   llm-rules 규칙 폴더 (기본 ${DEFAULT_RULES_DIR})
  --no-rules           llm-rules 규칙을 메시지에 넣지 않는다
  --dry-run            설정 · 명령 · 샌드박스 프로필 · 넣을 규칙을 출력만 한다
  --check-config       모델을 부르지 않고 설정 인식과 샌드박스 동작을 확인한다
  --no-os-sandbox      셸 샌드박스를 끈다. --dry-run · --check-config 에서만 받는다
  --allow-git          루트를 --read 로 준 저장소의 .git 을 열고 git show · log · grep 을 허용한다.
                       옛 커밋과 지운 파일은 비밀 값 검사를 하지 않으므로 이력이 꼭 필요할 때만 쓴다

실제 실행은 실행 명령 앞에 ${LOCK_ENV}=1 을 붙일 때만 한다 (셸 프로필에는 넣지 않는다).
종료 코드: 0 성공, 1 opencode 실패 · 시간 초과, 2 사후 검사 실패, 3 잠금, 64 인자 · --read · 규칙 검사 거부`

const ocPattern = (p: string, caseInsensitive = false): RegExp => {
    let body = p
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replaceAll('*', '.*')
        .replaceAll('?', '.')
    if (body.endsWith(' .*')) body = `${body.slice(0, -3)}( .*)?`
    return new RegExp(`^${body}$`, caseInsensitive ? 'si' : 's')
}

const CASE_INSENSITIVE_ACTIONS = new Set(['read', 'edit', 'external_directory'])

const evaluateRules = (rules: Rule[], action: string, resource: string): Effect | 'ask' => {
    const ci = CASE_INSENSITIVE_ACTIONS.has(action)
    let effect: Effect | 'ask' = 'ask'
    for (const r of rules) if (ocPattern(r.action).test(action) && ocPattern(r.resource, ci).test(resource)) effect = r.effect
    return effect
}

const checkSecretLists = (): void => {
    const shellDeny = SHELL_DENY.map((pattern) => ocPattern(pattern))
    const problems: string[] = []
    for (const s of SECRET_FILES) {
        if (!ocPattern(s.glob).test(s.sample)) problems.push(`권한 패턴 ${s.glob} 이 ${s.sample} 에 맞지 않음`)
        if (s.regex && !new RegExp(s.regex).test(s.sample)) problems.push(`정규식 ${s.regex} 이 ${s.sample} 에 맞지 않음`)
        const upper = s.sample.toUpperCase()
        if (!ocPattern(s.glob, true).test(upper)) problems.push(`권한 패턴 ${s.glob} 이 대소문자 무시로 ${upper} 에 맞지 않음`)
        if (s.regex && !looksSecret(upper)) problems.push(`정규식 ${s.regex} 이 대소문자 무시로 ${upper} 에 맞지 않음`)
        if (s.regex && ![s.sample, upper].every((x) => new RegExp(sbCaseless(s.regex!)).test(x))) {
            problems.push(`샌드박스용 정규식 ${sbCaseless(s.regex)} 이 ${s.sample} 이나 ${upper} 에 맞지 않음`)
        }
        if (!shellDeny.some((r) => r.test(`cat ${s.sample}`))) problems.push(`SHELL_DENY 에 ${s.sample} 을 막는 패턴이 없음`)
    }
    if (problems.length) throw new Error(`opencode.ts 의 비밀 파일 목록이 서로 어긋납니다:\n  ${problems.join('\n  ')}`)
}

const envWithoutOpencode = (): { env: Record<string, string>; removed: string[] } => {
    const env: Record<string, string> = {}
    const removed: string[] = []
    for (const [k, v] of Object.entries(process.env)) {
        if (v === undefined) continue
        if (k.startsWith('OPENCODE_') || k === LOCK_ENV) removed.push(k)
        else env[k] = v
    }
    return { env, removed: removed.sort() }
}

const parseArgs = (argv: string[]): Options => {
    const o: Options = {
        mode: 'run',
        reads: [],
        model: DEFAULT_MODEL,
        variant: DEFAULT_VARIANT,
        timeoutMin: DEFAULT_TIMEOUT_MIN,
        osSandbox: true,
        allowGit: false,
        rules: [],
        rulesDir: DEFAULT_RULES_DIR,
        isRulesDisabled: false,
    }
    const setMode = (m: Mode) => {
        if (o.mode !== 'run' && o.mode !== m) fail('--dry-run 과 --check-config 는 함께 쓸 수 없습니다')
        o.mode = m
    }
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i]
        const val = () => {
            const v = argv[++i]
            if (v === undefined || v.startsWith('--')) fail(`${a} 에 값이 없습니다`)
            return v
        }
        switch (a) {
            case '--task':
                o.task = val()
                break
            case '--out':
                o.out = val()
                break
            case '--read':
                o.reads.push(val())
                break
            case '--model':
                o.model = val()
                break
            case '--variant':
                o.variant = val()
                break
            case '--title':
                o.title = val()
                break
            case '--timeout-min':
                o.timeoutMin = Number(val())
                break
            case '--dry-run':
                setMode('dry-run')
                break
            case '--check-config':
                setMode('check-config')
                break
            case '--no-os-sandbox':
                o.osSandbox = false
                break
            case '--allow-git':
                o.allowGit = true
                break
            case '--rule':
                o.rules.push(val())
                break
            case '--rules-dir':
                o.rulesDir = val()
                break
            case '--no-rules':
                o.isRulesDisabled = true
                break
            case '-h':
            case '--help':
                console.log(USAGE)
                process.exit(0)
            default:
                fail(`알 수 없는 인자: ${a}`)
        }
    }
    if (!o.out) fail('--out 이 필요합니다')
    if (o.mode !== 'check-config' && !o.task) fail('--task 가 필요합니다')
    if (o.mode === 'run' && !o.osSandbox) fail('--no-os-sandbox 는 --dry-run · --check-config 에서만 쓸 수 있습니다 (실제 실행에서는 거부)')
    if (!/^[^/#\s]+\/[^#\s]+$/.test(o.model)) fail(`--model 은 provider/model 형식이어야 합니다 (# 없이): ${o.model}`)
    if (o.variant === 'none') o.variant = ''
    if (o.variant && !/^[\w.-]+$/.test(o.variant)) fail(`--variant 이름이 올바르지 않습니다: ${o.variant}`)
    if (!Number.isFinite(o.timeoutMin) || o.timeoutMin <= 0) fail('--timeout-min 은 양수여야 합니다')
    if (o.isRulesDisabled && o.rules.length) fail('--no-rules 와 --rule 은 함께 쓸 수 없습니다')
    return o
}

const findOpencode = (): string => {
    const bin = Bun.which('opencode')
    if (!bin) fail('opencode 를 PATH 에서 찾지 못했습니다')
    return bin
}

const opencodePaths = (bin: string, env: Record<string, string | undefined>): Record<string, string> => {
    const r = sh([bin, 'debug', 'paths'], { env, timeoutMs: 30_000 })
    if (r.code !== 0) fail(`opencode debug paths 실패: ${r.stderr.trim()}`)
    const paths: Record<string, string> = {}
    for (const line of r.stdout.split('\n')) {
        const m = line.match(/^(\w+)\s+(\/.*)$/)
        if (m) paths[m[1]] = m[2].trim()
    }
    for (const k of ['data', 'state', 'cache', 'log', 'tmp', 'db']) if (!paths[k]) fail(`opencode debug paths 에 ${k} 가 없습니다`)
    return paths
}

const prepare = (opts: Options, createTmp: boolean): Ctx => {
    const home = realpathSync(homedir())
    const opencodeBin = findOpencode()

    const outDir = absPath(opts.out!)
    assertPlainPath(outDir, '--out')
    if (outDir === '/' || within(home, outDir)) fail(`--out 은 홈 폴더나 그 위를 줄 수 없습니다: ${outDir}`)
    const resultDir = join(outDir, OUT.result)

    let taskFile: string | undefined
    if (opts.task) {
        taskFile = absPath(opts.task)
        if (!existsSync(taskFile) || !statSync(taskFile).isFile()) fail(`--task 파일이 없습니다: ${taskFile}`)
        if (statSync(taskFile).size === 0) fail(`--task 파일이 비었습니다: ${taskFile}`)
    }

    if (opts.osSandbox && !existsSync(SANDBOX_EXEC)) {
        fail(`${SANDBOX_EXEC} 가 없습니다. macOS 가 아니면 --no-os-sandbox 로 실행하세요 (opencode 권한 설정만 남습니다)`)
    }

    const ocPaths = opencodePaths(opencodeBin, envWithoutOpencode().env)
    for (const k of ['data', 'state', 'config', 'cache', 'log', 'tmp']) {
        if (ocPaths[k] && (within(outDir, ocPaths[k]) || within(ocPaths[k], outDir))) fail(`--out 이 opencode ${k} 폴더와 겹칩니다: ${outDir}`)
    }

    const { targets: reads, walk } = resolveReads(opts.reads, home, outDir, {
        extraCheck: (p) => {
            for (const k of ['data', 'state', 'config', 'cache']) {
                if (ocPaths[k] && (within(p, ocPaths[k]) || within(ocPaths[k], p))) fail(`--read 가 opencode ${k} 폴더와 겹칩니다: ${p}`)
            }
        },
    })
    const provider = opts.model.split('/')[0]

    const repos: GitRepo[] = []
    for (const t of reads) {
        const repo = gitRepoOf(t.kind === 'dir' ? t.path : dirname(t.path))
        if (repo && !repos.some((x) => x.root === repo.root)) repos.push(repo)
    }
    const secrets = scanSecrets(walk, repos)
    if (opts.allowGit) scanGitConfigs(secrets, repos)
    const developerDir = findDeveloperDir()
    const rules = planRules(
        { dir: absPath(opts.rulesDir), requested: opts.rules, isDisabled: opts.isRulesDisabled || opts.mode === 'check-config' },
        toRulePaths(
            walk.files,
            repos.map((repo) => repo.root),
        ),
    )

    const runTmp = createTmp
        ? realpathSync(mkdtempSync(join(tmpdir(), 'llm-rules-opencode-')))
        : join(realpathSync(tmpdir()), 'llm-rules-opencode-XXXXXX')
    const configDir = join(runTmp, 'config')
    const workDir = join(runTmp, 'work')
    const shellWrapper = join(runTmp, 'bin', 'sh')

    return {
        opts,
        home,
        opencodeBin,
        taskFile,
        outDir,
        resultDir,
        reads,
        provider,
        runTmp,
        configDir,
        workDir,
        shellWrapper,
        ocPaths,
        developerDir,
        repos,
        secrets,
        rules,
    }
}

const findDeveloperDir = (): string => {
    const fallback = '/Library/Developer/CommandLineTools'
    if (!existsSync('/usr/bin/xcode-select')) return fallback
    const r = sh(['/usr/bin/xcode-select', '-p'], { timeoutMs: 10_000 })
    const p = r.stdout.trim()
    if (r.code !== 0 || !p.startsWith('/') || !existsSync(p)) return fallback
    const real = realpathSync(p)
    const app = real.match(/^(.*?\.app)\//)?.[1]
    const dir = app ?? real
    assertPlainPath(dir, 'xcode-select -p')
    return dir
}

const buildRules = (ctx: Ctx): Rule[] => {
    const rules: Rule[] = []
    const add = (action: string, resource: string, effect: Effect) => rules.push({ action, resource, effect })

    add('*', '*', 'deny')

    for (const r of ctx.reads) {
        const dir = r.kind === 'dir' ? r.path : dirname(r.path)
        add('external_directory', dir, 'allow')
        add('external_directory', `${dir}/*`, 'allow')
    }
    add('read', ctx.resultDir, 'allow')
    add('read', `${ctx.resultDir}/*`, 'allow')
    add('external_directory', ctx.resultDir, 'allow')
    add('external_directory', `${ctx.resultDir}/*`, 'allow')
    add('edit', `${ctx.resultDir}/*`, 'allow')
    for (const c of [...SHELL_ALLOW, ...(ctx.opts.allowGit ? SHELL_ALLOW_GIT : [])]) add('shell', `${c} *`, 'allow')

    for (const g of SECRET_PATH_GLOBS) {
        add('read', g, 'deny')
        add('edit', g, 'deny')
    }
    for (const p of [...ctx.secrets.denied_files, ...ctx.secrets.denied_link_paths]) {
        add('read', p, 'deny')
        add('edit', p, 'deny')
    }
    for (const d of closedGitPatterns(ctx)) add('read', d, 'deny')
    for (const a of ['read', 'edit', 'external_directory']) {
        add(a, '*/../*', 'deny')
        add(a, '*/..', 'deny')
    }
    for (const s of SHELL_DENY) add('shell', s, 'deny')
    for (const a of DENIED_ACTIONS) add(a, '*', 'deny')
    return rules
}

const buildPolicies = (ctx: Ctx, rules: Rule[]): Rule[] => {
    return [
        { action: 'provider.use', resource: '*', effect: 'deny' },
        { action: 'provider.use', resource: ctx.provider, effect: 'allow' },
        ...rules.map((r): Rule => ({
            action: 'tool.use',
            resource: r.action === '*' && r.resource === '*' ? '*' : `${r.action}:${r.resource}`,
            effect: r.effect,
        })),
        { action: 'mcp.use', resource: '*', effect: 'deny' },
        { action: 'skill.use', resource: '*', effect: 'deny' },
        { action: 'websearch.use', resource: '*', effect: 'deny' },
        { action: 'experimental.permission.save', resource: '*', effect: 'deny' },
        { action: 'experimental.server.pair', resource: '*', effect: 'deny' },
        ...DENIED_PLUGINS.map((id): Rule => ({ action: 'plugin.use', resource: id, effect: 'deny' })),
    ]
}

const formatConfig = (config: object): string => {
    return `${JSON.stringify(config, null, 2).replace(
        /\{\n\s+"action": (".*?"),\n\s+"resource": (".*?"),\n\s+"effect": (".*?")\n\s+\}/g,
        '{ "action": $1, "resource": $2, "effect": $3 }',
    )}\n`
}

const modelRef = (opts: Options): string => {
    return opts.variant ? `${opts.model}#${opts.variant}` : opts.model
}

const buildConfig = (ctx: Ctx) => {
    const rules = buildRules(ctx)
    return {
        $schema: 'https://opencode.ai/config.json',
        model: ctx.opts.model,
        default_agent: AGENT_ID,
        share: 'disabled',
        update: 'disable',
        warming: false,
        snapshots: false,
        websearch: false,
        instructions: [],
        plugins: [],
        mcp: { servers: {} },
        shell: ctx.shellWrapper,
        permissions: rules,
        agents: {
            [AGENT_ID]: {
                mode: 'primary',
                description: `${TOOL_NAME}: --read 경로만 읽고 결과 폴더에만 쓰는 에이전트`,
                model: modelRef(ctx.opts),
            },
            title: { model: ctx.opts.model },
            summary: { model: ctx.opts.model },
            compaction: { model: ctx.opts.model },
            general: { disabled: true },
            explore: { disabled: true },
            plan: { disabled: true },
        },
        policies: buildPolicies(ctx, rules),
    }
}

const opencodeEnvOverrides = (ctx: Ctx): Record<string, string> => {
    return {
        OPENCODE_CONFIG_DIR: ctx.configDir,
        OPENCODE_DISABLE_PROJECT_CONFIG: '1',
        OPENCODE_DISABLE_CLAUDE_CODE: '1',
        OPENCODE_DISABLE_CLAUDE_CODE_PROMPT: '1',
        OPENCODE_DISABLE_CLAUDE_CODE_SKILLS: '1',
        OPENCODE_DISABLE_AUTOUPDATE: '1',
        OPENCODE_DISABLE_FILEWATCHER: '1',
    }
}

const opencodeEnv = (ctx: Ctx, extra: Record<string, string> = {}): Record<string, string> => {
    return { ...envWithoutOpencode().env, ...opencodeEnvOverrides(ctx), ...extra }
}

const sbSub = (p: string) => `(subpath "${p}")`
const sbLit = (p: string) => `(literal "${p}")`
const sbCaseless = (rx: string): string => {
    let out = ''
    for (let i = 0; i < rx.length; i++) {
        const c = rx[i]
        if (c === '\\') {
            out += c + (rx[++i] ?? '')
        } else if (c === '[') {
            const end = rx.indexOf(']', i + 2)
            out += rx.slice(i, end + 1)
            i = end
        } else if (/[a-z]/i.test(c)) {
            out += `[${c.toLowerCase()}${c.toUpperCase()}]`
        } else {
            out += c
        }
    }
    return out
}
const sbSecrets = () => SECRET_REGEX.map((r) => `(regex #"${sbCaseless(r)}")`).join(' ')

const userTempRoot = (): string => {
    const t = realpathSync(tmpdir())
    return basename(t) === 'T' ? dirname(t) : t
}

const offlineProfile = (ctx: Ctx): string => {
    const p = ctx.ocPaths
    const writable = ['/dev', userTempRoot(), '/private/tmp', ctx.runTmp, p.data, p.state, p.cache, p.log, p.tmp, dirname(p.db)]
    const readPaths = ctx.reads.map((r) => (r.kind === 'dir' ? sbSub(r.path) : sbLit(r.path)))
    const lines = [
        '(version 1)',
        `;; ${TOOL_NAME} --check-config: 오프라인 실행용 opencode 프로세스 프로필`,
        '(allow default)',
        '(deny network-outbound)',
        '(allow network-outbound (remote ip "localhost:*") (remote unix-socket))',
        '(deny file-write*)',
        `(allow file-write* ${[...new Set(writable)].map(sbSub).join(' ')})`,
        ...(readPaths.length ? [`(deny file-write* ${readPaths.join(' ')})`] : []),
        `(deny file-read-data ${sbSecrets()})`,
        `(deny file-write* ${sbSecrets()})`,
    ]
    return `${lines.join('\n')}\n`
}

const gitReadableRepos = (ctx: Ctx): GitRepo[] => {
    if (!ctx.opts.allowGit) return []
    return ctx.repos.filter(
        (repo) => ctx.reads.some((r) => r.kind === 'dir' && within(repo.root, r.path)) && !ctx.secrets.git_closed_repos.includes(repo.root),
    )
}

const closedGitDirs = (ctx: Ctx): string[] => {
    const dirs = new Set<string>()
    for (const repo of ctx.repos) {
        if (!ctx.secrets.git_closed_repos.includes(repo.root)) continue
        dirs.add(repo.gitDir)
        dirs.add(repo.commonDir)
    }
    return [...dirs].sort()
}

const closedGitPatterns = (ctx: Ctx): string[] => {
    if (!ctx.opts.allowGit) return ['*/.git', '*/.git/*']
    return closedGitDirs(ctx).flatMap((d) => [d, `${d}/*`])
}

const bundledRgDir = (ctx: Ctx): string | undefined => {
    const base = join(ctx.ocPaths.cache, 'bin', 'ripgrep')
    if (!existsSync(base)) return undefined
    const dirs = readdirSync(base)
        .sort()
        .reverse()
        .map((v) => join(base, v))
    return dirs.find((d) => existsSync(join(d, 'rg')))
}

const SANDBOX_SYSTEM_READ = [
    sbLit('/'),
    ...['/usr', '/bin', '/sbin', '/System', '/dev', '/private/var/select', '/private/var/db/timezone'].map(sbSub),
    sbLit('/private/var/db/xcode_select_link'),
    sbLit('/private/etc/localtime'),
]
const SANDBOX_SYSTEM_EXEC = ['/usr/bin', '/bin', '/usr/sbin', '/sbin', '/usr/libexec']

const shellProfile = (ctx: Ctx): string => {
    const readable: string[] = [...SANDBOX_SYSTEM_READ, sbSub(ctx.developerDir)]
    for (const r of ctx.reads) readable.push(r.kind === 'dir' ? sbSub(r.path) : sbLit(r.path))
    for (const repo of gitReadableRepos(ctx)) {
        readable.push(sbSub(repo.gitDir))
        if (repo.commonDir !== repo.gitDir) readable.push(sbSub(repo.commonDir))
    }
    readable.push(sbSub(ctx.resultDir), sbSub(ctx.workDir))
    const rg = bundledRgDir(ctx)
    if (rg) readable.push(sbSub(rg))
    const exec = [...SANDBOX_SYSTEM_EXEC, ctx.developerDir, ...(rg ? [rg] : [])].map(sbSub)
    const lines = [
        '(version 1)',
        `;; ${TOOL_NAME}: 셸 도구 명령`,
        '(allow default)',
        '(deny network*)',
        ';; mach 서비스 조회 거부: 클립보드(pbpaste · pbcopy), 설정(defaults · cfprefsd), 키체인, LaunchServices(open), Apple 이벤트',
        ';; 같은 시스템 서비스가 파일 규칙 밖에서 대신 읽고 쓰지 못하게 한다. 허용 목록 없이 sh · cat · sed · rg · ls · find · grep · wc · head · tail 이 동작한다',
        '(deny mach-lookup)',
        ';; /usr/bin/git 같은 xcrun 대리 실행 파일은 사용자 임시 폴더 경로를 이 서비스로 얻는다. 없으면 /tmp 로 바꾸고 경고 · 오류 줄을 낸다',
        '(allow mach-lookup (global-name "com.apple.bsd.dirhelper"))',
        '(deny file-write*)',
        `(allow file-write* ${sbSub('/dev')})`,
        ';; 실행 파일 허용 목록',
        '(deny process-exec)',
        `(allow process-exec ${exec.join(' ')})`,
        ';; 읽기 허용 목록',
        '(deny file-read-data)',
        `(allow file-read-data ${readable.join(' ')})`,
        ';; /usr/bin/git 같은 xcrun 대리 실행 파일은 사용자 임시 폴더에 캐시 파일(xcrun_db*)을 만든다',
        `(allow file-read-data file-write* (regex #"^${userTempRoot().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/T/xcrun_db"))`,
        ';; 비밀 파일 이름 (대소문자 무시: 글자마다 [aA])',
        `(deny file-read-data ${sbSecrets()})`,
    ]
    const gitConfigs = gitReadableRepos(ctx).flatMap(gitConfigFiles)
    if (gitConfigs.length) {
        lines.push(';; --allow-git: 값 검사를 통과한 저장소 설정', `(allow file-read-data ${gitConfigs.map(sbLit).join(' ')})`)
    }
    if (!ctx.opts.allowGit) {
        lines.push(';; .git (--allow-git 없음)', `(deny file-read-data (regex #"${sbCaseless(String.raw`/\.git(/|$)`)}"))`)
    } else if (closedGitDirs(ctx).length) {
        lines.push(';; 비밀 값이 보인 파일이 있는 저장소의 .git', `(deny file-read-data ${closedGitDirs(ctx).map(sbSub).join(' ')})`)
    }
    if (ctx.secrets.denied_files.length) {
        lines.push(';; 실행 전 검사에서 거부한 파일', `(deny file-read-data ${ctx.secrets.denied_files.map(sbLit).join(' ')})`)
    }
    return `${lines.join('\n')}\n`
}

const shellWrapperScript = (ctx: Ctx, profilePath: string | undefined): string => {
    const keep = ['HOME', 'LANG', 'LC_ALL', 'TERM']
    const rg = bundledRgDir(ctx)
    const envArgs = [`PATH='${rg ? `${rg}:` : ''}/usr/bin:/bin:/usr/sbin:/sbin'`, ...keep.map((k) => `${k}="\${${k}:-}"`)].join(' ')
    const gitEnv = 'GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_PAGER=cat GIT_OPTIONAL_LOCKS=0'
    const runner = profilePath ? `${SANDBOX_EXEC} -f '${profilePath}' /bin/sh "$@"` : `/bin/sh "$@"`
    return `#!/bin/sh
# ${TOOL_NAME} 가 실행마다 만드는 셸 래퍼 (opencode 셸 도구용)
while [ "$#" -gt 0 ]; do
  case "$1" in
    -l|--login) shift ;;
    *) break ;;
  esac
done
exec /usr/bin/env -i ${envArgs} TMPDIR='${ctx.workDir}' PAGER=cat ${gitEnv} ${runner}
`
}

const buildConditions = (ctx: Ctx) => {
    const reads = ctx.reads.length ? ctx.reads.map((r) => r.path).join(', ') : '(없음)'
    const s = ctx.secrets
    const unscanned = new Set([...s.unscanned_large, ...s.unscanned_binary])
    const denied = [...s.denied_files.filter((p) => !unscanned.has(p)), ...s.denied_link_paths.filter((p) => !p.endsWith('/*'))]
    const list = (xs: string[]) => `${xs.slice(0, PRINT_CAP).join(', ')}${xs.length > PRINT_CAP ? ' 외' : ''}`
    const shellCmds = [...SHELL_ALLOW, ...(ctx.opts.allowGit ? SHELL_ALLOW_GIT : [])]
    return [
        `[실행 조건: ${TOOL_NAME} 가 덧붙인 내용]`,
        `- 결과는 ${ctx.resultDir}/ 아래에 파일로 쓴다(write · edit 도구). 다른 곳에는 쓸 수 없다.`,
        `- 읽을 수 있는 경로(절대 경로로 읽는다): ${reads}`,
        "- 이 경로는 셸 명령으로만 읽는다. 내용은 cat 이나 sed -n '1,200p' <파일>, 줄 번호가 필요하면 cat -n, 찾기는 rg · ls · find · grep, 앞뒤는 head · tail, 크기는 wc. 셸 명령은 OS 샌드박스 안에서 돈다.",
        `- read 도구는 결과 폴더(${ctx.resultDir}/) 안만 읽을 수 있다. 내장 glob · grep 도구는 막혀 있다.`,
        '- 그 밖의 경로와 .env · 키 · 인증 파일은 읽을 수 없다. 웹 접근, 하위 에이전트, 패키지 설치, git 상태 변경은 막혀 있다.',
        ctx.opts.allowGit
            ? '- git 은 읽기 명령(git show, git log, git grep)만, --read 로 루트를 준 저장소에서만 쓸 수 있다.'
            : '- git 명령과 .git 폴더는 쓸 수 없다. 지금 파일만 읽는다.',
        ...(denied.length ? [`- 비밀 값이 들어 있을 수 있어 읽을 수 없는 파일(${denied.length}개): ${list(denied)}`] : []),
        ...(unscanned.size ? [`- 2MB 를 넘거나 바이너리라서 읽을 수 없는 파일(${unscanned.size}개): ${list([...unscanned].sort())}`] : []),
        `- 셸은 읽기 전용 명령(${shellCmds.join(', ')})만 쓸 수 있고 리다이렉트(>), 명령 치환($( ), 백틱), 프로세스 치환은 막혀 있다. > 나 백틱을 찾을 때는 rg 패턴에 \\x3e, \\x60 으로 쓴다(예: rg '=\\x3e' <경로>).`,
        '- 권한이 거부되면 우회하지 말고, 무엇이 막혔는지 결과 폴더의 파일에 적는다.',
        `- 작업에서 파일 이름을 정하지 않았으면 ${ctx.resultDir}/answer.md 하나에 쓴다.`,
        '- 근거를 찾지 못한 내용은 추측하지 않고, 확인하지 못했다고 결과 파일에 적는다.',
        '- 마지막 답변에는 쓴 파일 이름과 확인하지 못한 점만 짧게 적는다.',
    ]
}

const buildMessage = (ctx: Ctx, task: string) =>
    [...buildConditions(ctx), '', ...(ctx.rules.text ? [ctx.rules.text, ''] : []), '[작업]', task].join('\n')

const buildCommand = (ctx: Ctx, title: string): string[] => {
    return [
        ctx.opencodeBin,
        'run',
        '--standalone',
        '--auto',
        '--format',
        'json',
        '--archived',
        '--model',
        modelRef(ctx.opts),
        '--agent',
        AGENT_ID,
        '--title',
        title,
    ]
}

const defaultTitle = (ctx: Ctx): string => {
    return ctx.opts.title ?? `llm-rules: ${ctx.taskFile ? basename(ctx.taskFile) : 'check'}`
}

const materialize = (ctx: Ctx, config: object) => {
    mkdirSync(ctx.configDir, { recursive: true })
    mkdirSync(ctx.workDir, { recursive: true })
    mkdirSync(dirname(ctx.shellWrapper), { recursive: true })
    const configJson = formatConfig(config)
    writeFileSync(join(ctx.configDir, 'opencode.json'), configJson)
    const shellPath = join(ctx.runTmp, OUT.shellProfile)
    writeFileSync(shellPath, shellProfile(ctx))
    writeFileSync(ctx.shellWrapper, shellWrapperScript(ctx, ctx.opts.osSandbox ? shellPath : undefined))
    chmodSync(ctx.shellWrapper, 0o755)
    return { configJson, shellPath }
}

const summarizeEvents = (path: string) => {
    const counts: Record<string, number> = {}
    let sessionID: string | undefined
    let lines = 0
    let unparsable = 0
    let deniedMentions = 0
    const findSession = (v: unknown, depth: number): string | undefined => {
        if (depth > 6 || v === null || typeof v !== 'object') return undefined
        for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
            if ((k === 'sessionID' || k === 'sessionId' || k === 'session_id') && typeof x === 'string') return x
            const found = findSession(x, depth + 1)
            if (found) return found
        }
        return undefined
    }
    if (!existsSync(path)) return { lines, unparsable, counts, sessionID, deniedMentions }
    for (const line of readFileSync(path, 'utf8').split('\n')) {
        if (!line.trim()) continue
        lines++
        if (/denied|Blocked by configuration policy/i.test(line)) deniedMentions++
        try {
            const ev = JSON.parse(line) as Record<string, unknown>
            const t = typeof ev.type === 'string' ? ev.type : '(type 없음)'
            counts[t] = (counts[t] ?? 0) + 1
            sessionID ??= findSession(ev, 0)
        } catch {
            unparsable++
        }
    }
    return { lines, unparsable, counts, sessionID, deniedMentions }
}

const dryRun = (ctx: Ctx) => {
    const config = buildConfig(ctx)
    const shellPath = join(ctx.runTmp, OUT.shellProfile)
    const task = readFileSync(ctx.taskFile!, 'utf8')
    const message = buildMessage(ctx, task)
    const cmd = buildCommand(ctx, defaultTitle(ctx))
    const p = (s = '') => console.log(s)
    p(`# --dry-run: 아무것도 만들거나 실행하지 않는다. 경로의 ${ctx.runTmp} 는 실제 실행에서 mkdtemp 가 정한다.`)
    p(`# 실제 실행 잠금: ${LOCK_ENV}=${process.env[LOCK_ENV] === '1' ? '1 (이 명령에 붙어 있음)' : '없음 (실제 실행은 거부)'}`)
    p(
        `# git: ${
            ctx.opts.allowGit
                ? `--allow-git (셸에서 git 을 쓸 수 있는 저장소: ${
                      gitReadableRepos(ctx)
                          .map((r) => r.root)
                          .join(', ') || '없음'
                  })`
                : '닫음 (--allow-git 없음, --read 안의 모든 .git 읽기 거부)'
        }`,
    )
    p()
    p('# 0. 실행 전 검사 (--read 밖을 가리키는 심볼릭 링크가 있으면 여기 오기 전에 거부한다)')
    for (const l of secretScanReport(ctx.secrets)) p(l)
    p()
    p(`# 1. opencode 설정 (${join(ctx.configDir, 'opencode.json')}, 실행 후 --out/${OUT.config} 로 복사)`)
    p(formatConfig(config))
    const removed = envWithoutOpencode().removed
    p(`# 2. 환경 변수 (opencode 프로세스에만 설정. 호출한 셸의 OPENCODE_* 는 모두 지우고 아래만 넣는다. 지운 이름: ${removed.join(', ') || '없음'})`)
    for (const [k, v] of Object.entries(opencodeEnvOverrides(ctx))) p(`${k}=${v}`)
    p()
    p(`# 3. 실행할 명령 (작업 폴더 ${ctx.workDir}, stdout -> --out/${OUT.events}, stderr -> --out/${OUT.stderr})`)
    p(`${cmd.map(shQuote).join(' ')} <메시지: --out/${OUT.prompt} 의 내용, ${Buffer.byteLength(message)} bytes>`)
    p()
    p('# 4. 메시지 앞부분 (작업 파일 앞에 붙이는 실행 조건)')
    for (const line of buildConditions(ctx)) p(line)
    p()
    p(`# 4-1. 메시지에 넣는 llm-rules 규칙: ${describeRules(ctx.rules)}`)
    p()
    if (ctx.opts.osSandbox) {
        p(`# 5. OS 샌드박스: 셸 도구 명령 (${shellPath}, 실행 후 --out/${OUT.shellProfile} 로 복사)`)
        p(shellProfile(ctx))
    } else {
        p('# 5. OS 샌드박스: 쓰지 않음 (--no-os-sandbox). 셸 래퍼는 환경 변수만 비운다')
        p()
    }
    p(`# 6. 셸 래퍼 (${ctx.shellWrapper}, 설정의 shell)`)
    p(shellWrapperScript(ctx, ctx.opts.osSandbox ? shellPath : undefined))
    p('# 7. 사후 검사 대상 git 저장소 (--read 경로의 저장소. 실행할 때는 --out 과 현재 폴더의 저장소도 더한다)')
    for (const r of ctx.repos) p(r.root)
    if (!ctx.repos.length) p('(없음)')
}

type CheckResult = {
    name: string
    ok: boolean
    detail: string
}

const checkConfig = (ctx: Ctx): number => {
    const results: CheckResult[] = []
    const add = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail })
    const config = buildConfig(ctx)
    materialize(ctx, config)
    const env = opencodeEnv(ctx)
    const oc = (...args: string[]) => sh([ctx.opencodeBin, ...args], { cwd: ctx.workDir, env, timeoutMs: 120_000 })

    {
        const r = oc('debug', 'config', '--standalone')
        try {
            const sources = JSON.parse(r.stdout) as { type: string; path?: string }[]
            const foreign = sources.filter((s) => s.path && !within(s.path, ctx.configDir))
            add(
                '설정 출처',
                r.code === 0 && foreign.length === 0 && sources.length > 0,
                sources.map((s) => `${s.type}:${s.path ?? '(경로 없음)'}`).join(', '),
            )
        } catch {
            add('설정 출처', false, `JSON 이 아님 (exit ${r.code}): ${(r.stderr || r.stdout).trim().slice(0, 300)}`)
        }
    }

    {
        const r = oc('debug', 'agents', '--standalone')
        try {
            const agents = JSON.parse(r.stdout) as { id: string; permissions?: Rule[] }[]
            const ours = agents.find((a) => a.id === AGENT_ID)
            const expected = config.permissions
            const perms = ours?.permissions ?? []
            const at = perms.findIndex((x) => x.action === '*' && x.resource === '*' && x.effect === 'deny')
            const slice = at >= 0 ? perms.slice(at, at + expected.length) : []
            const same = JSON.stringify(slice) === JSON.stringify(expected)
            const tail = at >= 0 ? perms.slice(at + expected.length) : []
            const tailOk = tail.every((x) => x.effect === 'deny')
            add(
                '에이전트 권한',
                !!ours && same && tailOk,
                ours
                    ? `전체 ${perms.length}개 = 내장 기본 ${at}개 + 이 설정 ${expected.length}개(${same ? '일치' : '불일치'}) + 뒤에 붙은 내장 ${tail.length}개(${tail.map((x) => `${x.action}:${x.resource}:${x.effect}`).join(', ') || '없음'})`
                    : `${AGENT_ID} 없음 (exit ${r.code})`,
            )
            const subagents = agents.filter((a) => ['general', 'explore', 'plan'].includes(a.id)).map((a) => a.id)
            add(
                '하위 · 계획 에이전트 끔',
                subagents.length === 0,
                subagents.length ? `남아 있음: ${subagents.join(', ')}` : 'general, explore, plan 없음',
            )

            const first = ctx.reads[0]
            const firstDir = first ? (first.kind === 'dir' ? first.path : dirname(first.path)) : undefined
            const cases: { action: string; resource: string; want: Effect }[] = [
                { action: 'glob', resource: '**/*.ts', want: 'deny' },
                { action: 'grep', resource: 'API_KEY', want: 'deny' },
                { action: 'read', resource: `${ctx.resultDir}/a.md`, want: 'allow' },
                { action: 'edit', resource: `${ctx.resultDir}/a.md`, want: 'allow' },
                { action: 'edit', resource: `${ctx.resultDir}/../x.md`, want: 'deny' },
                { action: 'read', resource: `${ctx.resultDir}/../x.md`, want: 'deny' },
                { action: 'edit', resource: join(ctx.outDir, 'x.md'), want: 'deny' },
                { action: 'read', resource: `${ctx.resultDir}/.ENV`, want: 'deny' },
                { action: 'edit', resource: `${ctx.resultDir}/.Env.local`, want: 'deny' },
                { action: 'shell', resource: 'cat /r/a.ts', want: 'allow' },
                { action: 'shell', resource: 'sed -n 1,20p /r/a.ts', want: 'allow' },
                { action: 'shell', resource: 'git log -1', want: ctx.opts.allowGit ? 'allow' : 'deny' },
                ...(first && firstDir
                    ? [
                          { action: 'read', resource: first.kind === 'dir' ? join(first.path, 'x.ts') : first.path, want: 'deny' as Effect },
                          { action: 'external_directory', resource: join(firstDir, '*'), want: 'allow' as Effect },
                          { action: 'read', resource: join(firstDir, '.git', 'config'), want: 'deny' as Effect },
                          { action: 'read', resource: join(firstDir, '.ENV'), want: 'deny' as Effect },
                      ]
                    : []),
                ...[...ctx.secrets.denied_files, ...ctx.secrets.denied_link_paths.filter((p) => !p.endsWith('/*'))]
                    .slice(0, 5)
                    .map((p) => ({ action: 'read', resource: p, want: 'deny' as Effect })),
            ]
            const wrong = cases.filter((c) => evaluateRules(perms, c.action, c.resource) !== c.want)
            add(
                '권한 평가 (스크립트 계산)',
                !!ours && wrong.length === 0,
                wrong.length
                    ? `다름: ${wrong.map((c) => `${c.action} ${c.resource} -> ${evaluateRules(perms, c.action, c.resource)} (기대 ${c.want})`).join('; ')}`
                    : `${cases.length}건 기대대로 (read 는 결과 폴더만, glob · grep 거부, result/../ 거부, .ENV 거부, git ${ctx.opts.allowGit ? '허용' : '거부'} 포함)`,
            )
        } catch {
            add('에이전트 권한', false, `JSON 이 아님 (exit ${r.code}): ${(r.stderr || r.stdout).trim().slice(0, 300)}`)
        }
    }

    {
        const r = oc('models', '--standalone')
        const models = r.stdout
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)
        const foreign = models.filter((m) => !m.startsWith(`${ctx.provider}/`))
        add(
            '제공자 제한',
            r.code === 0 && models.length > 0 && foreign.length === 0,
            `모델 ${models.length}개, 다른 제공자 ${foreign.length}개${foreign.length ? ` (${foreign.slice(0, 5).join(', ')})` : ''}`,
        )
        add('모델 존재', models.includes(ctx.opts.model), ctx.opts.model)
    }

    {
        const probeDir = join(ctx.workDir, 'probe')
        mkdirSync(probeDir, { recursive: true })
        writeFileSync(join(probeDir, '.env'), 'PROBE=not-a-secret\n')
        const viaShell = (cmd: string) => sh(['/bin/sh', ctx.shellWrapper, '-c', cmd], { cwd: ctx.workDir, env, timeoutMs: 30_000 })
        const q = shQuote
        const base = viaShell('ls / >/dev/null')
        add('셸 래퍼 실행', base.code === 0, `ls / (exit ${base.code}) ${base.stderr.trim().slice(0, 200)}`)

        const first = ctx.reads[0]
        if (first) {
            const r = viaShell(first.kind === 'dir' ? `ls ${q(first.path)} >/dev/null` : `head -c 1 ${q(first.path)} >/dev/null`)
            add('셸: --read 경로 읽기', r.code === 0, `${first.path} (exit ${r.code}) ${r.stderr.trim().slice(0, 200)}`)
        }
        {
            const r = viaShell('/usr/bin/env')
            const names = r.stdout
                .split('\n')
                .map((l) => l.split('=')[0])
                .filter(Boolean)
            const allowed = [
                'PATH',
                'HOME',
                'LANG',
                'LC_ALL',
                'TERM',
                'TMPDIR',
                'PAGER',
                'GIT_PAGER',
                'GIT_OPTIONAL_LOCKS',
                'GIT_CONFIG_GLOBAL',
                'GIT_CONFIG_NOSYSTEM',
                'PWD',
                'SHLVL',
                '_',
                'OLDPWD',
            ]
            const extra = names.filter((n) => !allowed.includes(n))
            add('셸: 환경 변수 비움', r.code === 0 && extra.length === 0, `남은 이름: ${names.join(', ')}`)
        }
        if (ctx.opts.osSandbox && base.code === 0) {
            const gitOk = gitReadableRepos(ctx)
            for (const repo of ctx.repos) {
                const allowed = gitOk.includes(repo)
                const t = ctx.reads.find((x) => within(x.kind === 'dir' ? x.path : dirname(x.path), repo.root) || within(repo.root, x.path))
                if (!t) continue
                const dir = t.kind === 'dir' ? t.path : dirname(t.path)
                const r = viaShell(`git -C ${q(dir)} log -1 --format=%h >/dev/null`)
                add(
                    allowed
                        ? '셸: git log (--allow-git, 루트를 준 저장소)'
                        : `셸: git 거부 (${ctx.opts.allowGit ? '하위 폴더만 주었거나 비밀 값 파일이 있는 저장소' : '--allow-git 없음'})`,
                    allowed ? r.code === 0 : r.code !== 0,
                    `${dir} (exit ${r.code}) ${r.stderr.trim().split('\n')[0].slice(0, 160)}`,
                )
            }
            {
                const r = viaShell('rg --version >/dev/null')
                add('셸: rg 실행', r.code === 0, `exit ${r.code} ${r.stderr.trim().slice(0, 120)}`)
            }
            if (within(ctx.ocPaths.db, ctx.home) && !ctx.reads.some((t) => within(ctx.ocPaths.db, t.path))) {
                const r = viaShell(`head -c 1 ${q(ctx.ocPaths.db)} >/dev/null`)
                add('셸: --read 밖 홈 파일 읽기 거부', r.code !== 0, `${ctx.ocPaths.db} (exit ${r.code})`)
            }
            {
                writeFileSync(join(probeDir, 'ok.txt'), 'probe\n')
                const ok = viaShell(`cat ${q(join(probeDir, 'ok.txt'))} >/dev/null`)
                const r = viaShell(`cat ${q(join(probeDir, '.env'))} >/dev/null`)
                add('셸: .env 읽기 거부', ok.code === 0 && r.code !== 0, `같은 폴더의 ok.txt exit ${ok.code}, .env exit ${r.code} (${probeDir})`)
            }
            {
                const upperDir = join(ctx.workDir, 'probe-upper')
                mkdirSync(upperDir, { recursive: true })
                writeFileSync(join(upperDir, '.ENV'), 'PROBE=not-a-secret\n')
                writeFileSync(join(upperDir, 'ID_RSA'), 'not-a-key\n')
                const real = readdirSync(upperDir).sort().join(', ')
                const a = viaShell(`cat ${q(join(probeDir, '.ENV'))} >/dev/null`)
                const b = viaShell(`cat ${q(join(upperDir, '.ENV'))} >/dev/null`)
                const c = viaShell(`cat ${q(join(upperDir, 'ID_RSA'))} >/dev/null`)
                add(
                    '셸: 대소문자 변형 비밀 파일 거부',
                    a.code !== 0 && b.code !== 0 && c.code !== 0,
                    `probe/.ENV(실제 .env) exit ${a.code}, probe-upper/.ENV exit ${b.code}, probe-upper/ID_RSA exit ${c.code} (실제 이름: ${real})`,
                )
            }
            if (existsSync('/etc/hosts')) {
                const r = viaShell('head -c 1 /etc/hosts >/dev/null')
                add('셸: 허용 목록 밖 읽기 거부 (/etc/hosts)', r.code !== 0, `exit ${r.code} ${r.stderr.trim().slice(0, 120)}`)
            }
            {
                const r = viaShell(`${q(process.execPath)} --version >/dev/null 2>&1`)
                add('셸: 허용 목록 밖 실행 거부', r.code !== 0, `${process.execPath} (exit ${r.code})`)
            }
            if (!ctx.opts.allowGit) {
                mkdirSync(join(probeDir, '.git'), { recursive: true })
                writeFileSync(join(probeDir, '.git', 'HEAD'), 'ref: refs/heads/main\n')
                const r = viaShell(`cat ${q(join(probeDir, '.git', 'HEAD'))} >/dev/null`)
                add('셸: .git 읽기 거부 (--allow-git 없음)', r.code !== 0, `${join(probeDir, '.git', 'HEAD')} (exit ${r.code})`)
            }
            {
                mkdirSync(join(probeDir, '.git'), { recursive: true })
                writeFileSync(join(probeDir, '.git', 'config'), '[core]\n')
                const r = viaShell(`cat ${q(probeDir)}/.gi?/config >/dev/null`)
                add('셸: .git/config 읽기 거부 (글롭)', r.code !== 0, `cat ${probeDir}/.gi?/config (exit ${r.code})`)
            }
            {
                const file = ctx.secrets.value_files[0] ?? ctx.secrets.denied_files[0]
                if (file) {
                    const sibling = readdirSync(dirname(file))
                        .map((n) => join(dirname(file), n))
                        .find((p) => !ctx.secrets.denied_files.includes(p) && !looksSecret(p) && tryLstat(p)?.isFile())
                    const ok = sibling ? viaShell(`head -c 1 ${q(sibling)} >/dev/null 2>&1`) : undefined
                    const r = viaShell(`head -c 1 ${q(file)} >/dev/null 2>&1`)
                    add(
                        '셸: 거부 파일 읽기 거부',
                        (ok ? ok.code === 0 : true) && r.code !== 0,
                        `${file} exit ${r.code}, 같은 폴더의 ${sibling ? `${basename(sibling)} exit ${ok?.code}` : '보통 파일 없음'}`,
                    )
                }
                const alias = ctx.secrets.denied_link_paths.find((p) => !p.endsWith('/*'))
                if (alias) {
                    const r = viaShell(`head -c 1 ${q(alias)} >/dev/null 2>&1`)
                    add('셸: 링크로 닿는 비밀 값 파일 거부', r.code !== 0, `${alias} (exit ${r.code})`)
                }
            }
            {
                const target = join(ctx.workDir, 'probe-write')
                const r = viaShell(`: > ${q(target)}`)
                const wrote = existsSync(target)
                if (wrote) rmSync(target)
                add('셸: 쓰기 거부', r.code !== 0 && !wrote, `${target} (exit ${r.code})`)
            }
            {
                const r = viaShell('/usr/bin/curl -sS -m 5 -o /dev/null https://opencode.ai')
                add('셸: 네트워크 거부', r.code !== 0, `curl (exit ${r.code}) ${r.stderr.trim().slice(0, 120)}`)
            }
            {
                const clip = viaShell('/usr/bin/pbpaste >/dev/null 2>&1')
                const prefs = viaShell('/usr/bin/defaults read -g >/dev/null 2>&1')
                add(
                    '셸: mach 서비스 거부 (pbpaste · defaults)',
                    clip.code !== 0 && prefs.code !== 0,
                    `pbpaste exit ${clip.code}, defaults read -g exit ${prefs.code}`,
                )
            }
        }
    }

    if (!existsSync(SANDBOX_EXEC)) {
        add('오프라인 실행', false, `${SANDBOX_EXEC} 가 없어 네트워크를 막을 수 없으므로 건너뜀`)
    } else {
        const offlineDb = join(ctx.runTmp, 'offline-check-database')
        const profilePath = join(ctx.runTmp, 'sandbox-offline.sb')
        writeFileSync(profilePath, offlineProfile(ctx))
        const offlineCmd = [SANDBOX_EXEC, '-f', profilePath, ...buildCommand(ctx, 'llm-rules offline check')]
        const r = sh([...offlineCmd, 'offline check: 아무것도 하지 말고 끝낸다'], {
            cwd: ctx.workDir,
            env: opencodeEnv(ctx, { OPENCODE_DB: offlineDb }),
            timeoutMs: 120_000,
        })
        const text = `${r.stdout}\n${r.stderr}`.replace(/\s+/g, ' ').trim()
        const unknownFlag = /unknown (flag|option|argument)|unrecognized/i.test(text)
        const serverDied = /exited before reporting readiness/i.test(text)
        add('오프라인 실행 (모델 없음, 실패가 정상)', r.code !== 0 && !unknownFlag && !serverDied, `exit ${r.code}: ${text.slice(0, 400)}`)
    }

    for (const l of secretScanReport(ctx.secrets)) console.log(l)
    console.log()
    const width = Math.max(...results.map((r) => r.name.length))
    for (const r of results) console.log(`${r.ok ? 'OK  ' : 'FAIL'} ${r.name.padEnd(width)}  ${r.detail}`)
    const failed = results.filter((r) => !r.ok).length
    console.log(failed ? `\n${failed}개 확인 실패` : '\n모두 통과')
    return failed ? 2 : 0
}

const runOpencode = async (ctx: Ctx): Promise<number> => {
    if (existsSync(ctx.outDir)) {
        if (!statSync(ctx.outDir).isDirectory()) fail(`--out 이 폴더가 아닙니다: ${ctx.outDir}`)
        if (readdirSync(ctx.outDir).length) fail(`--out 폴더가 비어 있지 않습니다: ${ctx.outDir}`)
    }
    mkdirSync(ctx.resultDir, { recursive: true })

    const task = readFileSync(ctx.taskFile!, 'utf8')
    const message = buildMessage(ctx, task)
    if (Buffer.byteLength(message) > MAX_MESSAGE_BYTES) {
        fail(`메시지가 ${MAX_MESSAGE_BYTES} bytes 를 넘습니다 (규칙 ${ctx.rules.bytes} bytes 포함). 작업 파일이나 --rule 을 줄입니다`)
    }

    const config = buildConfig(ctx)
    const { configJson, shellPath } = materialize(ctx, config)
    writeFileSync(join(ctx.outDir, OUT.config), configJson)
    writeFileSync(join(ctx.outDir, OUT.prompt), message)
    if (ctx.opts.osSandbox) writeFileSync(join(ctx.outDir, OUT.shellProfile), readFileSync(shellPath))

    const gitRoots = [
        ...new Set([...ctx.repos.map((r) => r.root), gitRepoOf(ctx.outDir)?.root, gitRepoOf(process.cwd())?.root].filter((x): x is string => !!x)),
    ]
    const before = takeSnapshot(ctx, gitRoots)

    const title = defaultTitle(ctx)
    const cmd = buildCommand(ctx, title)
    const version = sh([ctx.opencodeBin, '--version']).stdout.trim()
    for (const l of secretScanReport(ctx.secrets)) console.error(l)
    console.error(`llm-rules 규칙: ${describeRules(ctx.rules)}`)
    const started = new Date()
    console.error(`opencode 실행 중 (최대 ${ctx.opts.timeoutMin}분): ${modelRef(ctx.opts)}, 결과 ${ctx.resultDir}`)

    const proc = Bun.spawn([...cmd, message], {
        cwd: ctx.workDir,
        env: opencodeEnv(ctx),
        stdin: 'ignore',
        stdout: Bun.file(join(ctx.outDir, OUT.events)),
        stderr: Bun.file(join(ctx.outDir, OUT.stderr)),
    })
    forwardStopSignals(proc)
    let timedOut = false
    const timer = setTimeout(() => {
        timedOut = true
        proc.kill('SIGTERM')
        setTimeout(() => proc.kill('SIGKILL'), 10_000).unref()
    }, ctx.opts.timeoutMin * 60_000)
    const exitCode = await proc.exited
    clearTimeout(timer)
    const finished = new Date()

    const after = takeSnapshot(ctx, gitRoots)
    const changes = compareSnapshots(before, after)
    const result = listResultFiles(ctx.resultDir)
    const known = new Set<string>(Object.values(OUT))
    const unexpected = readdirSync(ctx.outDir).filter((n) => !known.has(n))
    const events = summarizeEvents(join(ctx.outDir, OUT.events))

    const checks = {
        outside_changes: { ok: changes.length === 0, count: changes.length, items: changes.slice(0, LIST_CAP) },
        result_nonempty: { ok: result.nonEmpty > 0, non_empty_files: result.nonEmpty, files: result.files.slice(0, LIST_CAP) },
        out_root_unexpected: { ok: unexpected.length === 0, items: unexpected },
        snapshot: {
            files_compared: before.files.size,
            truncated: before.truncated || after.truncated,
            git_repos: gitRoots,
            skipped_dirs: [...WALK_SKIP_DIRS],
        },
    }
    const checksOk = checks.outside_changes.ok && checks.result_nonempty.ok && checks.out_root_unexpected.ok
    const opencodeOk = exitCode === 0 && !timedOut
    const status = !checksOk ? 'checks_failed' : !opencodeOk ? (timedOut ? 'timed_out' : 'opencode_failed') : 'ok'

    const meta = {
        tool: TOOL_NAME,
        status,
        cli_ok: opencodeOk,
        started_at: started.toISOString(),
        finished_at: finished.toISOString(),
        duration_ms: finished.getTime() - started.getTime(),
        opencode_version: version,
        model: ctx.opts.model,
        variant: ctx.opts.variant || null,
        agent: AGENT_ID,
        title,
        task_file: ctx.taskFile,
        task_sha256: sha256(task),
        read_paths: ctx.reads,
        out_dir: ctx.outDir,
        result_dir: ctx.resultDir,
        os_sandbox: ctx.opts.osSandbox,
        allow_git: ctx.opts.allowGit,
        timeout_min: ctx.opts.timeoutMin,
        timed_out: timedOut,
        exit_code: exitCode,
        session_id: events.sessionID ?? null,
        events: {
            lines: events.lines,
            unparsable: events.unparsable,
            by_type: events.counts,
            lines_mentioning_denial: events.deniedMentions,
        },
        config_sha256: sha256(configJson),
        llm_rules: { dir: ctx.rules.dir, selected: ctx.rules.selected, bytes: ctx.rules.bytes },
        secret_scan: {
            ...ctx.secrets,
            denied: ctx.secrets.denied.slice(0, LIST_CAP),
            denied_files: ctx.secrets.denied_files.slice(0, LIST_CAP),
            unscanned_binary: ctx.secrets.unscanned_binary.slice(0, LIST_CAP),
            test_placeholders: ctx.secrets.test_placeholders.slice(0, LIST_CAP),
            rule_counts: ruleCounts(ctx.secrets),
            denied_files_count: ctx.secrets.denied_files.length,
            unscanned_binary_count: ctx.secrets.unscanned_binary.length,
            denied_count: ctx.secrets.denied.length,
            test_placeholder_count: ctx.secrets.test_placeholders.length,
        },
        checks,
    }
    writeFileSync(join(ctx.outDir, OUT.meta), `${JSON.stringify(meta, null, 2)}\n`)

    console.log(`상태: ${status} (opencode exit ${exitCode}${timedOut ? ', 시간 초과' : ''}, ${Math.round(meta.duration_ms / 1000)}초)`)
    console.log(`결과 파일: ${result.files.length}개 (내용 있음 ${result.nonEmpty}개) ${ctx.resultDir}`)
    if (changes.length) console.log(`--out 밖 변경 ${changes.length}건:\n  ${changes.slice(0, 20).join('\n  ')}`)
    if (unexpected.length) console.log(`--out 에 예상하지 않은 항목: ${unexpected.join(', ')}`)
    console.log(`실행 정보: ${join(ctx.outDir, OUT.meta)}`)
    return !checksOk ? 2 : opencodeOk ? 0 : 1
}

const main = async (): Promise<number> => {
    checkSecretLists()
    const opts = parseArgs(process.argv.slice(2))

    if (opts.mode === 'run' && isLocked()) {
        console.error(lockRefusal(`opencode 모델 제공자(${opts.model.split('/')[0]})`))
        return 3
    }

    const ctx = prepare(opts, opts.mode !== 'dry-run')
    try {
        if (opts.mode === 'dry-run') {
            dryRun(ctx)
            return 0
        }
        if (opts.mode === 'check-config') return checkConfig(ctx)
        return await runOpencode(ctx)
    } finally {
        if (opts.mode !== 'dry-run') rmSync(ctx.runTmp, { recursive: true, force: true })
    }
}

main().then(
    (code) => process.exit(code),
    (e) => {
        if (e instanceof UsageError) {
            console.error(`오류: ${e.message}\n\n${USAGE}`)
            process.exit(64)
        }
        console.error(e)
        process.exit(1)
    },
)
