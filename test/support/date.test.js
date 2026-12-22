import assert from 'node:assert/strict'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  accreditationEndFor,
  isPrnIssuingWindowOpen,
  tableDateOf
} from './date.js'
import { evaluateUnderClock } from './simulator/clock/under-clock.js'

const here = dirname(fileURLToPath(import.meta.url))

/**
 * @param {string} instant
 * @param {string} module
 * @param {string} name
 */
const exportedAt = (instant, module, name) =>
  evaluateUnderClock(
    instant,
    `const m = await import('${join(here, module)}')
     const value = m['${name}']
     console.log(typeof value === 'function' ? value() : value)`
  )

const instants = [
  { instant: '2026-06-15T12:00:00Z', year: '2026' },
  { instant: '2027-12-31T23:59:00Z', year: '2027' },
  { instant: '2028-01-01T00:00:30Z', year: '2028' }
]

describe('the current year', () => {
  for (const { instant, year } of instants) {
    it(`should be ${year} at ${instant}`, () => {
      assert.equal(exportedAt(instant, 'date.js', 'currentYear'), year)
    })

    it(`should start seeded organisations on 1 january ${year} at ${instant}`, () => {
      assert.equal(
        exportedAt(instant, 'seeding/organisation.js', 'SEEDED_VALID_FROM'),
        `${year}-01-01`
      )
    })

    it(`should apply seeded organisations on 31 december ${Number(year) - 1} at ${instant}`, () => {
      assert.equal(
        exportedAt(instant, 'seeding/organisation.js', 'SEEDED_CREATED_ON'),
        `${Number(year) - 1}-12-31`
      )
    })
  }
})

describe('whether a relevant year is open for PRNs', () => {
  const cases = [
    { now: '2026-06-15T12:00:00Z', year: 2026, open: true },
    { now: '2027-01-31T23:59:59.999Z', year: 2026, open: true },
    { now: '2027-02-01T00:00:00Z', year: 2026, open: false },
    { now: '2027-02-01T00:00:00Z', year: 2027, open: true },
    { now: '2026-11-20T09:00:00Z', year: 2027, open: true }
  ]

  for (const { now, year, open } of cases) {
    it(`should be ${open ? 'open' : 'closed'} for ${year} at ${now}`, () => {
      assert.equal(isPrnIssuingWindowOpen(year, new Date(now)), open)
    })
  }
})

describe('the end of an accreditation', () => {
  const cases = [
    { validFrom: '2026-01-01', validTo: '2026-12-31' },
    { validFrom: '2026-02-02', validTo: '2026-12-31' },
    { validFrom: '2026-12-31', validTo: '2026-12-31' }
  ]

  for (const { validFrom, validTo } of cases) {
    it(`should be ${validTo} for one valid from ${validFrom}`, () => {
      assert.equal(accreditationEndFor(validFrom), validTo)
    })
  }
})

describe('tableDateOf', () => {
  it('shortens the month to three letters, as the PRN tables show it', () => {
    assert.equal(tableDateOf('21 December 2026'), '21 Dec 2026')
  })

  it('shows September as Sep', () => {
    assert.equal(tableDateOf('3 September 2026'), '3 Sep 2026')
  })

  it('leaves a date not yet set empty', () => {
    assert.equal(tableDateOf(''), '')
  })
})
