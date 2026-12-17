import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { INSTANT } from '../../playwright-args.js'
import simulatedDates from './simulated-dates.json' with { type: 'json' }
import { instantOf } from './simulated-dates.js'

/** @import { SimulatedDate } from './simulated-dates.js' */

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
