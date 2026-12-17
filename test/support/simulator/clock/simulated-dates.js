import { readFileSync } from 'node:fs'

/** @type {Readonly<Record<string, string>>} */
const simulatedDates = Object.freeze(
  JSON.parse(
    readFileSync(new URL('./simulated-dates.json', import.meta.url), 'utf8')
  )
)

/**
 * @param {string} name a leg's simulated date, for example '2026-activities-closed'
 * @returns {string} the instant the leg's stack starts on
 */
export const instantOf = (name) => {
  if (!Object.hasOwn(simulatedDates, name)) {
    throw new Error(`unknown simulated date: ${name}`)
  }
  return simulatedDates[name]
}
