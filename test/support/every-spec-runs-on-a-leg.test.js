import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { DECEMBER_TAG, SIMULATED_CLOCK_TAG } from './playwright-args.js'

const specs = fileURLToPath(new URL('../specs', import.meta.url))

describe('every spec runs on a CI leg', () => {
  it('should refuse a spec tagged both @decWaste and @simulatedClock, which the December leg and the clock legs each leave out', () => {
    const specsOnNoLeg = readdirSync(specs, {
      recursive: true,
      encoding: 'utf8'
    })
      .filter((file) => file.endsWith('.e2e.js'))
      .filter((file) => {
        const source = readFileSync(join(specs, file), 'utf8')
        return (
          source.includes(DECEMBER_TAG) && source.includes(SIMULATED_CLOCK_TAG)
        )
      })

    assert.deepEqual(specsOnNoLeg, [])
  })
})
