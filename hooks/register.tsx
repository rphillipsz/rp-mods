import type { Register } from 'claude-code'

import { register as autoUpdate } from './mods/auto-update'
import { register as commandDetails } from './mods/command-details'

// Every mod in this bundle. To add one: put it in ./mods/<name>.tsx,
// export `register` from it, import it here and call it below.
export const register: Register = (on, options) => {
  commandDetails(on, options)
  autoUpdate(on, options)
}
