import { shardFilePatterns, specFilter } from './shard.js'
import { isSimulatedDate } from './simulator/clock/simulated-dates.js'

export const DECEMBER_TAG = '@decWaste'
const DECEMBER_ONLY_PATTERN = `${DECEMBER_TAG}|@decWindowOpen`
export const CLOCK_TAG_PREFIX = '@clock'

/**
 * Tags are camelCase, so '2026-activities-open' is tagged @clock2026ActivitiesOpen.
 * @param {string} simulatedDate
 * @returns {string} the tag of the specs that run on that simulated date's leg
 */
export const clockTagOf = (simulatedDate) =>
  CLOCK_TAG_PREFIX +
  simulatedDate
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('')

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
 * A stack started on a simulated date runs only the specs tagged for it, as
 * the rest expect today's date. Any other stack leaves out every clock spec.
 * @param {string} suite
 * @param {string} december
 * @param {string} simulatedDate name of the date the stack started on, or empty
 * @returns {string[]}
 */
const grepFlags = (suite, december, simulatedDate) => {
  if (!suites.includes(suite)) {
    throw new Error(`invalid suite for the browser specs: ${suite}`)
  }

  if (!decemberScopes.includes(december)) {
    throw new Error(`invalid december scope: ${december}`)
  }

  if (simulatedDate && !isSimulatedDate(simulatedDate)) {
    throw new Error(`unknown simulated date: ${simulatedDate}`)
  }

  if (simulatedDate && december === 'only') {
    throw new Error(
      'a simulated clock stack cannot run december-scope only: both select by --grep'
    )
  }

  const leftOut = [
    ...(december === 'exclude' ? [DECEMBER_TAG] : []),
    ...(simulatedDate ? [] : [CLOCK_TAG_PREFIX])
  ]

  return [
    ...(december === 'only' ? ['--grep', DECEMBER_ONLY_PATTERN] : []),
    ...(simulatedDate ? ['--grep', `${clockTagOf(simulatedDate)}\\b`] : []),
    ...(leftOut.length > 0 ? ['--grep-invert', leftOut.join('|')] : [])
  ]
}

/**
 * Shards deal out spec files before the grep applies, so a selection that only
 * a few files match would leave some shards with no test to run.
 * @param {string} suite
 * @param {string} december
 * @param {string} simulatedDate
 * @param {string} shard
 */
const assertShardable = (suite, december, simulatedDate, shard) => {
  if (shard && (suite !== 'e2e' || december === 'only' || simulatedDate)) {
    throw new Error(
      `shard needs test-suite e2e without december-scope only or a simulated clock, not ${suite} with ${december}`
    )
  }
}

/**
 * @param {string[]} files spec paths relative to test/specs
 * @param {{ scope?: string, suite?: string, december?: string, simulatedDate?: string, shard?: string }} selection
 * @returns {string[]} arguments for `playwright test`
 */
export const playwrightArgs = (
  files,
  {
    scope = 'all',
    suite = 'all',
    december = 'all',
    simulatedDate = '',
    shard = ''
  }
) => {
  assertShardable(suite, december, simulatedDate, shard)
  return [
    ...fileFilters(files, scope, shard),
    ...grepFlags(suite, december, simulatedDate)
  ]
}
