import { spawnSync } from 'node:child_process'
import { globSync, writeFileSync } from 'node:fs'

import { playwrightArgs } from '../test/support/playwright-args.js'
import { simulatedDateStartingAt } from '../test/support/simulator/clock/simulated-dates.js'

const runBrowserSpecs = () => {
  const files = globSync('**/*.e2e.js', { cwd: 'test/specs' })
  const selection = playwrightArgs(files, {
    scope: process.env.PW_SCOPE,
    suite: process.env.PW_SUITE,
    december: process.env.PW_DECEMBER,
    // shortcut: run-journey-tests@main sets only PW_SIMULATED_CLOCK_START until
    // this change merges; drop the fallback once main sets PW_SIMULATED_DATE.
    simulatedDate:
      process.env.PW_SIMULATED_DATE ||
      simulatedDateStartingAt(process.env.PW_SIMULATED_CLOCK_START ?? ''),
    shard: process.env.PW_SHARD
  })
  const { status } = spawnSync(
    'node_modules/.bin/playwright',
    [
      'test',
      '--config=playwright.config.js',
      ...selection,
      ...process.argv.slice(2)
    ],
    { stdio: 'inherit' }
  )
  return status === 0
}

const passed = (() => {
  try {
    return runBrowserSpecs()
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    return false
  }
})()

if (!passed) {
  writeFileSync('FAILED', '')
}
