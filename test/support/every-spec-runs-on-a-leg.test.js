import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  CLOCK_TAG_PREFIX,
  DECEMBER_TAG,
  clockTagOf,
  playwrightArgs
} from './playwright-args.js'
import simulatedDates from './simulator/clock/simulated-dates.json' with { type: 'json' }

const root = fileURLToPath(new URL('../..', import.meta.url))
const specsDirectory = join(root, 'test/specs')

const specFiles = readdirSync(specsDirectory, {
  recursive: true,
  encoding: 'utf8'
}).filter((file) => file.endsWith('.e2e.js'))

const specs = specFiles.map((file) => ({
  file,
  source: readFileSync(join(specsDirectory, file), 'utf8')
}))

const simulatedDateNames = Object.keys(simulatedDates)
const knownClockTags = simulatedDateNames.map(clockTagOf)

/**
 * @param {string} source
 * @returns {string[]}
 */
const clockTagsIn = (source) =>
  source.match(new RegExp(`${CLOCK_TAG_PREFIX}\\w*`, 'g')) ?? []

/** @typedef {{ suites?: ListedSuite[], specs?: { title: string }[], file?: string }} ListedSuite */

/**
 * @param {ListedSuite} suite
 * @param {string} file
 * @returns {string[]}
 */
const testsIn = (suite, file = '') => [
  ...(suite.specs ?? []).map((spec) => `${suite.file ?? file} › ${spec.title}`),
  ...(suite.suites ?? []).flatMap((child) => testsIn(child, suite.file ?? file))
]

/**
 * The tests Playwright picks for a leg, listed without running them.
 * @param {{ simulatedDate?: string }} selection
 * @returns {string[]}
 */
const testsPickedFor = (selection) =>
  testsIn(
    JSON.parse(
      execFileSync(
        'node_modules/.bin/playwright',
        [
          'test',
          '--config=playwright.config.js',
          '--list',
          '--reporter=json',
          ...playwrightArgs(specFiles, selection)
        ],
        {
          cwd: root,
          encoding: 'utf8',
          env: {
            ...process.env,
            NODE_OPTIONS: '--loader esm-module-alias/loader'
          },
          stdio: ['ignore', 'pipe', 'ignore']
        }
      )
    )
  )

describe('every spec runs on a CI leg', () => {
  it('should refuse a spec tagged both @decWaste and a clock tag, which the December leg and the clock legs each leave out', () => {
    const specsOnNoLeg = specs
      .filter(
        ({ source }) =>
          source.includes(DECEMBER_TAG) && clockTagsIn(source).length > 0
      )
      .map(({ file }) => file)

    assert.deepEqual(specsOnNoLeg, [])
  })

  it('should refuse a clock tag that names no simulated date', () => {
    const unknownTags = specs
      .flatMap(({ source }) => clockTagsIn(source))
      .filter((tag) => !knownClockTags.includes(tag))

    assert.deepEqual(unknownTags, [])
  })

  it('should refuse a tag that names a simulated date without the clock prefix', () => {
    const misspeltTags = simulatedDateNames.flatMap((name) => {
      const tag = clockTagOf(name)
      const datePart = tag.slice(CLOCK_TAG_PREFIX.length)
      return specs
        .flatMap(
          ({ source }) =>
            source.match(new RegExp(`@\\w*${datePart}\\b`, 'g')) ?? []
        )
        .filter((found) => found !== tag)
    })

    assert.deepEqual(misspeltTags, [])
  })

  it('should give every simulated date a leg in this repository, and no leg a date it does not know', () => {
    const workflow = readFileSync(
      join(root, '.github/workflows/check-pull-request.yml'),
      'utf8'
    )
    const legDates = [
      ...workflow.matchAll(/^\s*simulated-date: ([\w-]+)\s*$/gm)
    ].map(([, name]) => name)

    assert.deepEqual(legDates.toSorted(), simulatedDateNames.toSorted())
  })

  it('should move the clock only through moveToSimulatedDate, which keeps to the simulated dates and moves forwards', () => {
    const specsSettingTheClock = specs
      .filter(({ source }) => source.includes('simulated-clock.js'))
      .map(({ file }) => file)

    assert.deepEqual(specsSettingTheClock, [])
  })

  it('should keep a spec that moves the clock alone on its leg, since the clock moves for every spec beside it', () => {
    const sharedLegs = specs
      .filter(({ source }) => source.includes('moveToSimulatedDate('))
      .flatMap(({ file, source }) =>
        clockTagsIn(source).flatMap((tag) =>
          specs
            .filter(
              (other) =>
                other.file !== file && clockTagsIn(other.source).includes(tag)
            )
            .map((other) => `${tag}: ${file} and ${other.file}`)
        )
      )

    assert.deepEqual(sharedLegs, [])
  })

  it('should not retry a spec that moves the clock, since a retry starts on the date it moved to', () => {
    const retryingSpecs = specs
      .filter(
        ({ source }) =>
          source.includes('moveToSimulatedDate(') &&
          !source.includes('test.describe.configure({ retries: 0 })')
      )
      .map(({ file }) => file)

    assert.deepEqual(retryingSpecs, [])
  })

  it('should run each simulated date’s tests on its own leg alone, and none of them on real time', () => {
    const picked = simulatedDateNames.map((simulatedDate) =>
      testsPickedFor({ simulatedDate })
    )
    const onRealTime = testsPickedFor({})
    const pickedTests = picked.flat()

    assert.deepEqual(
      simulatedDateNames.filter((_, leg) => picked[leg].length === 0),
      [],
      'a simulated date picks no test'
    )
    assert.deepEqual(
      pickedTests.filter((test, index) => pickedTests.indexOf(test) !== index),
      [],
      'a test runs on two simulated dates'
    )
    assert.deepEqual(
      onRealTime.filter((test) => pickedTests.includes(test)),
      [],
      'a simulated date test runs on real time'
    )
  })
})
