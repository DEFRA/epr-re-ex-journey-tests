import { test, expect } from '@playwright/test'
import { DashboardPage } from 'page-objects/dashboard.page.js'
import { WasteRecordsPage } from 'page-objects/waste.records.page.js'
import { BaseAPI } from '../apis/base-api.js'
import {
  createLinkedOrganisation,
  seedAccreditedInConsecutiveYears,
  seedOverseasSites,
  updateMigratedOrganisation
} from '../support/seeding/organisation.js'
import { summaryLogUploadWindowPath } from '../support/seeding/natural-key-paths.js'
import { generateRegNumber } from '../support/reg-acc-number.js'
import { signInDefraIdUser } from '../support/defra-id-linking.js'
import {
  createLinkAndLogin,
  loginViaHomePage
} from '../support/login-helper.js'
import { checkBodyText } from '../support/checks.js'
import { checkOnUploadPage } from '../support/summary-log-checks.js'
import { setSimulatedNow } from '../support/simulator/clock/simulated-clock.js'

const YEAR = 2026

// The leg starts the stack on 20 February 2027, before both 2026 windows
// close. Each instant is midday, so a slow run never crosses into the next
// day, and before British Summer Time, so UTC is UK time. 1 March is closed
// whether the accredited last day is 27 or 28 February.
const AFTER_ACCREDITED_DEADLINE = '2027-03-01T12:00:00Z'
const AFTER_REGISTERED_ONLY_DEADLINE = '2027-03-21T12:00:00Z'

const CLOSED_TEXT = `The ${YEAR} upload window has closed. You can no longer record packaging waste or adjust data for ${YEAR}.`
const FOLLOWING_YEAR_TEXT = `All changes or adjustments need to be made in your ${YEAR + 1} summary log now.`

/**
 * @typedef {Object} Operator
 * @property {string} refNo
 * @property {string} email
 * @property {string} registrationId
 * @property {{ userId: string }} user
 */

/**
 * The backend's summary log upload window for 2026, read with a fresh Defra ID
 * token, as its status code and, when found, its attributes.
 *
 * @param {Operator} operator
 */
async function readWindow({ refNo, registrationId, user, email }) {
  const path = await summaryLogUploadWindowPath(refNo, registrationId, YEAR)
  const response = await new BaseAPI().get(
    path,
    await signInDefraIdUser(user.userId, email)
  )
  if (response.statusCode !== 200) {
    return { statusCode: response.statusCode }
  }
  const { data } =
    /** @type {{ data: { type: string, attributes: { status: string, reason?: string } } }} */ (
      await response.body.json()
    )
  expect(data.type).toBe('summaryLogUploadWindows')
  return { statusCode: response.statusCode, attributes: data.attributes }
}

/**
 * Opens the operator's 2026 registration page.
 *
 * @param {import('@playwright/test').Page} page
 */
async function openRegistration(page) {
  const dashboardPage = new DashboardPage(page)
  await dashboardPage.chooseYearIfOffered(YEAR)
  await dashboardPage.selectTableLink(1, 1)
  await new WasteRecordsPage(page).expectYear(YEAR)
}

/**
 * Checks the window, the Summary log card and the upload page while uploads
 * are open, and returns the upload page's address for the closed checks.
 *
 * @param {import('@playwright/test').Page} page
 * @param {Operator} operator
 */
async function checkOpen(page, operator) {
  const window = await readWindow(operator)
  expect(window.statusCode).toBe(200)
  expect(window.attributes?.status).toBe('open')

  await openRegistration(page)
  const uploadLink = new WasteRecordsPage(page).submitSummaryLogLink()
  await expect(uploadLink).toBeVisible()
  const uploadPage = await uploadLink.getAttribute('href')

  await page.goto(uploadPage)
  await checkOnUploadPage(page, YEAR)

  return uploadPage
}

/**
 * Moves the stack past a deadline, then checks the window, the Summary log
 * card and that the upload page is no longer reachable by its address.
 *
 * @param {import('@playwright/test').Page} page
 * @param {Operator} operator
 * @param {{ after: string, uploadPage: string, pointsToFollowingYear: boolean }} closing
 */
async function checkClosedAfter(
  page,
  operator,
  { after, uploadPage, pointsToFollowingYear }
) {
  setSimulatedNow(after)

  // Each container reads the clock within a quarter of a second of the move,
  // not all at once: a token the Defra ID stub mints on the new date is not
  // yet active to a backend still on the old one. The window answering closed
  // with a fresh token shows both have moved.
  await expect
    .poll(
      async () => {
        const { statusCode, attributes } = await readWindow(operator)
        return statusCode === 200 ? attributes?.status : statusCode
      },
      { timeout: 10000 }
    )
    .toBe('closed')
  expect((await readWindow(operator)).attributes?.reason).toBe('deadlinePassed')

  // The jump outlives the session, so sign in again.
  await page.context().clearCookies()
  await loginViaHomePage(page, operator.email)
  await openRegistration(page)
  await checkBodyText(page, CLOSED_TEXT, 10)
  if (pointsToFollowingYear) {
    await checkBodyText(page, FOLLOWING_YEAR_TEXT, 10)
  }
  await expect(new WasteRecordsPage(page).submitSummaryLogLink()).toHaveCount(0)

  const response = await page.goto(uploadPage)
  expect(response?.status()).toBe(404)
  await checkBodyText(page, 'Page not found', 10)
}

test.describe('Summary log upload window @simulatedClock @activityWindow @summaryLogUploadWindow', () => {
  // The tests share one clock that only moves forwards, so they run in date
  // order and a retry, starting from a later date, could never pass.
  test.describe.configure({ mode: 'serial', retries: 0 })
  test.skip(
    !process.env.FAKE_CLOCK_FILE,
    'needs the stack on the simulated clock (compose.clock.yml)'
  )

  test('an accredited reprocessor can upload 2026 summary logs until the accredited correction deadline', async ({
    page
  }) => {
    const { organisationDetails, email, registrationId } =
      await seedAccreditedInConsecutiveYears(YEAR, {
        material: 'Paper or board (R3)',
        wasteProcessingType: 'Reprocessor',
        numbering: { wasteProcessingType: 'reprocessor', materialSuffix: 'PA' },
        reprocessingType: 'output'
      })
    const user = await createLinkAndLogin(
      page,
      organisationDetails.refNo,
      email
    )
    const operator = {
      refNo: organisationDetails.refNo,
      email,
      registrationId,
      user
    }

    const uploadPage = await checkOpen(page, operator)
    await checkClosedAfter(page, operator, {
      after: AFTER_ACCREDITED_DEADLINE,
      uploadPage,
      pointsToFollowingYear: true
    })
  })

  test('a registered-only exporter can upload 2026 summary logs until the registered-only correction deadline', async ({
    page
  }) => {
    const organisationDetails = await createLinkedOrganisation([
      {
        material: 'Paper or board (R3)',
        wasteProcessingType: 'Exporter',
        withoutAccreditation: true
      }
    ])
    const {
      email,
      registrationIds: [registrationId]
    } = await updateMigratedOrganisation(
      organisationDetails.refNo,
      [
        {
          regNumber: generateRegNumber({
            wasteProcessingType: 'exporter',
            materialSuffix: 'PA'
          }),
          status: 'approved',
          withoutAccreditation: true
        }
      ],
      undefined,
      `${YEAR}-01-01`
    )
    await seedOverseasSites(organisationDetails.refNo)
    const user = await createLinkAndLogin(
      page,
      organisationDetails.refNo,
      email
    )
    const operator = {
      refNo: organisationDetails.refNo,
      email,
      registrationId,
      user
    }

    const uploadPage = await checkOpen(page, operator)
    await checkClosedAfter(page, operator, {
      after: AFTER_REGISTERED_ONLY_DEADLINE,
      uploadPage,
      pointsToFollowingYear: false
    })
  })
})
