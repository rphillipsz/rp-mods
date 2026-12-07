// command-details: adds an expandable entry under each Bash/PowerShell row in
// the thread, showing the full command and its stdout/stderr.
import { atom, memberOf, read, update } from 'claude-code'
import type { Register } from 'claude-code'

// Shell tools whose rows get an expandable entry.
const SHELLS = new Set(['Bash', 'PowerShell'])
const MAX_OUTPUT_CHARS = 8000

// One open/closed flag per tool row, keyed by the row's tool_use_id.
const isOpen = atom({ plugin: 'rp-mods', key: 'commandDetailsOpen' } as const, false)

type ShellInput = { command?: unknown; description?: unknown }
type ShellOutput = { stdout?: unknown; stderr?: unknown; interrupted?: unknown }

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

const clip = (text: string): string =>
  text.length > MAX_OUTPUT_CHARS
    ? `${text.slice(0, MAX_OUTPUT_CHARS)}\n… (${text.length - MAX_OUTPUT_CHARS} more characters)`
    : text

const firstLine = (text: string, max = 80): string => {
  const line = text.split(/\r?\n/)[0] ?? ''
  const more = line.length > max || text.includes('\n')
  return more ? `${line.slice(0, max)}…` : line
}

export const register: Register = on => {
  // Unfold "Ran N shell commands" groups so each command gets its own row.
  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    const hasShell = e.props.calls.some(call => SHELLS.has(call.tool))
    if (!hasShell || e.props.isExpanded) return next(e)
    return next({ ...e, props: { ...e.props, isExpanded: true } })
  })

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    if (!SHELLS.has(e.props.tool)) return next(e)

    const { Box, Text, Button } = $.ui.resolve(e)
    const row = await next(e)

    const input = (e.props.input ?? {}) as ShellInput
    const command = str(input.command)
    if (!command) return row

    const flag = memberOf(isOpen, e)
    const open = await read($, flag)
    const toggle = () => update($, flag, v => !v)

    const out = (e.props.output ?? undefined) as ShellOutput | string | undefined
    const stdout = typeof out === 'string' ? out : str(out?.stdout)
    const stderr = typeof out === 'string' ? '' : str(out?.stderr)

    const status = e.props.isRunning
      ? 'running'
      : e.props.isInterrupted
        ? 'interrupted'
        : e.props.isErrored
          ? 'failed'
          : 'done'

    return (
      <Box flexDirection="column">
        {row}
        <Button key={`cmd-${e.requestId}`} onPress={toggle}>
          <Text dimColor>
            {open ? '▾' : '▸'} {e.props.tool}: {firstLine(command)} ({status})
          </Text>
        </Button>
        {open && (
          <Box flexDirection="column" borderStyle="round" paddingX={1}>
            <Text bold>Command</Text>
            <Text>{command}</Text>
            {e.props.isRunning ? (
              <Text dimColor>Still running…</Text>
            ) : (
              <Box flexDirection="column">
                <Text bold>Output</Text>
                {stdout ? <Text>{clip(stdout)}</Text> : <Text dimColor>(no stdout)</Text>}
                {stderr ? (
                  <Box flexDirection="column">
                    <Text bold color="red">stderr</Text>
                    <Text>{clip(stderr)}</Text>
                  </Box>
                ) : null}
              </Box>
            )}
          </Box>
        )}
      </Box>
    )
  })
}
