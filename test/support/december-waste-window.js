/**
 * The window start compose.yml gives the stack when DECEMBER_WASTE_WINDOW_START
 * is unset, which leaves the window open all year.
 */
const STACK_DEFAULT_WINDOW_START = '01-01'

const MONTH_DAY_LENGTH = 'MM-DD'.length

/**
 * The December Waste declaration window's start, as MM-DD, that the stack
 * under test was given.
 *
 * The suite reads the same DECEMBER_WASTE_WINDOW_START as the stack, rather
 * than asking the backend, so a backend that gets the window wrong fails the
 * journey. Only the day is read, as the backend does, so the older
 * MM-DDTHH:mm form other repos' CI may still pass reads the same.
 *
 * @param {string} [windowStart] - MM-DD
 * @returns {string}
 */
export function decemberWasteWindowStart(
  windowStart = process.env.DECEMBER_WASTE_WINDOW_START
) {
  return (windowStart || STACK_DEFAULT_WINDOW_START).slice(0, MONTH_DAY_LENGTH)
}

/**
 * Whether the December Waste declaration window is open for an accreditation
 * the journeys seed, which is always valid from 1 January this year.
 *
 * The window opens at 00:00 UK time on its start day and runs until
 * 31 January next year, so only the start can fall after today.
 *
 * @param {Date} [now]
 * @param {string} [windowStart] - MM-DD
 * @returns {boolean}
 */
export function isDecemberWasteWindowOpen(
  now = new Date(),
  windowStart = process.env.DECEMBER_WASTE_WINDOW_START
) {
  const day = ukDay(now)
  const year = day.slice(0, 4)
  return day >= `${year}-${decemberWasteWindowStart(windowStart)}`
}

/**
 * Whether the December Waste declaration window is open for an accreditation
 * of `relevantYear`. As the backend does, the window runs from the configured
 * start in that year through 31 January of the next, so in January the
 * previous year's window is still open.
 *
 * @param {number} relevantYear
 * @param {Date} [now]
 * @param {string} [windowStart] - MM-DD
 * @returns {boolean}
 */
export function isDecemberWasteWindowOpenFor(
  relevantYear,
  now = new Date(),
  windowStart = process.env.DECEMBER_WASTE_WINDOW_START
) {
  const day = ukDay(now)
  return (
    day >= `${relevantYear}-${decemberWasteWindowStart(windowStart)}` &&
    day < `${relevantYear + 1}-02-01`
  )
}

/**
 * @param {Date} now
 * @returns {string} YYYY-MM-DD in UK time, which sorts chronologically
 */
function ukDay(now) {
  return now.toLocaleDateString('sv-SE', { timeZone: 'Europe/London' })
}
