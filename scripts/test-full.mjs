// Runs the test suite in full mode (§14: full-size inputs), cross-platform.
import { spawnSync } from 'node:child_process'
const r = spawnSync('npx', ['vitest', 'run', ...process.argv.slice(2)], { stdio: 'inherit', shell: true, env: { ...process.env, JSPDF_LITE_FULL: '1' } })
process.exit(r.status ?? 1)
