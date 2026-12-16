import { test } from '@playwright/test'

/**
 * Runs the enclosing describe only on a stack started on the simulated clock
 * at that instant (`simulated-clock-start`). Nothing moves the clock during a
 * run, so specs for every date run in parallel, each on its own stack.
 *
 * @param {string} instant
 */
export const onSimulatedDate = (instant) =>
  test.skip(
    Date.parse(process.env.PW_SIMULATED_CLOCK_START ?? '') !==
      Date.parse(instant),
    `runs only on a stack started on the simulated clock at ${instant}`
  )
