import { test } from '@playwright/test'

import { instantOf } from './simulated-dates.js'

/** @import { SimulatedDate } from './simulated-dates.js' */

/**
 * Runs the enclosing describe only on the leg started on that simulated date
 * (`simulated-date`). Nothing moves the clock during a run, so specs for every
 * date run in parallel, each on its own stack.
 *
 * @param {SimulatedDate} name
 */
export const onSimulatedDate = (name) =>
  test.skip(
    Date.parse(process.env.PW_SIMULATED_CLOCK_START ?? '') !==
      Date.parse(instantOf(name)),
    `runs only on the ${name} leg`
  )
