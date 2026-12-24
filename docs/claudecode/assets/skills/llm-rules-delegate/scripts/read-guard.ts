import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'

export const HASH_MAX_BYTES = 20 * 1024 * 1024
export const WALK_MAX_ENTRIES = 200_000
export const WALK_SKIP_DIRS = new Set(['.git', 'node_modules'])
export const LIST_CAP = 200
export const SCAN_MAX_BYTES = 2 * 1024 * 1024
export const PRINT_CAP = 50

export const SECRETS_BUNDLE_EXTS = ['json', 'yml', 'yaml', 'toml']

export type SecretName = {
    glob: string
    regex?: string
    sample: string
}

export const SECRET_FILES: SecretName[] = [
    { glob: '*/.env', regex: String.raw`/\.env$`, sample: '/r/.env' },
    { glob: '*/.env.*', regex: String.raw`/\.env\.[^/]*$`, sample: '/r/.env.local' },
    { glob: '*/.envrc', regex: String.raw`/\.envrc$`, sample: '/r/.envrc' },
    ...['pem', 'key', 'p12', 'pfx', 'p8', 'jks', 'keystore', 'ovpn', 'sqlite', 'sqlite3', 'db', 'db3'].map((x) => ({
        glob: `*.${x}`,
        regex: String.raw`\.${x}$`,
        sample: `/r/a.${x}`,
    })),
    ...['tfvars', 'tfstate'].flatMap((x) => [
        { glob: `*.${x}`, regex: String.raw`\.${x}$`, sample: `/r/a.${x}` },
        { glob: `*.${x}.*`, regex: String.raw`\.${x}\.[^/]*$`, sample: `/r/a.${x}.json` },
    ]),
    { glob: '*/service-account*.json', regex: String.raw`/service-account[^/]*\.json$`, sample: '/r/service-account-prod.json' },
    ...['rsa', 'dsa', 'ecdsa', 'ed25519'].map((x) => ({ glob: `*/id_${x}*`, regex: String.raw`/id_${x}[^/]*$`, sample: `/r/id_${x}` })),
    ...['ssh', 'aws', 'gnupg'].map((x) => ({ glob: `*/.${x}/*`, regex: String.raw`/\.${x}/`, sample: `/r/.${x}/config` })),
    { glob: '*/.docker/config.json', regex: String.raw`/\.docker/config\.json$`, sample: '/r/.docker/config.json' },
    { glob: '*/.kube/config', regex: String.raw`/\.kube/config$`, sample: '/r/.kube/config' },
    ...['netrc', 'npmrc', 'pypirc', 'git-credentials', 'pgpass', 'htpasswd', 'boto', 's3cfg'].map((x) => ({
        glob: `*/.${x}`,
        regex: String.raw`/\.${x}$`,
        sample: `/r/.${x}`,
    })),
    { glob: '*/auth.json', regex: String.raw`/auth\.json$`, sample: '/r/auth.json' },
    { glob: '*/credentials', regex: String.raw`/credentials$`, sample: '/r/credentials' },
    { glob: '*/credentials.json', regex: String.raw`/credentials\.json$`, sample: '/r/credentials.json' },
    { glob: '*/.git/config', regex: String.raw`/\.git/config$`, sample: '/r/.git/config' },
    ...SECRETS_BUNDLE_EXTS.flatMap((x) => [
        { glob: `*/secrets.${x}`, regex: String.raw`/secrets\.${x}$`, sample: `/r/secrets.${x}` },
        { glob: `*/secrets.${x}.*`, regex: String.raw`/secrets\.${x}\.[^/]*$`, sample: `/r/secrets.${x}.enc` },
    ]),
    { glob: '*/.config/opencode/*', sample: '/r/.config/opencode/opencode.json' },
    { glob: '*/.local/share/opencode/*', sample: '/r/.local/share/opencode/opencode.db' },
]

export const SECRET_REGEX = SECRET_FILES.flatMap((s) => (s.regex ? [s.regex] : []))
export const SECRET_RX = SECRET_REGEX.map((s) => new RegExp(s, 'i'))

export const SECRET_KEY = String.raw`[\w.-]*?(?:api[_-]?key|secret|token|passw(?:or)?d|(?<![a-z])pass(?![a-z])|private[_-]?key|access[_-]?key|auth[_-]?key)[\w.-]*`
export const CONFIG_FILE_RX =
    /\.(ya?ml|properties|ini|conf|cfg|cnf|toml|env|sh|bash|zsh)$|(^|\/)(Dockerfile[^/]*|[^/]*\.dockerfile|[^/]*\.env\.[^/]*)$/i
export const YAML_FILE_RX = /\.ya?ml$/i
export const DOCKERFILE_RX = /(^|\/)(Dockerfile[^/]*|[^/]*\.dockerfile)$/i
export const DOC_FILE_RX = /\.(md|mdx|markdown|txt)$/i
export const LOCKFILE_RX =
    /(^|\/)(pnpm-lock\.yaml|yarn\.lock|package-lock\.json|bun\.lockb?|npm-shrinkwrap\.json|Cargo\.lock|poetry\.lock|composer\.lock|Gemfile\.lock)$/
export const REFERENCE_VALUE_RX = /^(?:[$%<{!&*]|process\.env|env\(|ENV\[)|^(?:true|false|null|none|nil|undefined|required|optional|changeit)$/i
export const URL_PLACEHOLDER_RX = /^(?:password|passwd|pass|pw|pwd|secret|dummy|example|test|x+|\*+|\.\.\.|<[^>]*>)$/i

export type SecretValueRule = {
    name: string
    rx: RegExp
    value?: number
    scope?: (rel: string, line: string) => boolean
    skip?: (value: string) => boolean
    valueBelow?: boolean
}

export const SECRET_VALUE_RULES: SecretValueRule[] = [
    { name: 'private-key', rx: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/ },
    { name: 'aws-access-key', rx: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
    { name: 'sk-key', rx: /\bsk-(?=[\w-]*\d)[\w-]{20,}/ },
    { name: 'github-token', rx: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{30,})/ },
    { name: 'slack-token', rx: /\bxox[abposr]-[A-Za-z0-9-]{10,}/ },
    {
        name: 'secret-assignment',
        rx: new RegExp(String.raw`${SECRET_KEY}\\?["'\`]?\s*(?::\s*[A-Za-z_][\w.<>[\]| ]{0,40}?)?\s*[:=]\s*\\?["'\`]([^"'\`\s\\]{8,})\\?["'\`]`, 'i'),
        value: 1,
        skip: (v) => REFERENCE_VALUE_RX.test(v),
    },
    {
        name: 'unquoted-assignment',
        rx: new RegExp(String.raw`^\s*(?:export\s+|ENV\s+|ARG\s+)?${SECRET_KEY}\s*[:=]\s*([^\s"'\`#][^\s"'\`]{7,})\s*(?:#.*)?$`, 'i'),
        value: 1,
        scope: (rel, line) => !LOCKFILE_RX.test(rel) && (CONFIG_FILE_RX.test(rel) || /^\s*export\s/.test(line)),
        skip: (v) => REFERENCE_VALUE_RX.test(v),
    },
    {
        name: 'yaml-value-below',
        rx: new RegExp(String.raw`^\s*(?:-\s+)?["']?${SECRET_KEY}["']?\s*:\s*(?:[|>][-+0-9]*)?\s*(?:#.*)?$`, 'i'),
        valueBelow: true,
        scope: (rel) => YAML_FILE_RX.test(rel) && !LOCKFILE_RX.test(rel),
        skip: (v) => REFERENCE_VALUE_RX.test(v),
    },
    {
        name: 'doc-env-assignment',
        rx: new RegExp(String.raw`(?<![\w.-])${SECRET_KEY}=([^\s"'\`|<>]{8,})`, 'i'),
        value: 1,
        scope: (rel, line) => DOC_FILE_RX.test(rel) && !/^\s*export\s/.test(line),
        skip: (v) => REFERENCE_VALUE_RX.test(v) || URL_PLACEHOLDER_RX.test(v),
    },
    {
        name: 'dockerfile-env-space',
        rx: new RegExp(String.raw`^\s*ENV\s+${SECRET_KEY}\s+(["']?)([^\s"'=][^"']{7,}?)\1\s*$`, 'i'),
        value: 2,
        scope: (rel) => DOCKERFILE_RX.test(rel),
        skip: (v) => REFERENCE_VALUE_RX.test(v),
    },
    {
        name: 'url-credentials',
        rx: /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s:@/"'`<>]+:([^\s@/"'`<>]{3,})@[^\s"'`]/i,
        value: 1,
        skip: (v) => REFERENCE_VALUE_RX.test(v) || URL_PLACEHOLDER_RX.test(v),
    },
    { name: 'bearer-token', rx: /\bBearer\s+([A-Za-z0-9._~+/-]{20,}=*)/, value: 1 },
    { name: 'jwt', rx: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/ },
]
export const PLACEHOLDER_RX = /fake|example|dummy/i
export const TEST_FILE_RX =
    /(^|\/)(__tests__|__mocks__|tests?|specs?|fixtures?|e2e)\/|\.(test|spec|e2e-spec)\.[cm]?[jt]sx?$|_test\.(go|py)$|(^|\/)test_[^/]*\.py$/

export type ReadTarget = {
    path: string
    kind: 'dir' | 'file'
}
export type GitRepo = {
    root: string
    gitDir: string
    commonDir: string
}
export type ReadWalk = {
    entries: number
    links: { path: string; target: string }[]
    outside: string[]
    files: { path: string; rel: string; size: number }[]
    hardlinks: Map<string, { nlink: number; paths: string[] }>
    unreadableDirs: string[]
    secretNamed: string[]
    gitEntries: string[]
}
export type SecretHit = {
    path: string
    line: number
    rule: string
}
export type SecretScan = {
    files_scanned: number
    denied: SecretHit[]
    denied_files: string[]
    value_files: string[]
    denied_link_paths: string[]
    test_placeholders: SecretHit[]
    unscanned_large: string[]
    unscanned_binary: string[]
    skipped_unreadable: string[]
    git_closed_repos: string[]
}

export class UsageError extends Error {}

export const fail: (msg: string) => never = (msg) => {
    throw new UsageError(msg)
}

export const LOCK_ENV = 'LLM_RULES_DELEGATE_OK'

export const isLocked = () => process.env[LOCK_ENV] !== '1'

export const forwardStopSignals = (child: { kill: (signal: 'SIGTERM') => void }) => {
    for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) process.once(signal, () => child.kill('SIGTERM'))
}

export const lockRefusal = (destination: string) =>
    [
        `실행을 거부합니다: ${LOCK_ENV}=1 이 없습니다.`,
        `이 스크립트는 --read 경로의 내용과 llm-rules 규칙을 ${destination} 로 보냅니다.`,
        `보낼 범위를 --dry-run 으로 확인했으면 실행하는 명령 앞에만 ${LOCK_ENV}=1 을 붙입니다. 셸 프로필에는 넣지 않습니다.`,
        '모델을 부르지 않는 확인은 --dry-run 과 --check-config 로 할 수 있습니다.',
    ].join('\n')

export const within = (child: string, parent: string): boolean => {
    return child === parent || child.startsWith(parent.endsWith('/') ? parent : `${parent}/`)
}

export const looksSecret = (p: string): boolean => {
    return SECRET_RX.some((r) => r.test(p) || r.test(`${p}/`))
}

export const absPath = (p: string): string => {
    const a = resolve(p)
    if (existsSync(a)) return realpathSync(a)
    const parent = dirname(a)
    if (parent === a) return a
    return join(absPath(parent), basename(a))
}

export const tryLstat = (p: string) => {
    try {
        return lstatSync(p)
    } catch {
        return undefined
    }
}

export const linkTarget = (link: string): string => {
    try {
        return realpathSync(link)
    } catch {
        return resolve(dirname(link), readlinkSync(link))
    }
}

export const assertPlainPath = (p: string, label: string): void => {
    if (/["\\*?\n\r\t]/.test(p)) fail(`${label} 경로에 쓸 수 없는 문자(" \\ * ? 줄바꿈)가 있습니다: ${p}`)
}

export const sha256 = (data: string | Uint8Array): string => {
    return createHash('sha256').update(data).digest('hex')
}

export const sh = (cmd: string[], opts: { cwd?: string; env?: Record<string, string | undefined>; timeoutMs?: number } = {}) => {
    const r = Bun.spawnSync(cmd, {
        cwd: opts.cwd,
        env: opts.env as Record<string, string> | undefined,
        stdin: 'ignore',
        stdout: 'pipe',
        stderr: 'pipe',
        timeout: opts.timeoutMs,
    })
    return { code: r.exitCode ?? -1, stdout: r.stdout.toString(), stderr: r.stderr.toString() }
}

export const shQuote = (s: string) => (/^[\w@%+=:,./#-]+$/.test(s) ? s : `'${s.replaceAll("'", `'\\''`)}'`)

export const gitRepoOf = (dir: string): GitRepo | undefined => {
    const r = sh(['git', '-C', dir, 'rev-parse', '--path-format=absolute', '--show-toplevel', '--git-dir', '--git-common-dir'])
    if (r.code !== 0) return undefined
    const [root, gitDir, commonDir] = r.stdout.trim().split('\n')
    if (!root || !gitDir || !commonDir) return undefined
    return { root: realpathSync(root), gitDir: realpathSync(gitDir), commonDir: realpathSync(commonDir) }
}

export const resolveReads = (
    raw: string[],
    home: string,
    outDir: string,
    opts: { extraCheck?: (p: string) => void; collectNames?: boolean } = {},
): { targets: ReadTarget[]; walk: ReadWalk } => {
    const out: ReadTarget[] = []
    for (const r of raw) {
        const given = resolve(r)
        if (tryLstat(given)?.isSymbolicLink()) {
            fail(`--read 가 심볼릭 링크입니다: ${given} -> ${linkTarget(given)}. 대상 경로를 직접 주세요`)
        }
        const p = absPath(r)
        assertPlainPath(p, '--read')
        if (!existsSync(p)) fail(`--read 경로가 없습니다: ${p}`)
        if (p === '/' || within(home, p)) fail(`--read 는 홈 폴더나 그 위를 줄 수 없습니다: ${p}`)
        if (looksSecret(p)) fail(`--read 가 비밀 · 인증 파일로 보입니다: ${p}`)
        if (within(p, outDir)) fail(`--read 경로가 --out 안에 있습니다: ${p}`)
        opts.extraCheck?.(p)
        const kind = statSync(p).isDirectory() ? 'dir' : 'file'
        if (!out.some((t) => t.path === p)) out.push({ path: p, kind })
    }
    const walk = walkReads(out, opts.collectNames ?? false)
    if (walk.outside.length) {
        fail(
            `--read 안의 심볼릭 링크가 --read 밖을 가리킵니다 (${walk.outside.length}개). 링크를 빼거나 더 좁은 --read 를 주세요:\n  ${walk.outside.slice(0, PRINT_CAP).join('\n  ')}`,
        )
    }
    return { targets: out, walk }
}

export const walkReads = (targets: ReadTarget[], collectNames = false): ReadWalk => {
    const inside = (p: string) => targets.some((t) => (t.kind === 'dir' ? within(p, t.path) : p === t.path))
    const seen = new Set<string>()
    const w: ReadWalk = {
        entries: 0,
        links: [],
        outside: [],
        files: [],
        hardlinks: new Map(),
        unreadableDirs: [],
        secretNamed: [],
        gitEntries: [],
    }
    const visit = (p: string, root: string, scan: boolean) => {
        if (seen.has(p)) return
        seen.add(p)
        if (++w.entries > WALK_MAX_ENTRIES) fail(`--read 안의 항목이 ${WALK_MAX_ENTRIES}개를 넘습니다. 더 좁은 --read 를 주세요`)
        const st = tryLstat(p)
        if (!st) return
        if (collectNames) {
            if (looksSecret(p) && !w.secretNamed.some((s) => within(p, s))) w.secretNamed.push(p)
            if (basename(p).toLowerCase() === '.git') w.gitEntries.push(p)
        }
        if (st.isSymbolicLink()) {
            const target = linkTarget(p)
            if (inside(target)) w.links.push({ path: p, target })
            else w.outside.push(`${p} -> ${target}`)
            return
        }
        if (st.isDirectory()) {
            let names: string[]
            try {
                names = readdirSync(p).sort()
            } catch {
                w.unreadableDirs.push(p)
                return
            }
            for (const n of names) visit(join(p, n), root, scan && !WALK_SKIP_DIRS.has(n))
            return
        }
        if (st.isFile() && st.nlink > 1) {
            const key = `${st.dev}:${st.ino}`
            const h = w.hardlinks.get(key) ?? { nlink: st.nlink, paths: [] }
            h.paths.push(p)
            w.hardlinks.set(key, h)
        }
        if (st.isFile() && scan && !looksSecret(p)) w.files.push({ path: p, rel: relative(root, p) || basename(p), size: st.size })
    }
    for (const t of targets) visit(t.path, t.kind === 'dir' ? t.path : dirname(t.path), true)
    return w
}

export const scanSecrets = (walk: ReadWalk, repos: GitRepo[]): SecretScan => {
    const s: SecretScan = {
        files_scanned: 0,
        denied: [],
        denied_files: [],
        value_files: [],
        denied_link_paths: [],
        test_placeholders: [],
        unscanned_large: [],
        unscanned_binary: [],
        skipped_unreadable: [...walk.unreadableDirs],
        git_closed_repos: [],
    }
    const deniedSet = new Set<string>()
    const denyFile = (path: string, rule: string) => {
        s.denied.push({ path, line: 0, rule })
        deniedSet.add(path)
    }
    for (const f of walk.files) {
        if (f.size > SCAN_MAX_BYTES) {
            s.unscanned_large.push(f.path)
            denyFile(f.path, 'unscanned-large')
            continue
        }
        let buf: Buffer
        try {
            buf = readFileSync(f.path)
        } catch {
            s.skipped_unreadable.push(f.path)
            continue
        }
        if (buf.subarray(0, 8000).includes(0)) {
            s.unscanned_binary.push(f.path)
            denyFile(f.path, 'unscanned-binary')
            continue
        }
        s.files_scanned++
        const isTest = TEST_FILE_RX.test(f.rel)
        let deny = false
        for (const h of matchSecretValues(buf.toString('utf8'), f.rel)) {
            const hit = { path: f.path, line: h.line, rule: h.rule }
            if (isTest && PLACEHOLDER_RX.test(h.value)) s.test_placeholders.push(hit)
            else {
                s.denied.push(hit)
                deny = true
            }
        }
        if (deny) {
            s.value_files.push(f.path)
            deniedSet.add(f.path)
        }
    }
    const scanSet = new Set(walk.files.map((f) => f.path))
    for (const h of walk.hardlinks.values()) {
        if (h.paths.some(looksSecret)) {
            for (const p of h.paths) if (!looksSecret(p) && !deniedSet.has(p)) denyFile(p, 'hardlink-secret-name')
        } else if (h.paths.length < h.nlink) {
            for (const p of h.paths) if (scanSet.has(p) && !deniedSet.has(p)) denyFile(p, 'hardlink-outside')
        }
    }
    s.denied_files = [...deniedSet].sort()
    for (const p of s.denied_files) {
        if (/["\\\n\r]/.test(p)) fail(`비밀 값이 보인 파일의 이름에 " \\ 줄바꿈이 있어 거부 목록에 넣을 수 없습니다: ${JSON.stringify(p)}`)
    }
    const aliases = new Set<string>()
    for (const l of walk.links) {
        if (looksSecret(l.target)) {
            aliases.add(l.path)
            aliases.add(`${l.path}/*`)
        }
        for (const f of s.denied_files) {
            if (f === l.target) aliases.add(l.path)
            else if (within(f, l.target)) aliases.add(join(l.path, relative(l.target, f)))
        }
    }
    s.denied_link_paths = [...aliases].sort()
    s.git_closed_repos = repos.filter((r) => s.value_files.some((f) => within(f, r.root))).map((r) => r.root)
    return s
}

export const matchSecretValues = (text: string, rel: string): { line: number; rule: string; value: string }[] => {
    const hits: { line: number; rule: string; value: string }[] = []
    const lines = text.split(/\r?\n/)
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        for (const rule of SECRET_VALUE_RULES) {
            if (rule.scope && !rule.scope(rel, line)) continue
            const m = rule.rx.exec(line)
            if (!m) continue
            const below = rule.valueBelow ? yamlValueBelow(lines, i) : undefined
            if (rule.valueBelow && !below) continue
            const value = below ? below.value : (m[rule.value ?? 0] ?? '')
            if (rule.skip?.(value)) continue
            hits.push({ line: (below ? below.index : i) + 1, rule: rule.name, value })
        }
    }
    return hits
}

export const yamlValueBelow = (lines: string[], i: number): { index: number; value: string } | undefined => {
    const indent = (s: string) => s.length - s.trimStart().length
    for (let j = i + 1; j < lines.length; j++) {
        const t = lines[j].trim()
        if (!t || t.startsWith('#')) continue
        if (indent(lines[j]) <= indent(lines[i]) || /^-(\s|$)/.test(t) || /^["']?[\w.-]+["']?\s*:(\s|$)/.test(t)) return undefined
        const value = t.replace(/\s+#.*$/, '').replace(/^(["'])(.*)\1$/, '$2')
        return /^\S{8,}$/.test(value) ? { index: j, value } : undefined
    }
    return undefined
}

export const scanGitConfigs = (s: SecretScan, repos: GitRepo[]): void => {
    for (const repo of repos) {
        for (const f of gitConfigFiles(repo)) {
            let text: string
            try {
                text = readFileSync(f, 'utf8')
            } catch {
                continue
            }
            const hits = matchSecretValues(text, 'git-config.ini')
            for (const h of hits) s.denied.push({ path: f, line: h.line, rule: h.rule })
            if (hits.length && !s.git_closed_repos.includes(repo.root)) s.git_closed_repos.push(repo.root)
        }
    }
}

export const gitConfigFiles = (repo: GitRepo): string[] => {
    const files = [join(repo.commonDir, 'config'), join(repo.gitDir, 'config.worktree'), join(repo.commonDir, 'config.worktree')]
    return [...new Set(files)].filter((f) => existsSync(f))
}

export const ruleCounts = (s: SecretScan): { rule: string; lines: number; files: number; placeholders: number }[] => {
    const m = new Map<string, { lines: number; files: Set<string>; placeholders: number }>()
    const get = (rule: string) => m.get(rule) ?? m.set(rule, { lines: 0, files: new Set(), placeholders: 0 }).get(rule)!
    for (const h of s.denied) {
        const c = get(h.rule)
        c.lines++
        c.files.add(h.path)
    }
    for (const h of s.test_placeholders) get(h.rule).placeholders++
    return [...m].map(([rule, c]) => ({ rule, lines: c.lines, files: c.files.size, placeholders: c.placeholders }))
}

export const secretScanReport = (s: SecretScan): string[] => {
    const valueLines = s.denied.filter((h) => h.line > 0).length
    const hardlinks = s.denied.filter((h) => h.rule.startsWith('hardlink')).length
    const lines = [
        `실행 전 검사: 텍스트 파일 ${s.files_scanned}개를 읽음. 거부 ${s.denied_files.length}개 파일 = 비밀 값 ${s.value_files.length}개(${valueLines}줄) + 검사하지 못함(${SCAN_MAX_BYTES / 1024 / 1024}MB 초과 ${s.unscanned_large.length}개, 바이너리 ${s.unscanned_binary.length}개) + 하드 링크 ${hardlinks}개. 테스트 파일 자리표시 ${s.test_placeholders.length}줄. 값은 출력하지 않는다`,
        `  규칙별: ${
            ruleCounts(s)
                .map((c) => `${c.rule} ${c.files}파일/${c.lines}줄${c.placeholders ? `(표시만 ${c.placeholders}줄)` : ''}`)
                .join(', ') || '없음'
        }`,
    ]
    const valueHits = s.denied.filter((h) => h.line > 0 || h.rule.startsWith('hardlink'))
    for (const h of valueHits.slice(0, PRINT_CAP)) lines.push(`  거부  ${h.path}${h.line ? `:${h.line}` : ''}  ${h.rule}`)
    if (valueHits.length > PRINT_CAP) lines.push(`  ... 거부 ${valueHits.length - PRINT_CAP}건 더 (meta.json)`)
    for (const p of s.denied_link_paths.slice(0, PRINT_CAP)) lines.push(`  거부(링크 경로)  ${p}`)
    for (const h of s.test_placeholders.slice(0, PRINT_CAP)) lines.push(`  표시만  ${h.path}:${h.line}  ${h.rule}`)
    for (const r of s.git_closed_repos) lines.push(`  .git 닫음 (비밀 값 파일이 있는 저장소, --allow-git 이어도)  ${r}`)
    if (s.unscanned_large.length)
        lines.push(
            `  거부(${SCAN_MAX_BYTES / 1024 / 1024}MB 넘어 읽지 않음) ${s.unscanned_large.length}개: ${s.unscanned_large.slice(0, 10).join(', ')}`,
        )
    if (s.unscanned_binary.length)
        lines.push(
            `  거부(바이너리로 보여 읽지 않음) ${s.unscanned_binary.length}개: ${s.unscanned_binary.slice(0, 10).join(', ')}${s.unscanned_binary.length > 10 ? ' 외' : ''}`,
        )
    if (s.skipped_unreadable.length) lines.push(`  읽지 못함 ${s.skipped_unreadable.length}개: ${s.skipped_unreadable.slice(0, 10).join(', ')}`)
    return lines
}

export type GitState = {
    root: string
    head: string
    ref: string
    stash: string
    worktrees: string
    status: string[]
}
export type Snapshot = {
    git: GitState[]
    files: Map<string, string>
    truncated: boolean
}

export const gitState = (root: string, outDir: string): GitState => {
    const g = (...args: string[]) => sh(['git', '--no-optional-locks', '-C', root, ...args]).stdout
    const status = g('status', '--porcelain=v1', '-z', '--untracked-files=all')
        .split('\0')
        .filter(Boolean)
        .filter((tok) => {
            const path = tok.length > 3 && tok[2] === ' ' ? tok.slice(3) : tok
            return !within(join(root, path), outDir)
        })
        .sort()
    return {
        root,
        head: g('rev-parse', '-q', '--verify', 'HEAD').trim(),
        ref: g('symbolic-ref', '-q', 'HEAD').trim(),
        stash: sha256(g('stash', 'list')),
        worktrees: sha256(g('worktree', 'list', '--porcelain')),
        status,
    }
}

export const fileSignature = (p: string): string => {
    const st = lstatSync(p)
    if (st.isSymbolicLink()) return `link:${readlinkSync(p)}`
    if (st.isDirectory()) return 'dir'
    if (!st.isFile()) return `other:${st.mode}`
    if (looksSecret(p) || st.size > HASH_MAX_BYTES) return `stat:${st.size}:${st.mtimeMs}`
    return `sha256:${sha256(readFileSync(p))}`
}

export const takeSnapshot = (ctx: { outDir: string; reads: ReadTarget[] }, gitRoots: string[]): Snapshot => {
    const files = new Map<string, string>()
    let truncated = false
    const visit = (p: string) => {
        if (truncated) return
        if (within(p, ctx.outDir)) return
        if (files.size >= WALK_MAX_ENTRIES) {
            truncated = true
            return
        }
        let sig: string
        try {
            sig = fileSignature(p)
        } catch (e) {
            sig = `error:${(e as NodeJS.ErrnoException).code ?? 'unknown'}`
        }
        files.set(p, sig)
        if (sig === 'dir') {
            let names: string[] = []
            try {
                names = readdirSync(p).sort()
            } catch {
                return
            }
            for (const n of names) if (!WALK_SKIP_DIRS.has(n)) visit(join(p, n))
        }
    }
    for (const r of ctx.reads) visit(r.path)
    return { git: gitRoots.map((root) => gitState(root, ctx.outDir)), files, truncated }
}

export const compareSnapshots = (before: Snapshot, after: Snapshot): string[] => {
    const changes: string[] = []
    for (const b of before.git) {
        const a = after.git.find((x) => x.root === b.root)
        if (!a) continue
        if (a.head !== b.head) changes.push(`git ${b.root}: HEAD ${b.head || '(없음)'} -> ${a.head || '(없음)'}`)
        if (a.ref !== b.ref) changes.push(`git ${b.root}: 브랜치 ${b.ref || '(분리)'} -> ${a.ref || '(분리)'}`)
        if (a.stash !== b.stash) changes.push(`git ${b.root}: stash 목록이 바뀜`)
        if (a.worktrees !== b.worktrees) changes.push(`git ${b.root}: worktree 목록이 바뀜`)
        const bs = new Set(b.status)
        const as = new Set(a.status)
        for (const s of a.status) if (!bs.has(s)) changes.push(`git ${b.root}: status 추가 "${s}"`)
        for (const s of b.status) if (!as.has(s)) changes.push(`git ${b.root}: status 사라짐 "${s}"`)
    }
    for (const [p, sig] of before.files) {
        const now = after.files.get(p)
        if (now === undefined) changes.push(`파일 사라짐: ${p}`)
        else if (now !== sig) changes.push(`파일 바뀜: ${p}`)
    }
    for (const p of after.files.keys()) if (!before.files.has(p)) changes.push(`파일 생김: ${p}`)
    return changes
}

export const listResultFiles = (resultDir: string): { files: string[]; nonEmpty: number } => {
    const files: string[] = []
    let nonEmpty = 0
    const walk = (d: string) => {
        if (!existsSync(d)) return
        for (const n of readdirSync(d).sort()) {
            const p = join(d, n)
            const st = lstatSync(p)
            if (st.isDirectory()) walk(p)
            else {
                files.push(relative(resultDir, p))
                if (st.isFile() && st.size > 0) nonEmpty++
            }
        }
    }
    walk(resultDir)
    return { files, nonEmpty }
}
