#!/usr/bin/env node
// Starts Vitest from the folder's real on-disk path.
//
// On Windows a terminal can hand over the working directory with a lower-case drive
// letter (VS Code's integrated terminal does: `c:\...`). Vitest is then started from
// `c:/.../node_modules/vitest`, while Vite resolves a test's `import 'vitest'` through
// realpath to `C:/.../node_modules/vitest`. Node treats the two URLs as different
// modules, so the test talks to a second @vitest/runner that was never set up, and
// every suite fails with "Cannot read properties of undefined (reading 'config')".
//
// Moving to the real path first and loading Vitest from it gives both sides the same
// spelling. Elsewhere the real path is the path itself, so this changes nothing.
import { realpathSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = realpathSync.native(process.cwd())

process.chdir(root)

await import(
  pathToFileURL(join(root, 'node_modules', 'vitest', 'vitest.mjs')).href
)
