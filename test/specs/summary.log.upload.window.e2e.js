import { test, expect } from '@playwright/test'
import { DashboardPage } from 'page-objects/dashboard.page.js'
import { WasteRecordsPage } from 'page-objects/waste.records.page.js'
import { BaseAPI } from '../apis/base-api.js'
import {
  seedAccreditedInConsecutiveYears,
  seedOverseasSites,
  seedRegisteredOnlyInConsecutiveYears
} from '../support/seeding/organisation.js'
import { summaryLogUploadWindowPath } from '../support/seeding/natural-key-paths.js'
import { signInDefraIdUser } from '../support/defra-id-linking.js'
import { createLinkAndLogin } from '../support/login-helper.js'
import { checkBodyText } from '../support/checks.js'
import { checkOnUploadPage } from '../support/summary-log-checks.js'
import { onSimulatedDate } from '../support/simulator/clock/on-simulated-date.js'

// Before the first 2026 window closes (31 January 2027) and after the last
// (20 March 2027). Midday, before British Summer Time, so UTC is UK time.
const WHILE_EVERY_2026_ACTIVITY_IS_OPEN = '2027-01-20T12:00:00Z'
const ONCE_EVERY_2026_ACTIVITY_HAS_CLOSED = '2027-03-21T12:00:00Z'

const WINDOW_STATUS = Object.freeze({ OPEN: 'open', CLOSED: 'closed' })
const DEADLINE_PASSED = 'deadlinePassed'
const PAGE_TIMEOUT_SECONDS = 10

/**
 * @typedef {Object} Operator
 * @property {string} refNo
 * @property {string} email
 * @property {string} registrationId
 * @property {{ userId: string }} user
 */

/**
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<Operator>}
 */
async function accreditedReprocessorSignedIn(page) {
  const { organisationDetails, email, registrationId } =
    await seedAccreditedInConsecutiveYears(2026, {
      material: 'Paper or board (R3)',
      wasteProcessingType: 'Reprocessor',
      numbering: { wasteProcessingType: 'reprocessor', materialSuffix: 'PA' },
      reprocessingType: 'output'
    })
  const user = await createLinkAndLogin(page, organisationDetails.refNo, email)
  return { refNo: organisationDetails.refNo, email, registrationId, user }
}

/**
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<Operator>}
 */
async function registeredOnlyExporterSignedIn(page) {
  const { organisationDetails, email, registrationId } =
    await seedRegisteredOnlyInConsecutiveYears(2026, {
      material: 'Paper or board (R3)',
      wasteProcessingType: 'Exporter',
      numbering: { wasteProcessingType: 'exporter', materialSuffix: 'PA' }
    })
  await seedOverseasSites(organisationDetails.refNo)
  const user = await createLinkAndLogin(page, organisationDetails.refNo, email)
  return { refNo: organisationDetails.refNo, email, registrationId, user }
}

/**
 * The backend's 2026 summary log upload window for the operator.
 *
 * @param {Operator} operator
 */
async function summaryLogUploadWindowOf({
  refNo,
  registrationId,
  user,
  email
}) {
  const path = await summaryLogUploadWindowPath(refNo, registrationId, 2026)
  const response = await new BaseAPI().get(
    path,
    await signInDefraIdUser(user.userId, email)
  )
  expect(response.statusCode, `GET ${path}`).toBe(200)
  const { data } =
    /** @type {{ data: { type: string, attributes: { status: string, reason?: string } } }} */ (
      await response.body.json()
    )
  expect(data.type).toBe('summaryLogUploadWindows')
  return data.attributes
}

/**
 * Opens the 2026 registration page and answers the upload page's address
 * beneath it, as the frontend builds it (`summaryLogUploadPathUnder`).
 *
 * @param {import('@playwright/test').Page} page
 */
async function uploadPageUnder2026Registration(page) {
  const dashboardPage = new DashboardPage(page)
  await dashboardPage.chooseYearIfOffered(2026)
  await dashboardPage.selectTableLink(1, 1)
  await new WasteRecordsPage(page).expectYear(2026)
  return `${new URL(page.url()).pathname}/summary-logs/upload`
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {Operator} operator
 */
async function checkUploadsOpen(page, operator) {
  expect((await summaryLogUploadWindowOf(operator)).status).toBe(
    WINDOW_STATUS.OPEN
  )

  const uploadPage = await uploadPageUnder2026Registration(page)
  const uploadLink = new WasteRecordsPage(page).submitSummaryLogLink()
  await expect(uploadLink).toHaveAttribute('href', uploadPage)

  await uploadLink.click()
  await checkOnUploadPage(page, 2026)
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {Operator} operator
 */
async function checkUploadsClosed(page, operator) {
  const uploadWindow = await summaryLogUploadWindowOf(operator)
  expect(uploadWindow.status).toBe(WINDOW_STATUS.CLOSED)
  expect(uploadWindow.reason).toBe(DEADLINE_PASSED)

  const uploadPage = await uploadPageUnder2026Registration(page)
  await checkBodyText(
    page,
    'The 2026 upload window has closed. You can no longer record packaging waste or adjust data for 2026.',
    PAGE_TIMEOUT_SECONDS
  )
  await checkBodyText(
    page,
    'All changes or adjustments need to be made in your 2027 summary log now.',
    PAGE_TIMEOUT_SECONDS
  )
  await expect(new WasteRecordsPage(page).submitSummaryLogLink()).toHaveCount(0)

  const response = await page.goto(uploadPage)
  expect(response?.status()).toBe(200)
  await checkBodyText(
    page,
    'You can no longer upload a 2026 summary log',
    PAGE_TIMEOUT_SECONDS
  )
}

test.describe('Summary log upload window @simulatedClock @activityWindow', () => {
  test.describe('while every 2026 activity is open', () => {
    onSimulatedDate(WHILE_EVERY_2026_ACTIVITY_IS_OPEN)

    test('an accredited reprocessor can upload a 2026 summary log', async ({
      page
    }) => {
      await checkUploadsOpen(page, await accreditedReprocessorSignedIn(page))
    })

    test('a registered-only exporter can upload a 2026 summary log', async ({
      page
    }) => {
      await checkUploadsOpen(page, await registeredOnlyExporterSignedIn(page))
    })
  })

  test.describe('once every 2026 activity has closed', () => {
    onSimulatedDate(ONCE_EVERY_2026_ACTIVITY_HAS_CLOSED)

    test('an accredited reprocessor can no longer upload a 2026 summary log', async ({
      page
    }) => {
      await checkUploadsClosed(page, await accreditedReprocessorSignedIn(page))
    })

    test('a registered-only exporter can no longer upload a 2026 summary log', async ({
      page
    }) => {
      await checkUploadsClosed(page, await registeredOnlyExporterSignedIn(page))
    })
  })
})
