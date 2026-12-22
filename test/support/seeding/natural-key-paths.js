import { BaseAPI } from '../../apis/base-api.js'
import { AuthClient } from '../auth.js'
import { assertSuccessResponse } from '../response-assertions.js'
import { getOrganisation } from './organisation.js'

/**
 * The backend's natural-key routes address records by number, and an
 * accreditation by the year it is for. Seeding holds database ids, so these
 * read the numbers from the organisation record.
 */

/**
 * @param {string} refNo
 */
export async function organisationPath(refNo) {
  const { orgId } = await getOrganisation(refNo)
  return `/organisations/${encodeURIComponent(orgId)}`
}

/**
 * @param {string} refNo
 * @param {string} registrationId
 */
export async function registrationPath(refNo, registrationId) {
  const { orgId, registrations } = await getOrganisation(refNo)
  const { registrationNumber } = registrations.find(
    (/** @type {{ id: string }} */ { id }) => id === registrationId
  )
  return `/organisations/${encodeURIComponent(orgId)}/registrations/${encodeURIComponent(registrationNumber)}`
}

/**
 * A registration's accreditations, by year, as the backend serves them, which
 * includes those the registration service holds.
 *
 * @param {number} orgId
 * @param {string} registrationNumber
 * @returns {Promise<Record<string, {accreditationNumber: string, status: {current: string}}>>}
 */
async function servedAccreditations(orgId, registrationNumber) {
  const authClient = new AuthClient()
  await authClient.authenticate()
  const path = `/organisations/${encodeURIComponent(orgId)}`
  const { registrations } = await assertSuccessResponse(
    await new BaseAPI().get(path, authClient.authHeader()),
    `GET ${path}`
  )
  return registrations[registrationNumber]?.accreditations ?? {}
}

/**
 * The year the backend files an accreditation under, read from the
 * organisation as the backend serves it, or `null` when it serves none.
 *
 * @param {number} orgId
 * @param {string} registrationNumber
 * @param {string} accreditationNumber
 * @returns {Promise<string | null>}
 */
async function accreditationYear(
  orgId,
  registrationNumber,
  accreditationNumber
) {
  const accreditations = await servedAccreditations(orgId, registrationNumber)
  const [year] =
    Object.entries(accreditations).find(
      ([, accreditation]) =>
        accreditation.accreditationNumber === accreditationNumber
    ) ?? []
  return year ?? null
}

/**
 * @param {string} refNo
 * @param {string} registrationId
 * @param {string} accreditationId
 */
export async function accreditationPath(
  refNo,
  registrationId,
  accreditationId
) {
  const { orgId, registrations, accreditations } = await getOrganisation(refNo)
  const { registrationNumber } = registrations.find(
    (/** @type {{ id: string }} */ { id }) => id === registrationId
  )
  const { accreditationNumber } = accreditations.find(
    (/** @type {{ id: string }} */ { id }) => id === accreditationId
  )
  const year = await accreditationYear(
    orgId,
    registrationNumber,
    accreditationNumber
  )
  if (!year) {
    throw new Error(
      `Organisation ${orgId} serves no accreditation ${accreditationNumber} under registration ${registrationNumber}`
    )
  }
  return `/organisations/${encodeURIComponent(orgId)}/registrations/${encodeURIComponent(registrationNumber)}/accreditations/${year}`
}

/**
 * An accreditation's waste balance, under the registration it is linked to.
 *
 * @param {string} refNo
 * @param {string} accreditationId
 */
export async function wasteBalancePath(refNo, accreditationId) {
  const { registrations } = await getOrganisation(refNo)
  const { id } = registrations.find(
    (/** @type {{ accreditationId?: string }} */ registration) =>
      registration.accreditationId === accreditationId
  )
  return `${await accreditationPath(refNo, id, accreditationId)}/waste-balance`
}

/**
 * The status the backend serves for the registration's accreditation in the
 * year, wherever that accreditation is held, or `undefined` when it serves
 * none.
 *
 * @param {string} refNo
 * @param {string} registrationId
 * @param {number} year
 * @returns {Promise<string | undefined>}
 */
export async function accreditationStatus(refNo, registrationId, year) {
  const { orgId, registrations } = await getOrganisation(refNo)
  const { registrationNumber } = registrations.find(
    (/** @type {{ id: string }} */ { id }) => id === registrationId
  )
  const accreditations = await servedAccreditations(orgId, registrationNumber)
  return accreditations[year]?.status?.current
}

/**
 * Whether the backend serves the registration an approved or suspended
 * accreditation for the year.
 *
 * @param {string} refNo
 * @param {string} registrationId
 * @param {number} year
 */
export async function holdsAccreditation(refNo, registrationId, year) {
  const status = await accreditationStatus(refNo, registrationId, year)
  return status === 'approved' || status === 'suspended'
}

/**
 * Where a summary log upload starts, and its upload-completed callback sits
 * under: the registration's accreditation for the year when it holds one,
 * otherwise the registration for the year.
 *
 * @param {string} refNo
 * @param {string} registrationId
 * @param {number} year
 */
export async function summaryLogUploadPath(refNo, registrationId, year) {
  const registration = await registrationPath(refNo, registrationId)
  return (await holdsAccreditation(refNo, registrationId, year))
    ? `${registration}/accreditations/${year}/summary-log`
    : `${registration}/summary-logs/${year}`
}

/**
 * The summary log upload window for the year, beside its upload address
 * (ADR 0064).
 *
 * @param {string} refNo
 * @param {string} registrationId
 * @param {number} year
 */
export async function summaryLogUploadWindowPath(refNo, registrationId, year) {
  const registration = await registrationPath(refNo, registrationId)
  return (await holdsAccreditation(refNo, registrationId, year))
    ? `${registration}/accreditations/${year}/summary-log-upload-window`
    : `${registration}/summary-log-upload-windows/${year}`
}

/**
 * The PRNs of the registration's accreditation for the year.
 *
 * @param {string} refNo
 * @param {string} registrationId
 * @param {number} year
 */
export async function prnsPath(refNo, registrationId, year) {
  return `${await registrationPath(refNo, registrationId)}/accreditations/${year}/packaging-recycling-notes`
}

/**
 * The PRN issuing window for the year, beside the accreditation's PRNs
 * (ADR 0064).
 *
 * @param {string} refNo
 * @param {string} registrationId
 * @param {number} year
 */
export async function prnIssuingWindowPath(refNo, registrationId, year) {
  return `${await prnsPath(refNo, registrationId, year)}/issuing-window`
}

/**
 * The December waste declaration window for the year, beside the
 * accreditation's PRNs (ADR 0064).
 *
 * @param {string} refNo
 * @param {string} registrationId
 * @param {number} year
 */
export async function decemberWasteDeclarationWindowPath(
  refNo,
  registrationId,
  year
) {
  return `${await prnsPath(refNo, registrationId, year)}/december-waste-declaration-window`
}

/**
 * @param {string} refNo
 * @param {string} registrationId
 * @param {string} summaryLogId
 */
export async function summaryLogByIdPath(refNo, registrationId, summaryLogId) {
  return `${await registrationPath(refNo, registrationId)}/summary-logs/${summaryLogId}`
}

/**
 * A report submission's address: an accredited (monthly) report sits under the
 * accreditation for its year, a registered-only (quarterly) one under the
 * registration.
 *
 * @param {string} refNo
 * @param {string} registrationId
 * @param {{ year: number, cadence: string, period: number, submissionNumber: number }} periodSubmission
 */
export async function reportSubmissionPath(
  refNo,
  registrationId,
  { year, cadence, period, submissionNumber }
) {
  const registration = await registrationPath(refNo, registrationId)
  const reports =
    cadence === 'monthly'
      ? `${registration}/accreditations/${year}/reports/${cadence}`
      : `${registration}/reports/${year}/${cadence}`
  return `${reports}/${period}/submissions/${submissionNumber}`
}
