# rp-mods

Personal Claude mods, bundled into a single plugin so one install brings them all.

## Mods

- **command-details**: under each Bash or PowerShell command in a thread, adds a
  line you can click to expand the full command and its output (stdout and
  stderr). The entry stays in the thread after the "Running a command" status
  goes away. Groups like "Ran 3 shell commands" are unfolded so each command
  gets its own entry.

- **auto-update**: every 30 minutes, checks GitHub for a newer commit. When
  there is one, a single session runs `claude plugin marketplace update` and
  `claude plugin update`, and every open session then runs `/reload-plugins`
  when idle. Works in sessions that had rp-mods loaded when they started.

## Install

At the prompt of a terminal session:

```
/plugin install rp-mods --marketplace rphillipsz/rp-mods
```

From a shell:

```
claude plugin install rp-mods --marketplace rphillipsz/rp-mods
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box,
then Plugins, Add marketplace with `rphillipsz/rp-mods`, then Add plugin.

## Adding a mod

1. Put it in `hooks/mods/<name>.tsx`, exporting `register`.
2. Import it in `hooks/register.tsx` and call it inside `register`.
3. Declare any `$.state` values it keeps under `'rp-mods'` in `types/index.d.ts`.
4. Bump `version` in `.claude-plugin/plugin.json`, commit and push.
