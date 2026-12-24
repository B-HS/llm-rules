import { readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { pathExists } from './install-kit'

const ACCOUNT_FILE = '.claude.json'
const DATA_ENTRIES = ['settings.json', 'projects']
const INSTALLED_FILE = join('rules', 'llm-rules', 'core.md')
const SKIPPED_HOME_FOLDERS = ['Applications', 'Desktop', 'Documents', 'Downloads', 'Library', 'Movies', 'Music', 'Pictures', 'Public']

export const DEFAULT_CLAUDE_DIR = join(homedir(), '.claude')
export const CURRENT_CLAUDE_DIR = process.env.CLAUDE_CONFIG_DIR ? resolve(process.env.CLAUDE_CONFIG_DIR) : DEFAULT_CLAUDE_DIR

const isClaudeProfile = async (dir: string) => {
    if (await pathExists(join(dir, ACCOUNT_FILE))) return true
    const found = await Promise.all(DATA_ENTRIES.map((entry) => pathExists(join(dir, entry))))
    return found.every(Boolean)
}

export const toDisplayPath = (path: string) => (path.startsWith(join(homedir(), '/')) ? join('~', relative(homedir(), path)) : path)

/**
 * Finds the Claude Code config directories directly under the home directory.
 * The default directory and the one named by CLAUDE_CONFIG_DIR are always listed, even before their first use.
 */
export const detectClaudeProfiles = async () => {
    const entries = await readdir(homedir(), { withFileTypes: true }).catch(() => [])
    const candidates = entries
        .filter((entry) => (entry.isDirectory() || entry.isSymbolicLink()) && !SKIPPED_HOME_FOLDERS.includes(entry.name))
        .map((entry) => join(homedir(), entry.name))
        .sort()
    const checks = await Promise.all(candidates.map(isClaudeProfile))
    const dirs = [...new Set([DEFAULT_CLAUDE_DIR, CURRENT_CLAUDE_DIR, ...candidates.filter((_, index) => checks[index])])]
    return Promise.all(
        dirs.map(async (dir) => ({ dir, isCurrent: dir === CURRENT_CLAUDE_DIR, hasLlmRules: await pathExists(join(dir, INSTALLED_FILE)) })),
    )
}

export type ClaudeProfile = Awaited<ReturnType<typeof detectClaudeProfiles>>[number]
