import simulatedDates from './simulated-dates.json' with { type: 'json' }

/** @typedef {keyof typeof simulatedDates} SimulatedDate */

/**
 * @param {SimulatedDate} name a leg's simulated date, for example '2026-activities-closed'
 * @returns {string} the instant the leg's stack starts on
 */
export const instantOf = (name) => {
  if (!Object.hasOwn(simulatedDates, name)) {
    throw new Error(`unknown simulated date: ${name}`)
  }
  return simulatedDates[name]
}
