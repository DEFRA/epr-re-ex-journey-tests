import { setSimulatedNow } from './simulated-clock.js'
import simulatedDates from './simulated-dates.json' with { type: 'json' }

/** @typedef {keyof typeof simulatedDates} SimulatedDate */

/**
 * @param {string} name
 * @returns {name is SimulatedDate}
 */
export const isSimulatedDate = (name) => Object.hasOwn(simulatedDates, name)

/**
 * @param {SimulatedDate} name a leg's simulated date, for example '2026-activities-closed'
 * @returns {string} the instant the leg's stack starts on
 */
export const instantOf = (name) => {
  if (!isSimulatedDate(name)) {
    throw new Error(`unknown simulated date: ${name}`)
  }
  return simulatedDates[name]
}

/**
 * Moves every server forwards to another simulated date's instant, from a spec
 * that has its leg to itself (every-spec-runs-on-a-leg.test.js).
 * @param {SimulatedDate} name
 */
export const moveToSimulatedDate = (name) => {
  const leg = process.env.PW_SIMULATED_DATE ?? ''
  if (
    !isSimulatedDate(leg) ||
    Date.parse(instantOf(name)) <= Date.parse(instantOf(leg))
  ) {
    throw new Error(
      `cannot move the clock from '${leg}' to '${name}': only forwards, on a simulated date's leg`
    )
  }
  setSimulatedNow(instantOf(name))
}
