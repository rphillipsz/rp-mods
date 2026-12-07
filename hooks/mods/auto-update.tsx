// auto-update: keeps rp-mods current in every open session.
//
// Every 30 minutes (and once shortly after a session starts) each session
// compares the latest commit on GitHub with the commit Claude Code installed.
// When GitHub is ahead, one session (claimed through the shared store) runs
// `claude plugin marketplace update` + `claude plugin update`. Every session
// then sees the newer installed commit and runs /reload-plugins when idle.
import type { EngineInterface, Register } from 'claude-code'

const MARKETPLACE = 'rp-mods'
const CHECK_EVERY_MS = 30 * 60 * 1000
const FIRST_CHECK_MS = 60 * 1000
const CLAIM_KEY = 'autoUpdateClaim'
const CLAIM_TTL_MS = 15 * 60 * 1000

type Installed = { plugins?: Record<string, Array<{ scope?: string; gitCommitSha?: string }>> }
type Marketplaces = Record<string, { installLocation?: string }>
type Claim = { sha: string; at: number }

// ~/.claude/plugins, from the installed copy's root:
// <plugins>/cache/<marketplace>/<plugin>/<version>
const pluginsDir = (root: string): string | undefined => {
  const parts = root.split(/[\\/]+/)
  const at = parts.lastIndexOf('cache')
  return at > 0 && parts.length - at === 4 ? parts.slice(0, at).join('/') : undefined
}

const readJson = async <T,>($: EngineInterface, path: string): Promise<T | undefined> => {
  try {
    return JSON.parse(await $.fs.read(path)) as T
  } catch {
    return undefined
  }
}

const installedSha = async ($: EngineInterface, dir: string): Promise<string | undefined> => {
  const data = await readJson<Installed>($, `${dir}/installed_plugins.json`)
  const entries = data?.plugins?.[`${$.plugin.name}@${MARKETPLACE}`] ?? []
  return (entries.find(e => e.scope === 'user') ?? entries[0])?.gitCommitSha
}

const remoteSha = async ($: EngineInterface, dir: string): Promise<string | undefined> => {
  const markets = await readJson<Marketplaces>($, `${dir}/known_marketplaces.json`)
  const clone = markets?.[MARKETPLACE]?.installLocation
  if (!clone) return undefined
  const { exitCode, stdout } = await $.process.run(
    ['git', '-C', clone, 'ls-remote', 'origin', 'HEAD'],
    { timeoutMs: 60_000 },
  )
  if (exitCode !== 0) return undefined
  return stdout.trim().split(/\s+/)[0] || undefined
}

// The claude executable: on PATH, else the binary of this session's process.
const findClaude = async ($: EngineInterface): Promise<string | undefined> => {
  const tryRun = async (argv: string[]) => {
    try {
      return await $.process.run(argv, { timeoutMs: 20_000 })
    } catch {
      return undefined
    }
  }
  if ((await tryRun(['claude', '--version']))?.exitCode === 0) return 'claude'
  const pid = (await $.process.hookEnv()).CLAUDE_PID
  if (!pid) return undefined
  const win = await tryRun([
    'powershell', '-NoProfile', '-Command', `(Get-Process -Id ${Number(pid)}).Path`,
  ])
  const winPath = win?.exitCode === 0 ? win.stdout.trim() : ''
  if (winPath) return winPath
  const ps = await tryRun(['ps', '-o', 'comm=', '-p', String(Number(pid))])
  const psPath = ps?.exitCode === 0 ? ps.stdout.trim() : ''
  return psPath || undefined
}

// One session claims each new commit so the update runs once.
const claim = async ($: EngineInterface, sha: string): Promise<boolean> => {
  const now = await $.clock.now()
  const held = await $.store.get(CLAIM_KEY, { isVersioned: true })
  const prior = held.value as Claim | undefined
  if (prior && prior.sha === sha && now - prior.at < CLAIM_TTL_MS) return false
  const value: Claim = { sha, at: now }
  const { isSet } = await $.store.set(CLAIM_KEY, value, { ifVersion: held.version })
  return isSet
}

const runUpdate = async ($: EngineInterface): Promise<boolean> => {
  const claude = await findClaude($)
  if (!claude) {
    $.ui.log('auto-update: could not find the claude executable', { to: 'debug' })
    return false
  }
  const steps = [
    [claude, 'plugin', 'marketplace', 'update', MARKETPLACE],
    [claude, 'plugin', 'update', `${$.plugin.name}@${MARKETPLACE}`, '--scope', 'user'],
  ]
  for (const argv of steps) {
    const { exitCode, stderr, stdout } = await $.process.run(argv, { timeoutMs: 300_000 })
    if (exitCode !== 0) {
      $.ui.log(`auto-update: "${argv.slice(1).join(' ')}" failed: ${stderr || stdout}`, {
        to: 'debug',
      })
      return false
    }
  }
  return true
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    const dir = pluginsDir($.plugin.root)
    // Not an installed copy (e.g. a dev folder): nothing to update.
    if (!dir) return started

    // The commit this session's code came from; a reload runs this again.
    const loaded = await installedSha($, dir)
    let busy = false

    const check = async () => {
      if (busy) return
      busy = true
      try {
        const remote = await remoteSha($, dir)
        let installed = await installedSha($, dir)
        if (remote && installed && remote !== installed && (await claim($, remote))) {
          if (await runUpdate($)) installed = await installedSha($, dir)
        }
        if (installed && loaded && installed !== loaded) {
          $.ui.toast(`rp-mods updated (${installed.slice(0, 7)}), reloading plugins`)
          await $.command.run({ command: 'reload-plugins' })
        }
      } catch (err) {
        $.ui.log(`auto-update: check failed: ${String(err)}`, { to: 'debug' })
      } finally {
        busy = false
      }
    }

    $.clock.after(FIRST_CHECK_MS, () => void check())
    $.clock.every(CHECK_EVERY_MS, () => void check())
    return started
  })
}
