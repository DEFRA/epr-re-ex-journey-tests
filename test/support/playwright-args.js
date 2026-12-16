import { shardFilePatterns, specFilter } from './shard.js'

const DECEMBER_TAG = '@decWaste'
const DECEMBER_ONLY_PATTERN = `${DECEMBER_TAG}|@decWindowOpen`
const SIMULATED_CLOCK_TAG = '@simulatedClock'
const TAG = /^@\w+$/

/** @type {Record<string, (file: string) => boolean>} */
const scopes = {
  all: () => true,
  admin: (file) => file.startsWith('admin/'),
  frontend: (file) => !file.startsWith('admin/')
}

/**
 * @param {string[]} files
 * @param {string} scope
 * @param {string} shard
 * @returns {string[]}
 */
const fileFilters = (files, scope, shard) => {
  const inScope = scopes[scope]

  if (!inScope) {
    throw new Error(`invalid scope: ${scope}`)
  }

  if (scope === 'all' && !shard) {
    return []
  }

  const scoped = files.filter(inScope)
  const filters = shard
    ? shardFilePatterns(scoped, shard)
    : scoped.toSorted().map(specFilter)

  if (filters.length === 0) {
    throw new Error(
      `no specs in the ${scope} scope${shard ? ` for shard ${shard}` : ''}`
    )
  }

  return filters
}

const suites = ['all', 'e2e']
const decemberScopes = ['all', 'only', 'exclude']

/**
 * The specs of one window run alone on the simulated clock, one at a time, as
 * they move the clock they share. Without a clock, every clock spec is left
 * out.
 * @param {string} suite
 * @param {string} december
 * @param {string} clock tag of one window's specs, or empty
 * @returns {string[]}
 */
const grepFlags = (suite, december, clock) => {
  if (!suites.includes(suite)) {
    throw new Error(`invalid suite for the browser specs: ${suite}`)
  }

  if (!decemberScopes.includes(december)) {
    throw new Error(`invalid december scope: ${december}`)
  }

  if (clock && !TAG.test(clock)) {
    throw new Error(`invalid clock specs tag: ${clock}`)
  }

  if (clock && december === 'only') {
    throw new Error(
      `clock specs ${clock} cannot run with december-scope only: both select by --grep`
    )
  }

  const leftOut = [
    ...(december === 'exclude' ? [DECEMBER_TAG] : []),
    ...(clock ? [] : [SIMULATED_CLOCK_TAG])
  ]

  return [
    ...(december === 'only' ? ['--grep', DECEMBER_ONLY_PATTERN] : []),
    ...(clock ? ['--grep', clock] : []),
    ...(leftOut.length > 0 ? ['--grep-invert', leftOut.join('|')] : []),
    ...(clock ? ['--workers=1'] : [])
  ]
}

/**
 * Shards deal out spec files before the grep applies, so a selection that only
 * a few files match would leave some shards with no test to run.
 * @param {string} suite
 * @param {string} december
 * @param {string} clock
 * @param {string} shard
 */
const assertShardable = (suite, december, clock, shard) => {
  if (shard && (suite !== 'e2e' || december === 'only' || clock)) {
    throw new Error(
      `shard needs test-suite e2e without december-scope only or clock specs, not ${suite} with ${december}${clock ? ` and ${clock}` : ''}`
    )
  }
}

/**
 * @param {string[]} files spec paths relative to test/specs
 * @param {{ scope?: string, suite?: string, december?: string, clock?: string, shard?: string }} selection
 * @returns {string[]} arguments for `playwright test`
 */
export const playwrightArgs = (
  files,
  { scope = 'all', suite = 'all', december = 'all', clock = '', shard = '' }
) => {
  assertShardable(suite, december, clock, shard)
  return [
    ...fileFilters(files, scope, shard),
    ...grepFlags(suite, december, clock)
  ]
}
