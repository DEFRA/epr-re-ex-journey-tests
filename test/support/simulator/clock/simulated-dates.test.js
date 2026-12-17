import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { instantOf } from './simulated-dates.js'

describe('instantOf', () => {
  it('should give the instant a simulated date starts on', () => {
    assert.equal(instantOf('2026-activities-closed'), '2027-03-21T12:00:00Z')
  })

  it('should refuse a simulated date it does not know', () => {
    assert.throws(
      // @ts-expect-error an unknown name is what is being refused
      () => instantOf('2026-activities-ajar'),
      /unknown simulated date: 2026-activities-ajar/
    )
  })
})
