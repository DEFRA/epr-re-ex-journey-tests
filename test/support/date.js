export const todayddMMMMyyyy = new Date().toLocaleDateString('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric'
})

export const currentYear = () => new Date().getUTCFullYear()

/**
 * The last day of the year an accreditation starts in, because an
 * accreditation covers one year.
 *
 * @param {string} validFrom - ISO date
 * @returns {string} ISO date
 */
export const accreditationEndFor = (validFrom) =>
  `${new Date(validFrom).getUTCFullYear()}-12-31`

// The backend runs with OPEN_NEXT_YEAR in this stack and the lower envs.
export const latestOpenYear = () => currentYear() + 1

export const MONTHS_OF_THE_YEAR = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
]

/**
 * A date as the PRN tables show it, with a three-letter month: "21 Dec 2026"
 * for "21 December 2026".
 *
 * @param {string} longDate
 * @returns {string}
 */
export const tableDateOf = (longDate) =>
  MONTHS_OF_THE_YEAR.reduce(
    (date, month) => date.replace(month, month.slice(0, 3)),
    longDate
  )

/**
 * Whether PRNs and PERNs can still be raised for an accreditation of
 * `relevantYear`. As the backend does, in UTC, the year stays open until the
 * end of 31 January after it.
 *
 * A copy of the backend's rule, to be removed for the backend's own answer
 * once PAE-2016 (the end of accreditations on 31 January) is done.
 *
 * @param {number} relevantYear
 * @param {Date} [now]
 * @returns {boolean}
 */
export const isRelevantYearOpen = (relevantYear, now = new Date()) =>
  now.getTime() <= Date.UTC(relevantYear + 1, 0, 31, 23, 59, 59, 999)
