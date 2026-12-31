import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, afterEach, describe, it } from 'node:test'

import simulatedDates from './simulated-dates.json' with { type: 'json' }

const scratch = mkdtempSync(join(tmpdir(), 'simulated-dates-'))
const clockFile = join(scratch, 'clock.txt')

// Read when the clock module loads, so a move drives the scratch clock rather
// than the one the repository's own stack reads.
process.env.FAKE_CLOCK_FILE = clockFile
const { instantOf, moveToSimulatedDate, simulatedDateStartingAt } =
  await import('./simulated-dates.js')

after(() => rmSync(scratch, { recursive: true, force: true }))

/** @import { SimulatedDate } from './simulated-dates.js' */

const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/

// The 2026 deadlines, in UTC, which is UK time before British Summer Time.
const PRN_ISSUING_CLOSES = Date.parse('2027-01-31T23:30:00Z')
const ACCREDITED_CORRECTIONS_CLOSE = Date.parse('2027-02-28T00:00:00Z')
const REGISTERED_ONLY_CORRECTIONS_CLOSE = Date.parse('2027-03-21T00:00:00Z')

describe('instantOf', () => {
  for (const name of /** @type {SimulatedDate[]} */ (
    Object.keys(simulatedDates)
  )) {
    it(`should give an instant the stack can start on for ${name}`, () => {
      assert.match(instantOf(name), INSTANT)
    })
  }

  it('should refuse a simulated date it does not know', () => {
    assert.throws(
      // @ts-expect-error an unknown name is what is being refused
      () => instantOf('2026-activities-ajar'),
      /unknown simulated date: 2026-activities-ajar/
    )
  })
})

describe('the simulated dates', () => {
  it('should start 2026-activities-open before the first 2026 window closes', () => {
    assert.ok(
      Date.parse(instantOf('2026-activities-open')) < PRN_ISSUING_CLOSES
    )
  })

  it('should start 2026-correction-deadline while accredited 2026 summary logs can still be corrected', () => {
    assert.ok(
      Date.parse(instantOf('2026-correction-deadline')) <
        ACCREDITED_CORRECTIONS_CLOSE
    )
  })

  it('should start 2026-activities-closed once every 2026 window has closed, which is where the correction deadline spec moves the clock', () => {
    assert.ok(
      Date.parse(instantOf('2026-activities-closed')) >=
        REGISTERED_ONLY_CORRECTIONS_CLOSE
    )
  })
})

describe('moveToSimulatedDate', () => {
  afterEach(() => {
    delete process.env.PW_SIMULATED_DATE
    delete process.env.PW_SIMULATED_CLOCK_START
  })

  it('should move the clock forwards to a later simulated date', () => {
    process.env.PW_SIMULATED_DATE = '2026-correction-deadline'

    moveToSimulatedDate('2026-activities-closed')

    assert.equal(
      readFileSync(clockFile, 'utf8'),
      new Date(instantOf('2026-activities-closed')).toISOString()
    )
  })

  it('should move the clock from the leg started on PW_SIMULATED_CLOCK_START when PW_SIMULATED_DATE is not set', () => {
    process.env.PW_SIMULATED_CLOCK_START = instantOf('2026-correction-deadline')

    moveToSimulatedDate('2026-activities-closed')

    assert.equal(
      readFileSync(clockFile, 'utf8'),
      new Date(instantOf('2026-activities-closed')).toISOString()
    )
  })

  it('should refuse to move the clock backwards', () => {
    process.env.PW_SIMULATED_DATE = '2026-activities-closed'

    assert.throws(
      () => moveToSimulatedDate('2026-correction-deadline'),
      /cannot move the clock from '2026-activities-closed' to '2026-correction-deadline'/
    )
  })

  it('should refuse to move the clock to the date it started on', () => {
    process.env.PW_SIMULATED_DATE = '2026-activities-open'

    assert.throws(
      () => moveToSimulatedDate('2026-activities-open'),
      /only forwards/
    )
  })

  it('should refuse to move the clock on a leg on real time', () => {
    assert.throws(
      () => moveToSimulatedDate('2026-activities-closed'),
      /cannot move the clock from '' to '2026-activities-closed'/
    )
  })
})

describe('simulatedDateStartingAt', () => {
  it('should name the simulated date that starts on an instant', () => {
    assert.equal(
      simulatedDateStartingAt(instantOf('2026-correction-deadline')),
      '2026-correction-deadline'
    )
  })

  it('should name none for an instant no simulated date starts on, or none at all', () => {
    assert.equal(simulatedDateStartingAt('2027-01-01T00:00:00Z'), '')
    assert.equal(simulatedDateStartingAt(''), '')
  })

  it('should start every simulated date on its own instant, so an instant names one date', () => {
    const instants = Object.values(simulatedDates).map(Date.parse)
    assert.equal(new Set(instants).size, instants.length)
  })
})
