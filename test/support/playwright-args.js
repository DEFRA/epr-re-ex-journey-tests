import { shardFilePatterns, specFilter } from './shard.js'

export const DECEMBER_TAG = '@decWaste'
const DECEMBER_ONLY_PATTERN = `${DECEMBER_TAG}|@decWindowOpen`
export const SIMULATED_CLOCK_TAG = '@simulatedClock'
export const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/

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
 * A stack started on the simulated clock runs only the specs that need it, as
 * the rest expect today's date. Any other stack leaves them out.
 * @param {string} suite
 * @param {string} december
 * @param {string} simulatedClockStart instant the stack started on, or empty
 * @returns {string[]}
 */
const grepFlags = (suite, december, simulatedClockStart) => {
  if (!suites.includes(suite)) {
    throw new Error(`invalid suite for the browser specs: ${suite}`)
  }

  if (!decemberScopes.includes(december)) {
    throw new Error(`invalid december scope: ${december}`)
  }

  if (simulatedClockStart && !INSTANT.test(simulatedClockStart)) {
    throw new Error(`invalid simulated clock start: ${simulatedClockStart}`)
  }

  if (simulatedClockStart && december === 'only') {
    throw new Error(
      'a simulated clock stack cannot run december-scope only: both select by --grep'
    )
  }

  const leftOut = [
    ...(december === 'exclude' ? [DECEMBER_TAG] : []),
    ...(simulatedClockStart ? [] : [SIMULATED_CLOCK_TAG])
  ]

  return [
    ...(december === 'only' ? ['--grep', DECEMBER_ONLY_PATTERN] : []),
    ...(simulatedClockStart ? ['--grep', SIMULATED_CLOCK_TAG] : []),
    ...(leftOut.length > 0 ? ['--grep-invert', leftOut.join('|')] : [])
  ]
}

/**
 * Shards deal out spec files before the grep applies, so a selection that only
 * a few files match would leave some shards with no test to run.
 * @param {string} suite
 * @param {string} december
 * @param {string} simulatedClockStart
 * @param {string} shard
 */
const assertShardable = (suite, december, simulatedClockStart, shard) => {
  if (
    shard &&
    (suite !== 'e2e' || december === 'only' || simulatedClockStart)
  ) {
    throw new Error(
      `shard needs test-suite e2e without december-scope only or a simulated clock, not ${suite} with ${december}`
    )
  }
}

/**
 * @param {string[]} files spec paths relative to test/specs
 * @param {{ scope?: string, suite?: string, december?: string, simulatedClockStart?: string, shard?: string }} selection
 * @returns {string[]} arguments for `playwright test`
 */
export const playwrightArgs = (
  files,
  {
    scope = 'all',
    suite = 'all',
    december = 'all',
    simulatedClockStart = '',
    shard = ''
  }
) => {
  assertShardable(suite, december, simulatedClockStart, shard)
  return [
    ...fileFilters(files, scope, shard),
    ...grepFlags(suite, december, simulatedClockStart)
  ]
}
