export type EntryOpen = boolean

declare module 'claude-code' {
  interface PluginState {
    'rp-mods': {
      // command-details: open/closed flag per shell-command row
      commandDetailsOpen: StateFamily<EntryOpen>
    }
  }
}
