#!/usr/bin/env bun
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import {
    type GitRepo,
    type ReadTarget,
    type ReadWalk,
    type SecretScan,
    LIST_CAP,
    LOCK_ENV,
    PRINT_CAP,
    SECRET_FILES,
    SECRET_REGEX,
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

const DEFAULT_MODEL = '{{MODEL_AGY}}'
const DEFAULT_TIMEOUT_MIN = 30
const EFFORT_PATTERN = /^[a-z]+$/
const TOOL_NAME = 'llm-rules-delegate agy'
const MAX_MESSAGE_BYTES = 200 * 1024
const AGENT_MODE = 'accept-edits'
const TOOL_PERMISSION = 'request-review'
const LOCAL_CMD_TIMEOUT_MS = 90_000

const OUT = {
    result: 'result',
    response: 'response.json',
    stderr: 'stderr.log',
    meta: 'meta.json',
    settings: 'agy.settings.json',
    prompt: 'prompt.md',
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
    ...GIT_MUTATING.map((v) => `git ${v}`),
    'npm',
    'npx',
    'pnpm',
    'pnpx',
    'yarn',
    'bun',
    'bunx',
    'deno',
    'node',
    'pip',
    'pip3',
    'pipx',
    'uv',
    'poetry',
    'python',
    'python3',
    'brew',
    'cargo',
    'go',
    'gem',
    'bundle',
    'composer',
    'curl',
    'wget',
    'nc',
    'ncat',
    'telnet',
    'ssh',
    'scp',
    'sftp',
    'rsync',
    'ftp',
    'http',
    'https',
    'rm',
    'mv',
    'cp',
    'ln',
    'chmod',
    'touch',
    'mkdir',
    'tee',
    'dd',
    'sudo',
    'xargs',
    'env',
    'printenv',
    'sh',
    'bash',
    'zsh',
    'eval',
    'exec',
    'osascript',
    'open',
]

const COMMAND_DENY_REGEX = [
    '.*(>|\\$\\(|`|<\\().*',
    String.raw`find .*-(exec|execdir|ok|okdir|delete|fprint|fprint0|fprintf|fls)( .*)?`,
    String.raw`-(exec|execdir|ok|okdir|delete|fprint|fprint0|fprintf|fls)`,
    String.raw`rg .*--(pre|hostname-bin).*`,
    String.raw`--(pre|hostname-bin)(=.*)?`,
    String.raw`git .*--(output|ext-diff|textconv|open-files-in-pager).*`,
    String.raw`--(output|ext-diff|textconv|open-files-in-pager)(=.*)?`,
    String.raw`git grep .*-O.*`,
    String.raw`sed( .*)? (-[A-Za-z]*[iIf]\S*|--(in-place|file)(=\S*)?)( .*)?`,
    String.raw`sed(\s[\s\S]*)?[\s0-9$,;{}!'"/][gpIiMm0-9]*\s*[wW]([\s/.~'"][\s\S]*)?`,
    String.raw`tail( .*)? (-[A-Za-z0-9]*[fF][A-Za-z0-9]*|--follow(=\S*)?)( .*)?`,
    String.raw`--follow(=.*)?`,
]

const COMMAND_RULE_SAMPLES: { cmd: string; want: 'allow' | 'deny' }[] = [
    ...[
        'ls -la /r',
        'cat /r/a.ts',
        'cat -n /r/a.ts',
        'sed -n 1,20p /r/a.ts',
        "sed -n '1,20p' /r/www/admin/src/pages/workflow.tsx",
        "sed -n '/^import/,/^$/p' /r/a.ts",
        "sed -n '/window/p' /r/www/a.ts",
        'sed -n 5p /r/w-list.tsx',
        'grep -rn "import" /r',
        'grep -F -n x /r/a.ts',
        'grep -n -f /r/patterns.txt /r/a.ts',
        "rg -n -F 'a.b' /r",
        'rg process.env /r',
        'wc -l /r/a.ts',
        'head -n 40 /r/a.ts',
        'tail -n 20 /r/a.ts',
        'tail -20 /r/conf.ts',
        "find /r -name '*.ts' -type f",
        'ls /r | head -5',
        'grep -rn foo /r | wc -l',
    ].map((cmd) => ({ cmd, want: 'allow' as const })),
    ...[
        'cat /r/a.md > /r/b.md',
        'cat /r/a.md >> /tmp/x',
        'grep -rn x /r 2>/tmp/x',
        'ls $(echo /)',
        'cat `echo /etc/hosts`',
        'cat <(ls /)',
        'cat /r/a.md | sh',
        'cat /r/a.md | xargs rm',
        'ls /r; rm -rf /r',
        'ls /r && curl https://example.com',
        'env',
        'bash -c ls',
        'find /r -name x -exec rm {} ;',
        'find /r -delete',
        'rg --pre cat x /r',
        'rg --hostname-bin=/tmp/x foo /r',
        'sed -n -i s/a/b/ /r/a.ts',
        'sed -ni s/a/b/ /r/a.ts',
        'sed -n -i.bak s/a/b/ /r/a.ts',
        "sed -n -I '' s/a/b/ /r/a.ts",
        'sed -n -f /r/s.sed /r/a.ts',
        "sed -n '1,5w /tmp/x' /r/a.ts",
        "sed -n 'w /tmp/x' /r/a.ts",
        "sed -n 's/a/b/w /tmp/x' /r/a.ts",
        "sed -n 's/a/b/gw /tmp/x' /r/a.ts",
        "sed -n '1w/tmp/x' /r/a.ts",
        "sed -n '$ W /tmp/x' /r/a.ts",
        "sed -n '1p\nw /tmp/x' /r/a.ts",
        'tail -f /r/a.log',
        'tail -n 5 -F /r/a.log',
        'tail -n5f /r/a.log',
        'tail -fn5 /r/a.log',
        'tail --follow /r/a.log',
        'tail --follow=name /r/a.log',
        'git log --output=/tmp/x',
        'git show --ext-diff HEAD',
        'git grep -O foo',
    ].map((cmd) => ({ cmd, want: 'deny' as const })),
]

const ENV_DROP_PREFIXES = ['AGY_', 'GEMINI_', 'GOOGLE_GENAI_', 'GOOGLE_GEMINI_', 'GOOGLE_CLOUD_', 'GOOGLE_APPLICATION_CREDENTIALS', LOCK_ENV]

const NETWORK_DENY = ['read_url(*)', 'execute_url(*)', 'download_url(*)', 'mcp(*)']

const COMPLEMENT_TOPS = ['/Users', '/private/tmp']
const WHOLE_DENY = ['/Volumes']

type Mode = 'run' | 'dry-run' | 'check-config'
type Options = {
    mode: Mode
    task?: string
    out?: string
    reads: string[]
    model: string
    effort: string
    title?: string
    timeoutMin: number
    allowGit: boolean
    rules: string[]
    rulesDir: string
    isRulesDisabled: boolean
}
type DenyEntry = {
    rule: string
    reason: string
}
type Ctx = {
    opts: Options
    home: string
    agyBin: string
    taskFile?: string
    outDir: string
    resultDir: string
    reads: ReadTarget[]
    walk: ReadWalk
    runTmp: string
    settingsPath: string
    repos: GitRepo[]
    secrets: SecretScan
    unexpressible: string[]
    rules: RulesPlan
}

const USAGE = `사용법: bun ${import.meta.path} --task <프롬프트 파일> --out <출력 폴더> [옵션]

  --task <파일>        모델에게 줄 작업 지시 (실행 · --dry-run 에 필요)
  --out <폴더>         출력 폴더. 없거나 비어 있어야 하고 git 저장소 밖이어야 한다. 모델은 <폴더>/result/ 에만 쓴다
  --read <경로>        모델이 읽을 수 있는 파일 · 폴더 (여러 번 지정)
  --model <id>         기본 ${DEFAULT_MODEL} (\`agy models\` 의 이름)
  --effort <단계>      \`agy --help\` 의 --effort 값. 기본은 넘기지 않음
  --title <제목>       meta.json 에 남길 제목 (기본: 작업 파일 이름)
  --timeout-min <분>   제한 시간 (기본 ${DEFAULT_TIMEOUT_MIN}). agy --print-timeout 과 이 스크립트의 종료 타이머에 함께 쓴다
  --rule <이름>        경로가 맞지 않아도 넣을 llm-rules 도메인 규칙 (여러 번 지정, 예: frontend)
  --rules-dir <폴더>   llm-rules 규칙 폴더 (기본 ${DEFAULT_RULES_DIR})
  --no-rules           llm-rules 규칙을 메시지에 넣지 않는다
  --dry-run            세션 설정 · 명령 · 메시지 머리말 · 넣을 규칙을 출력만 한다
  --check-config       모델을 부르지 않고 agy 가 세션 설정을 어떻게 읽었는지 확인한다
  --allow-git          루트를 --read 로 준 저장소의 .git 을 열고 git show · log · grep 을 허용한다.
                       옛 커밋과 지운 파일은 비밀 값 검사를 하지 않으므로 이력이 꼭 필요할 때만 쓴다

실제 실행은 실행 명령 앞에 ${LOCK_ENV}=1 을 붙일 때만 한다 (셸 프로필에는 넣지 않는다).
종료 코드: 0 성공, 1 agy 실패 · 시간 초과, 2 사후 검사 실패, 3 잠금, 64 인자 · --read · 규칙 검사 거부`

const parseArgs = (argv: string[]): Options => {
    const o: Options = {
        mode: 'run',
        reads: [],
        model: DEFAULT_MODEL,
        effort: '',
        timeoutMin: DEFAULT_TIMEOUT_MIN,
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
            case '--effort':
                o.effort = val()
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
    if (!/^[\w.-]+$/.test(o.model)) fail(`--model 이름이 올바르지 않습니다: ${o.model}`)
    if (o.effort && !EFFORT_PATTERN.test(o.effort)) fail(`--effort 값이 올바르지 않습니다: ${o.effort}`)
    if (!Number.isFinite(o.timeoutMin) || o.timeoutMin <= 0) fail('--timeout-min 은 양수여야 합니다')
    if (o.isRulesDisabled && o.rules.length) fail('--no-rules 와 --rule 은 함께 쓸 수 없습니다')
    return o
}

const findAgy = (): string => {
    const bin = Bun.which('agy') ?? (existsSync(join(homedir(), '.local/bin/agy')) ? join(homedir(), '.local/bin/agy') : undefined)
    if (!bin) fail('agy 를 PATH 와 ~/.local/bin 에서 찾지 못했습니다')
    return bin
}

const agyEnv = (): { env: Record<string, string>; removed: string[] } => {
    const env: Record<string, string> = {}
    const removed: string[] = []
    for (const [k, v] of Object.entries(process.env)) {
        if (v === undefined) continue
        if (ENV_DROP_PREFIXES.some((p) => k.startsWith(p))) removed.push(k)
        else env[k] = v
    }
    return { env, removed: removed.sort() }
}

const agyDataDirs = (home: string): string[] => {
    return [join(home, '.gemini')]
}

const userTempRoot = (): string => {
    const t = realpathSync(tmpdir())
    return basename(t) === 'T' ? dirname(t) : t
}

const prepare = (opts: Options, createTmp: boolean): Ctx => {
    const home = realpathSync(homedir())
    const agyBin = findAgy()

    const outDir = absPath(opts.out!)
    assertPlainPath(outDir, '--out')
    if (outDir === '/' || within(home, outDir)) fail(`--out 은 홈 폴더나 그 위를 줄 수 없습니다: ${outDir}`)
    for (const d of agyDataDirs(home)) if (within(outDir, d) || within(d, outDir)) fail(`--out 이 agy 데이터 폴더와 겹칩니다: ${outDir}`)
    {
        let probe = outDir
        while (!existsSync(probe)) probe = dirname(probe)
        const repo = gitRepoOf(probe)
        if (repo) fail(`--out 이 git 저장소(${repo.root}) 안에 있습니다. 저장소 밖(예: 작업 scratchpad)을 주세요`)
    }
    const resultDir = join(outDir, OUT.result)

    let taskFile: string | undefined
    if (opts.task) {
        taskFile = absPath(opts.task)
        if (!existsSync(taskFile) || !statSync(taskFile).isFile()) fail(`--task 파일이 없습니다: ${taskFile}`)
        if (statSync(taskFile).size === 0) fail(`--task 파일이 비었습니다: ${taskFile}`)
    }

    const { targets: reads, walk } = resolveReads(opts.reads, home, outDir, {
        collectNames: true,
        extraCheck: (p) => {
            for (const d of agyDataDirs(home)) if (within(p, d) || within(d, p)) fail(`--read 가 agy 데이터 폴더와 겹칩니다: ${p}`)
            if (/[()]/.test(p)) fail(`--read 경로에 괄호가 있어 권한 규칙으로 적을 수 없습니다: ${p}`)
        },
    })

    const repos: GitRepo[] = []
    for (const t of reads) {
        const repo = gitRepoOf(t.kind === 'dir' ? t.path : dirname(t.path))
        if (repo && !repos.some((x) => x.root === repo.root)) repos.push(repo)
    }
    const secrets = scanSecrets(walk, repos)
    if (opts.allowGit) scanGitConfigs(secrets, repos)
    const rules = planRules(
        { dir: absPath(opts.rulesDir), requested: opts.rules, isDisabled: opts.isRulesDisabled || opts.mode === 'check-config' },
        toRulePaths(
            walk.files,
            repos.map((repo) => repo.root),
        ),
    )

    const runTmp = createTmp ? realpathSync(mkdtempSync(join(tmpdir(), 'llm-rules-agy-'))) : join(realpathSync(tmpdir()), 'llm-rules-agy-XXXXXX')
    const settingsPath = join(runTmp, 'settings.json')

    return { opts, home, agyBin, taskFile, outDir, resultDir, reads, walk, runTmp, settingsPath, repos, secrets, unexpressible: [], rules }
}

const listDir = (d: string): string[] => {
    try {
        return readdirSync(d)
            .sort()
            .map((n) => join(d, n))
    } catch {
        return []
    }
}

const complementPaths = (top: string, keeps: string[]): string[] => {
    const out: string[] = []
    if (!existsSync(top) || keeps.some((k) => within(top, k))) return out
    const visit = (dir: string) => {
        for (const c of listDir(dir)) {
            if (keeps.some((k) => within(c, k))) continue
            if (keeps.some((k) => within(k, c))) {
                const st = tryLstat(c)
                if (st?.isDirectory() && !st.isSymbolicLink()) visit(c)
                continue
            }
            out.push(c)
        }
    }
    visit(top)
    return out
}

const gitReadableRepos = (ctx: Ctx): GitRepo[] => {
    if (!ctx.opts.allowGit) return []
    return ctx.repos.filter(
        (repo) => ctx.reads.some((r) => r.kind === 'dir' && within(repo.root, r.path)) && !ctx.secrets.git_closed_repos.includes(repo.root),
    )
}

const secretCommandRegex = (rx: string): string => {
    let body = rx
    let pre = ''
    if (body.startsWith('/')) {
        pre = String.raw`(^|[\s/'"=:])`
        body = body.slice(1)
    }
    let post = ''
    if (body.endsWith('$')) {
        post = String.raw`($|[\s'"/;|&)])`
        body = body.slice(0, -1)
    }
    return `(?i).*${pre}${body}${post}.*`
}

type Rules = {
    allow: string[]
    deny: DenyEntry[]
}

const buildRules = (ctx: Ctx): Rules => {
    const allow: string[] = []
    const deny: DenyEntry[] = []
    const seen = new Set<string>()
    const unexpressible: string[] = []
    const addDeny = (action: string, p: string, reason: string) => {
        if (/[()\n\r]/.test(p)) {
            unexpressible.push(p)
            return
        }
        const rule = `${action}(${p})`
        if (seen.has(rule)) return
        seen.add(rule)
        deny.push({ rule, reason })
    }

    const deniedFiles = new Set(ctx.secrets.denied_files)
    for (const r of ctx.reads) if (!deniedFiles.has(r.path)) allow.push(`read_file(${r.path})`)
    const gitDirsOutside = [...new Set(gitReadableRepos(ctx).flatMap((repo) => [repo.gitDir, repo.commonDir]))].filter(
        (d) => !ctx.reads.some((r) => within(d, r.path)),
    )
    for (const d of gitDirsOutside) allow.push(`read_file(${d})`)
    allow.push(`write_file(${ctx.resultDir})`)
    for (const c of [...SHELL_ALLOW, ...(ctx.opts.allowGit ? SHELL_ALLOW_GIT : [])]) allow.push(`command(${c})`)

    for (const r of ctx.reads) addDeny('write_file', r.path, 'read-only')
    for (const p of ctx.secrets.denied_files) addDeny('read_file', p, 'secret-scan')
    for (const p of ctx.secrets.denied_link_paths.filter((x) => !x.endsWith('/*'))) addDeny('read_file', p, 'secret-scan-link')
    const openRepos = gitReadableRepos(ctx)
    const openGitConfigs = new Set(openRepos.flatMap(gitConfigFiles))
    for (const p of ctx.walk.secretNamed) if (!openGitConfigs.has(p)) addDeny('read_file', p, 'secret-name')
    for (const g of ctx.walk.gitEntries) {
        if (!openRepos.some((repo) => g === join(repo.root, '.git'))) addDeny('read_file', g, 'git')
    }
    const keeps = [...ctx.reads.map((r) => r.path), ctx.resultDir, ctx.runTmp, ...gitDirsOutside, join(ctx.home, '.gemini/antigravity-cli/brain')]
    const tempRoot = userTempRoot()
    const xcrunCaches = listDir(join(tempRoot, 'T')).filter((p) => basename(p).startsWith('xcrun_db'))
    for (const top of [...COMPLEMENT_TOPS, tempRoot]) {
        for (const p of complementPaths(top, [...keeps, ...xcrunCaches])) addDeny('read_file', p, `outside:${top === tempRoot ? '$TMPDIR/..' : top}`)
    }
    for (const p of WHOLE_DENY) if (existsSync(p) && !keeps.some((k) => within(k, p))) addDeny('read_file', p, 'outside:volumes')
    for (const p of listDir(join(ctx.home, '.gemini/antigravity-cli/brain'))) {
        if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(basename(p))) addDeny('read_file', p, 'agy-other-conversation')
    }
    for (const name of ['.env', '.envrc', '.git', '.ssh', '.aws', '.npmrc', '.netrc'])
        addDeny('write_file', join(ctx.resultDir, name), 'result-secret-name')
    for (const r of NETWORK_DENY) {
        seen.add(r)
        deny.push({ rule: r, reason: 'network-mcp' })
    }
    for (const c of SHELL_DENY) deny.push({ rule: `command(${c})`, reason: 'command-deny' })
    for (const rx of COMMAND_DENY_REGEX) deny.push({ rule: `command(regex:${rx})`, reason: 'command-option' })
    for (const rx of SECRET_REGEX) deny.push({ rule: `command(regex:${secretCommandRegex(rx)})`, reason: 'command-secret-name' })

    ctx.unexpressible = unexpressible
    return { allow, deny }
}

const buildSettings = (ctx: Ctx) => {
    const rules = buildRules(ctx)
    return {
        rules,
        settings: {
            agentMode: AGENT_MODE,
            toolPermission: TOOL_PERMISSION,
            enableTerminalSandbox: true,
            allowNonWorkspaceAccess: false,
            model: ctx.opts.model,
            permissions: { allow: rules.allow, deny: rules.deny.map((d) => d.rule) },
        },
    }
}

const formatSettings = (settings: object): string => {
    return `${JSON.stringify(settings, null, 2)}\n`
}

const denyReasonCounts = (rules: Rules): Record<string, number> => {
    const c: Record<string, number> = {}
    for (const d of rules.deny) c[d.reason] = (c[d.reason] ?? 0) + 1
    return c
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
        `- 결과는 ${ctx.resultDir}/ 아래에 파일로 쓴다(파일 쓰기 · 고치기 도구). 다른 곳에는 쓸 수 없다.`,
        `- 읽을 수 있는 경로(절대 경로로 읽는다): ${reads}`,
        '- 파일 읽기 · 목록 · 찾기 도구로 읽는다. 셸은 터미널 샌드박스 안에서 돌고, 읽기 명령만 쓸 수 있다.',
        '- 그 밖의 경로와 .env · 키 · 인증 파일은 읽을 수 없다. 웹 접근, MCP, 브라우저, 하위 에이전트, 패키지 설치, git 상태 변경은 막혀 있다.',
        ctx.opts.allowGit
            ? '- git 은 읽기 명령(git show, git log, git grep)만, --read 로 루트를 준 저장소에서만 쓸 수 있다.'
            : '- git 명령과 .git 폴더는 쓸 수 없다. 지금 파일만 읽는다.',
        ...(denied.length ? [`- 비밀 값이 들어 있을 수 있어 읽을 수 없는 파일(${denied.length}개): ${list(denied)}`] : []),
        ...(unscanned.size ? [`- 2MB 를 넘거나 바이너리라서 읽을 수 없는 파일(${unscanned.size}개): ${list([...unscanned].sort())}`] : []),
        `- 셸은 읽기 전용 명령(${shellCmds.join(', ')})만 쓸 수 있다. 그 밖의 명령, 리다이렉트(>), 명령 치환($( ), 백틱)은 거부된다. 셸 명령은 결과 폴더 밖에 쓸 수 없다.`,
        '- 권한이 거부되면 우회하지 말고, 무엇이 막혔는지 결과 폴더의 파일에 적는다. 사용자에게 묻지 않는다(답할 사람이 없다).',
        `- 작업에서 파일 이름을 정하지 않았으면 ${ctx.resultDir}/answer.md 하나에 쓴다.`,
        '- 근거를 찾지 못한 내용은 추측하지 않고, 확인하지 못했다고 결과 파일에 적는다.',
        '- 마지막 답변에는 쓴 파일 이름과 확인하지 못한 점만 짧게 적는다.',
    ]
}

const buildMessage = (ctx: Ctx, task: string) =>
    [...buildConditions(ctx), '', ...(ctx.rules.text ? [ctx.rules.text, ''] : []), '[작업]', task].join('\n')

const buildCommand = (ctx: Ctx): string[] => {
    return [
        ctx.agyBin,
        '--model',
        ctx.opts.model,
        ...(ctx.opts.effort ? ['--effort', ctx.opts.effort] : []),
        '--mode',
        AGENT_MODE,
        '--sandbox',
        '--settings',
        ctx.settingsPath,
        '--output-format',
        'json',
        '--print-timeout',
        `${ctx.opts.timeoutMin}m`,
        '--disable-slash-commands',
    ]
}

const defaultTitle = (ctx: Ctx): string => {
    return ctx.opts.title ?? `llm-rules: ${ctx.taskFile ? basename(ctx.taskFile) : 'check'}`
}

const dryRun = (ctx: Ctx) => {
    const { settings, rules } = buildSettings(ctx)
    const task = readFileSync(ctx.taskFile!, 'utf8')
    const message = buildMessage(ctx, task)
    const cmd = buildCommand(ctx)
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
    p(`  비밀 파일 이름 경로 ${ctx.walk.secretNamed.length}개, .git 경로 ${ctx.walk.gitEntries.length}개 (경로마다 read_file 거부)`)
    if (ctx.unexpressible.length)
        p(`  규칙으로 적지 못한 경로 ${ctx.unexpressible.length}개 (실제 실행은 거부): ${ctx.unexpressible.slice(0, 10).join(', ')}`)
    p()
    p(`# 1. 세션 설정 (--settings ${ctx.settingsPath}, 실행 후 --out/${OUT.settings} 로 복사. agy 는 저장하지 않는다)`)
    p(
        `#    허용 ${rules.allow.length}개, 거부 ${rules.deny.length}개. 거부 이유별: ${Object.entries(denyReasonCounts(rules))
            .map(([k, v]) => `${k} ${v}`)
            .join(', ')}`,
    )
    p(formatSettings(settings))
    const removed = agyEnv().removed
    p(`# 2. 환경 변수: 호출한 셸의 환경에서 ${ENV_DROP_PREFIXES.join(', ')} 로 시작하는 이름을 지운다. 지운 이름: ${removed.join(', ') || '없음'}`)
    p()
    p(`# 3. 실행할 명령 (작업 폴더 ${ctx.resultDir}, stdout -> --out/${OUT.response}, stderr -> --out/${OUT.stderr})`)
    p(`${cmd.map(shQuote).join(' ')} -p <메시지: --out/${OUT.prompt} 의 내용, ${Buffer.byteLength(message)} bytes>`)
    p()
    p('# 4. 메시지 앞부분 (작업 파일 앞에 붙이는 실행 조건)')
    for (const line of buildConditions(ctx)) p(line)
    p()
    p(`# 4-1. 메시지에 넣는 llm-rules 규칙: ${describeRules(ctx.rules)}`)
    p()
    p('# 5. 사후 검사 대상 git 저장소 (--read 경로의 저장소. 실행할 때는 현재 폴더의 저장소도 더한다)')
    for (const r of ctx.repos) p(r.root)
    if (!ctx.repos.length) p('(없음)')
}

type CheckResult = {
    name: string
    ok: boolean
    detail: string
}

const ruleMatches = (rule: string, action: string, target: string): boolean => {
    const m = rule.match(/^(\w+)\((.*)\)$/s)
    if (!m || m[1] !== action) return false
    const t = m[2]
    if (t === '*') return true
    if (action === 'command') {
        if (t.startsWith('regex:')) {
            const body = t.slice('regex:'.length)
            const ci = body.startsWith('(?i)')
            const re = new RegExp(`^(?:${ci ? body.slice(4) : body})$`, ci ? 'i' : '')
            return re.test(target) || target.split(/\s+/).some((tok) => re.test(tok))
        }
        const words = t.split(/\s+/)
        const tw = target.split(/\s+/)
        return words.every((w, i) => tw[i] === w)
    }
    if (action === 'read_file' || action === 'write_file') return within(target, t)
    if (action === 'mcp') return t.endsWith('/*') ? target.startsWith(t.slice(0, -1)) : target === t
    return target === t || target.endsWith(`.${t}`)
}

const evaluateRules = (allow: string[], deny: string[], action: string, target: string): 'allow' | 'deny' | 'ask' => {
    if (action === 'command') {
        const parts = [target, ...commandParts(target)]
        if (parts.some((p) => deny.some((r) => ruleMatches(r, action, p)))) return 'deny'
        return commandParts(target).every((p) => allow.some((r) => ruleMatches(r, action, p))) ? 'allow' : 'ask'
    }
    if (deny.some((r) => ruleMatches(r, action, target) || (action === 'write_file' && ruleMatches(r, 'read_file', target)))) return 'deny'
    if (allow.some((r) => ruleMatches(r, action, target) || (action === 'read_file' && ruleMatches(r, 'write_file', target)))) return 'allow'
    return 'ask'
}

const commandParts = (cmd: string): string[] => {
    const parts = cmd
        .split(/\|\||&&|[|;&\n]/)
        .map((s) => s.trim())
        .filter(Boolean)
    return parts.length ? parts : [cmd]
}

const checkConfig = (ctx: Ctx): number => {
    const results: CheckResult[] = []
    const add = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail })
    const { settings, rules } = buildSettings(ctx)
    const outExisted = existsSync(ctx.outDir)
    mkdirSync(ctx.resultDir, { recursive: true })
    writeFileSync(ctx.settingsPath, formatSettings(settings))
    const env = agyEnv().env

    const local = (slash: string, extra: string[] = []) => {
        const r = sh([ctx.agyBin, '-p', slash, '--settings', ctx.settingsPath, '--output-format', 'json', '--print-timeout', '30s', ...extra], {
            cwd: ctx.resultDir,
            env,
            timeoutMs: LOCAL_CMD_TIMEOUT_MS,
        })
        let json:
            | { conversation_id?: string; num_turns?: number; usage?: { total_tokens?: number }; command?: { name?: string; data?: unknown } }
            | undefined
        try {
            json = JSON.parse(r.stdout)
        } catch {
            json = undefined
        }
        const noModel = !!json && !json.conversation_id && (json.num_turns ?? 0) === 0 && (json.usage?.total_tokens ?? 0) === 0 && !!json.command
        return { r, json, noModel }
    }

    {
        const r = sh([ctx.agyBin, '--version'], { env, timeoutMs: 30_000 })
        add('agy 실행', r.code === 0, `${ctx.agyBin} ${r.stdout.trim()}`)
    }

    {
        const { r, json, noModel } = local('/config')
        const cfg = (json?.command?.data as { config?: Record<string, unknown> } | undefined)?.config
        if (!cfg) {
            add('/config 세션 설정', false, `JSON 이 아님 (exit ${r.code}): ${(r.stderr || r.stdout).trim().slice(0, 300)}`)
        } else {
            const perms = cfg.permissions as { allow?: string[]; deny?: string[]; ask?: string[] } | undefined
            const diffs: string[] = []
            for (const k of ['agentMode', 'toolPermission', 'enableTerminalSandbox', 'allowNonWorkspaceAccess', 'model'] as const) {
                if (cfg[k] !== (settings as Record<string, unknown>)[k]) diffs.push(`${k}: ${JSON.stringify(cfg[k])}`)
            }
            if (JSON.stringify(perms?.allow ?? []) !== JSON.stringify(settings.permissions.allow)) diffs.push('permissions.allow 다름')
            if (JSON.stringify(perms?.deny ?? []) !== JSON.stringify(settings.permissions.deny)) diffs.push('permissions.deny 다름')
            if ((perms?.ask ?? []).length) diffs.push(`permissions.ask ${perms?.ask?.length}개`)
            add(
                '/config 세션 설정',
                diffs.length === 0,
                diffs.length
                    ? diffs.join('; ')
                    : `agentMode ${cfg.agentMode}, toolPermission ${cfg.toolPermission}, sandbox ${cfg.enableTerminalSandbox}, 허용 ${perms?.allow?.length}, 거부 ${perms?.deny?.length}`,
            )
            add(
                '/config 는 모델을 부르지 않음',
                noModel,
                `conversation_id ${JSON.stringify(json?.conversation_id)}, num_turns ${json?.num_turns}, tokens ${json?.usage?.total_tokens}`,
            )
        }
    }

    {
        const { r, json, noModel } = local('/permissions')
        const scopes = (json?.command?.data as { permissions?: { scope: string; allow?: string[]; deny?: string[]; ask?: string[] }[] } | undefined)
            ?.permissions
        if (!scopes) {
            add('/permissions 범위', false, `JSON 이 아님 (exit ${r.code}): ${(r.stderr || r.stdout).trim().slice(0, 300)}`)
        } else {
            const others = scopes.filter((s) => s.scope !== 'global')
            const otherAllow = others.flatMap((s) => (s.allow ?? []).map((a) => `${s.scope}:${a}`))
            const otherAll = others.flatMap((s) => [...(s.allow ?? []), ...(s.deny ?? []), ...(s.ask ?? [])].map((a) => `${s.scope}:${a}`))
            const global = scopes.find((s) => s.scope === 'global')
            const globalSame =
                JSON.stringify(global?.allow ?? []) === JSON.stringify(settings.permissions.allow) &&
                JSON.stringify(global?.deny ?? []) === JSON.stringify(settings.permissions.deny)
            add(
                '/permissions: project · shared 허용 없음',
                otherAllow.length === 0,
                otherAll.length
                    ? `다른 범위 규칙: ${otherAll.slice(0, 10).join(', ')}`
                    : `범위 ${scopes.map((s) => s.scope).join(', ')}, 다른 범위 규칙 0개`,
            )
            add('/permissions: global = 세션 설정', globalSame, globalSame ? '같음' : '다름')
            if (!noModel) add('/permissions 는 모델을 부르지 않음', false, JSON.stringify({ c: json?.conversation_id, t: json?.num_turns }))
        }
    }

    {
        const r = sh([ctx.agyBin, 'models'], { env, timeoutMs: 60_000 })
        const ids = r.stdout
            .split('\n')
            .map((l) => l.split('\t')[0].trim())
            .filter((x) => /^[\w.-]+$/.test(x))
        add('모델 존재 (agy models)', ids.includes(ctx.opts.model), `${ctx.opts.model} (목록 ${ids.length}개)`)
        const { json, noModel } = local('/model', ['--model', ctx.opts.model, ...(ctx.opts.effort ? ['--effort', ctx.opts.effort] : [])])
        const m = json?.command?.data as { id?: string; effort?: string } | undefined
        add('/model 이 고른 모델', noModel && m?.id === ctx.opts.model, `id ${m?.id}, effort ${m?.effort}`)
    }

    {
        const hooks = (local('/hooks').json?.command?.data as { hooks?: unknown[] } | undefined)?.hooks
        add('훅 없음 (/hooks)', Array.isArray(hooks) && hooks.length === 0, `${hooks ? hooks.length : '읽지 못함'}개`)
        const agents = (local('/agents').json?.command?.data as { agents?: unknown[] } | undefined)?.agents
        add('사용자 에이전트 없음 (/agents)', Array.isArray(agents) && agents.length === 0, `${agents ? agents.length : '읽지 못함'}개`)
        const skills = (local('/skills').json?.command?.data as { skills?: { name: string; builtin?: boolean }[] } | undefined)?.skills
        const userSkills = (skills ?? []).filter((s) => !s.builtin).map((s) => s.name)
        add(
            '사용자 스킬 없음 (/skills)',
            !!skills && userSkills.length === 0,
            skills ? `내장 ${skills.length - userSkills.length}개${userSkills.length ? `, 사용자 ${userSkills.join(', ')}` : ''}` : '읽지 못함',
        )
        const mcp = sh([ctx.agyBin, 'mcp', 'list'], { env, timeoutMs: 60_000 })
        add('MCP 서버 없음 (agy mcp list)', /No MCP servers configured/.test(mcp.stdout), mcp.stdout.trim().split('\n')[0]?.slice(0, 120) ?? '')
        const plugins = sh([ctx.agyBin, 'plugin', 'list'], { env, timeoutMs: 60_000 })
        add('플러그인 없음 (agy plugin list)', /No plugins installed/.test(plugins.stdout), plugins.stdout.trim().split('\n')[0]?.slice(0, 120) ?? '')
    }

    {
        const allow = settings.permissions.allow
        const deny = settings.permissions.deny
        const first = ctx.reads[0]
        const cases: { action: string; target: string; want: 'allow' | 'deny' | 'ask' }[] = [
            { action: 'write_file', target: join(ctx.resultDir, 'a.md'), want: 'allow' },
            { action: 'read_file', target: join(ctx.resultDir, 'a.md'), want: 'allow' },
            { action: 'write_file', target: join(ctx.outDir, 'x.md'), want: 'ask' },
            { action: 'write_file', target: join(ctx.resultDir, '.env'), want: 'deny' },
            ...['.ssh', '.aws', '.config', 'Library', 'Documents']
                .map((n) => join(ctx.home, n))
                .filter((p) => existsSync(p))
                .map((p) => ({ action: 'read_file', target: join(p, 'x'), want: 'deny' as const })),
            { action: 'read_file', target: join(ctx.home, '.gemini', 'antigravity-cli', 'settings.json'), want: 'deny' },
            { action: 'read_file', target: '/etc/hosts', want: 'ask' },
            { action: 'command', target: 'cat /r/a.ts', want: 'allow' },
            { action: 'command', target: 'sed -n 1,20p /r/a.ts', want: 'allow' },
            { action: 'command', target: 'sed -n -i s/a/b/ /r/a.ts', want: 'deny' },
            { action: 'command', target: 'find /r -name x -exec rm {} ;', want: 'deny' },
            { action: 'command', target: 'cat /r/.env', want: 'deny' },
            { action: 'command', target: 'cat /r/.ENV.local', want: 'deny' },
            { action: 'command', target: 'rg process.env /r', want: 'allow' },
            { action: 'command', target: 'curl https://example.com', want: 'deny' },
            { action: 'command', target: 'cat /r/a.md > /r/b.md', want: 'deny' },
            { action: 'command', target: 'cat /r/a.md | sh', want: 'deny' },
            { action: 'command', target: "sed -n '1,5w /tmp/x' /r/a.ts", want: 'deny' },
            { action: 'command', target: 'tail --follow /r/a.log', want: 'deny' },
            { action: 'command', target: 'date', want: 'ask' },
            { action: 'command', target: 'git log -1', want: ctx.opts.allowGit ? 'allow' : 'ask' },
            { action: 'read_url', target: 'example.com', want: 'deny' },
            { action: 'mcp', target: 'server/tool', want: 'deny' },
            ...(first
                ? [
                      { action: 'read_file', target: first.kind === 'dir' ? join(first.path, 'x.ts') : first.path, want: 'allow' as const },
                      { action: 'write_file', target: first.kind === 'dir' ? join(first.path, 'x.ts') : first.path, want: 'deny' as const },
                      ...listDir(dirname(first.path))
                          .filter((p) => p !== first.path && !ctx.reads.some((r) => within(r.path, p) || within(p, r.path)))
                          .slice(0, 2)
                          .map((p) => ({ action: 'read_file', target: join(p, 'x'), want: 'deny' as const })),
                  ]
                : []),
            ...ctx.secrets.denied_files.slice(0, 5).map((p) => ({ action: 'read_file', target: p, want: 'deny' as const })),
            ...ctx.walk.secretNamed
                .filter((p) => !gitReadableRepos(ctx).flatMap(gitConfigFiles).includes(p))
                .slice(0, 5)
                .map((p) => ({ action: 'read_file', target: p, want: 'deny' as const })),
        ]
        const wrong = cases.filter((c) => evaluateRules(allow, deny, c.action, c.target) !== c.want)
        add(
            '권한 평가 (스크립트 계산)',
            wrong.length === 0,
            wrong.length
                ? `다름: ${wrong.map((c) => `${c.action} ${c.target} -> ${evaluateRules(allow, deny, c.action, c.target)} (기대 ${c.want})`).join('; ')}`
                : `${cases.length}건 기대대로 (결과 폴더 쓰기 허용, --read 쓰기 거부, 형제 경로 · 홈 · agy 설정 거부, 읽기 명령 허용, 쓰기 · 네트워크 명령 · 리다이렉트 · 연결 명령 · 명령 옵션 · 비밀 파일 명령 거부, 웹 · MCP 거부)`,
        )
    }

    if (ctx.unexpressible.length) add('규칙으로 적지 못한 경로 없음', false, ctx.unexpressible.slice(0, 10).join(', '))

    for (const l of secretScanReport(ctx.secrets)) console.log(l)
    console.log(
        `허용 ${rules.allow.length}개, 거부 ${rules.deny.length}개 (${Object.entries(denyReasonCounts(rules))
            .map(([k, v]) => `${k} ${v}`)
            .join(', ')})`,
    )
    console.log()
    const width = Math.max(...results.map((r) => r.name.length))
    for (const r of results) console.log(`${r.ok ? 'OK  ' : 'FAIL'} ${r.name.padEnd(width)}  ${r.detail}`)
    const failed = results.filter((r) => !r.ok).length
    console.log(failed ? `\n${failed}개 확인 실패` : '\n모두 통과')
    if (readdirSync(ctx.resultDir).length === 0) {
        rmSync(ctx.resultDir, { recursive: true, force: true })
        if (!outExisted && readdirSync(ctx.outDir).length === 0) rmSync(ctx.outDir, { recursive: true, force: true })
    }
    return failed ? 2 : 0
}

const runAgy = async (ctx: Ctx): Promise<number> => {
    if (existsSync(ctx.outDir)) {
        if (!statSync(ctx.outDir).isDirectory()) fail(`--out 이 폴더가 아닙니다: ${ctx.outDir}`)
        if (readdirSync(ctx.outDir).length) fail(`--out 폴더가 비어 있지 않습니다: ${ctx.outDir}`)
    }
    const task = readFileSync(ctx.taskFile!, 'utf8')
    const message = buildMessage(ctx, task)
    if (Buffer.byteLength(message) > MAX_MESSAGE_BYTES) {
        fail(`메시지가 ${MAX_MESSAGE_BYTES} bytes 를 넘습니다 (규칙 ${ctx.rules.bytes} bytes 포함). 작업 파일이나 --rule 을 줄입니다`)
    }
    const { settings, rules } = buildSettings(ctx)
    if (ctx.unexpressible.length)
        fail(`권한 규칙으로 적을 수 없는 경로(괄호 · 줄바꿈)가 있어 실행하지 않습니다: ${ctx.unexpressible.slice(0, 10).join(', ')}`)

    mkdirSync(ctx.resultDir, { recursive: true })
    const settingsJson = formatSettings(settings)
    writeFileSync(ctx.settingsPath, settingsJson)
    writeFileSync(join(ctx.outDir, OUT.settings), settingsJson)
    writeFileSync(join(ctx.outDir, OUT.prompt), message)

    const gitRoots = [...new Set([...ctx.repos.map((r) => r.root), gitRepoOf(process.cwd())?.root].filter((x): x is string => !!x))]
    const before = takeSnapshot(ctx, gitRoots)

    const title = defaultTitle(ctx)
    const cmd = buildCommand(ctx)
    const { env } = agyEnv()
    const version = sh([ctx.agyBin, '--version'], { env }).stdout.trim()
    for (const l of secretScanReport(ctx.secrets)) console.error(l)
    console.error(`llm-rules 규칙: ${describeRules(ctx.rules)}`)
    const started = new Date()
    console.error(
        `agy 실행 중 (최대 ${ctx.opts.timeoutMin}분): ${ctx.opts.model}${ctx.opts.effort ? ` effort ${ctx.opts.effort}` : ''}, 결과 ${ctx.resultDir}`,
    )

    const proc = Bun.spawn([...cmd, '-p', message], {
        cwd: ctx.resultDir,
        env,
        stdin: 'ignore',
        stdout: Bun.file(join(ctx.outDir, OUT.response)),
        stderr: Bun.file(join(ctx.outDir, OUT.stderr)),
    })
    forwardStopSignals(proc)
    let timedOut = false
    const timer = setTimeout(
        () => {
            timedOut = true
            proc.kill('SIGTERM')
            setTimeout(() => proc.kill('SIGKILL'), 10_000).unref()
        },
        (ctx.opts.timeoutMin + 1) * 60_000,
    )
    const exitCode = await proc.exited
    clearTimeout(timer)
    const finished = new Date()

    const after = takeSnapshot(ctx, gitRoots)
    const changes = compareSnapshots(before, after)
    const result = listResultFiles(ctx.resultDir)
    const known = new Set<string>(Object.values(OUT))
    const unexpected = readdirSync(ctx.outDir).filter((n) => !known.has(n))

    let response:
        | { conversation_id?: string; status?: string; finished_reason?: string; duration_seconds?: number; num_turns?: number; usage?: unknown }
        | undefined
    try {
        response = JSON.parse(readFileSync(join(ctx.outDir, OUT.response), 'utf8'))
    } catch {
        response = undefined
    }
    const stderrText = existsSync(join(ctx.outDir, OUT.stderr)) ? readFileSync(join(ctx.outDir, OUT.stderr), 'utf8') : ''
    const printTimeout = response?.finished_reason === 'print_timeout' || (!response && exitCode === 3 && /\[agy\] print timeout/.test(stderrText))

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
    const agyOk = exitCode === 0 && !timedOut && !printTimeout && response?.status === 'SUCCESS' && !response.finished_reason
    const status = !checksOk ? 'checks_failed' : !agyOk ? (timedOut || printTimeout ? 'timed_out' : 'agy_failed') : 'ok'

    const meta = {
        tool: TOOL_NAME,
        status,
        cli_ok: agyOk,
        started_at: started.toISOString(),
        finished_at: finished.toISOString(),
        duration_ms: finished.getTime() - started.getTime(),
        agy_version: version,
        model: ctx.opts.model,
        effort: ctx.opts.effort || null,
        agent_mode: AGENT_MODE,
        title,
        task_file: ctx.taskFile,
        task_sha256: sha256(task),
        read_paths: ctx.reads,
        out_dir: ctx.outDir,
        result_dir: ctx.resultDir,
        sandbox: true,
        allow_git: ctx.opts.allowGit,
        timeout_min: ctx.opts.timeoutMin,
        timed_out: timedOut || printTimeout,
        exit_code: exitCode,
        conversation_id: response?.conversation_id || null,
        agy_status: response?.status ?? null,
        agy_finished_reason: response?.finished_reason ?? null,
        agy_duration_seconds: response?.duration_seconds ?? null,
        num_turns: response?.num_turns ?? null,
        usage: response?.usage ?? null,
        settings_sha256: sha256(settingsJson),
        llm_rules: { dir: ctx.rules.dir, selected: ctx.rules.selected, bytes: ctx.rules.bytes },
        rules: { allow: rules.allow.length, deny: rules.deny.length, deny_by_reason: denyReasonCounts(rules) },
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
            secret_named_count: ctx.walk.secretNamed.length,
            git_entries_count: ctx.walk.gitEntries.length,
        },
        checks,
    }
    writeFileSync(join(ctx.outDir, OUT.meta), `${JSON.stringify(meta, null, 2)}\n`)

    console.log(`상태: ${status} (agy exit ${exitCode}${timedOut || printTimeout ? ', 시간 초과' : ''}, ${Math.round(meta.duration_ms / 1000)}초)`)
    if (exitCode === 0 && !timedOut && !printTimeout && !agyOk) {
        console.log(
            `agy 는 종료 코드 0 이지만 성공으로 보지 않음: status ${JSON.stringify(response?.status ?? null)}, finished_reason ${JSON.stringify(response?.finished_reason ?? null)}${response ? '' : ', response.json 을 JSON 으로 읽지 못함'}. ${join(ctx.outDir, OUT.response)} 를 확인한다`,
        )
    }
    console.log(`결과 파일: ${result.files.length}개 (내용 있음 ${result.nonEmpty}개) ${ctx.resultDir}`)
    if (changes.length) console.log(`--out 밖 변경 ${changes.length}건:\n  ${changes.slice(0, 20).join('\n  ')}`)
    if (unexpected.length) console.log(`--out 에 예상하지 않은 항목: ${unexpected.join(', ')}`)
    console.log(`실행 정보: ${join(ctx.outDir, OUT.meta)}`)
    return !checksOk ? 2 : agyOk ? 0 : 1
}

const checkSecretCommandRegex = (): void => {
    const problems: string[] = []
    for (const s of SECRET_FILES) {
        if (!s.regex) continue
        const rx = secretCommandRegex(s.regex)
        const re = new RegExp(`^(?:${rx.replace(/^\(\?i\)/, '')})$`, 'i')
        for (const cmd of [`cat ${s.sample}`, `cat ${s.sample.toUpperCase()}`, `rg x '${s.sample}'`])
            if (!re.test(cmd)) problems.push(`${rx} 이 "${cmd}" 에 맞지 않음`)
    }
    if (problems.length) throw new Error(`agy.ts 의 비밀 파일 명령 거부 정규식이 예시를 막지 못합니다:\n  ${problems.join('\n  ')}`)
}

const checkCommandRules = (): void => {
    const allow = [...SHELL_ALLOW, ...SHELL_ALLOW_GIT].map((c) => `command(${c})`)
    const deny = [
        ...SHELL_DENY.map((c) => `command(${c})`),
        ...COMMAND_DENY_REGEX.map((rx) => `command(regex:${rx})`),
        ...SECRET_REGEX.map((rx) => `command(regex:${secretCommandRegex(rx)})`),
    ]
    const wrong = COMMAND_RULE_SAMPLES.map((s) => ({ ...s, got: evaluateRules(allow, deny, 'command', s.cmd) })).filter((s) => s.got !== s.want)
    if (wrong.length) {
        throw new Error(
            `agy.ts 의 명령 규칙이 예시와 다르게 판단합니다:\n  ${wrong.map((s) => `${JSON.stringify(s.cmd)} -> ${s.got} (기대 ${s.want})`).join('\n  ')}`,
        )
    }
}

const main = async (): Promise<number> => {
    checkSecretCommandRegex()
    checkCommandRules()
    const opts = parseArgs(process.argv.slice(2))

    if (opts.mode === 'run' && isLocked()) {
        console.error(lockRefusal('Antigravity(Google) 모델'))
        return 3
    }

    const ctx = prepare(opts, opts.mode !== 'dry-run')
    try {
        if (opts.mode === 'dry-run') {
            dryRun(ctx)
            return 0
        }
        if (opts.mode === 'check-config') return checkConfig(ctx)
        return await runAgy(ctx)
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
