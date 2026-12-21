import { test, expect } from '@playwright/test'
import { DashboardPage } from 'page-objects/dashboard.page.js'
import { WasteRecordsPage } from 'page-objects/waste.records.page.js'
import { BaseAPI } from '../apis/base-api.js'
import {
  seedAccreditedInConsecutiveYears,
  seedOverseasSites,
  seedRegisteredOnlyInConsecutiveYears
} from '../support/seeding/organisation.js'
import { prnIssuingWindowPath } from '../support/seeding/natural-key-paths.js'
import { signInDefraIdUser } from '../support/defra-id-linking.js'
import { createLinkAndLogin } from '../support/login-helper.js'
import { onSimulatedDate } from '../support/simulator/clock/on-simulated-date.js'

const WINDOW_STATUS = Object.freeze({ OPEN: 'open', CLOSED: 'closed' })
const DEADLINE_PASSED = 'deadlinePassed'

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
 */
async function registeredOnlyExporterSignedIn(page) {
  const { organisationDetails, email } =
    await seedRegisteredOnlyInConsecutiveYears(2026, {
      material: 'Paper or board (R3)',
      wasteProcessingType: 'Exporter',
      numbering: { wasteProcessingType: 'exporter', materialSuffix: 'PA' }
    })
  await seedOverseasSites(organisationDetails.refNo)
  await createLinkAndLogin(page, organisationDetails.refNo, email)
}

/**
 * The backend's 2026 PRN issuing window for the operator.
 *
 * @param {Operator} operator
 */
async function prnIssuingWindowOf({ refNo, registrationId, user, email }) {
  const path = await prnIssuingWindowPath(refNo, registrationId, 2026)
  const response = await new BaseAPI().get(
    path,
    await signInDefraIdUser(user.userId, email)
  )
  expect(response.statusCode, `GET ${path}`).toBe(200)
  const { data } =
    /** @type {{ data: { type: string, attributes: { status: string, reason?: string, period: { to: string } } } }} */ (
      await response.body.json()
    )
  expect(data.type).toBe('prnIssuingWindows')
  return data.attributes
}

/**
 * @param {import('@playwright/test').Page} page
 */
async function open2026Registration(page) {
  const dashboardPage = new DashboardPage(page)
  await dashboardPage.chooseYearIfOffered(2026)
  await dashboardPage.selectTableLink(1, 1)
  const wasteRecordsPage = new WasteRecordsPage(page)
  await wasteRecordsPage.expectYear(2026)
  return wasteRecordsPage
}

test.describe('PRN issuing window @simulatedClock @activityWindow', () => {
  test.describe('while every 2026 activity is open, eleven days before its PRN issuing window closes', () => {
    onSimulatedDate('2026-activities-open')

    test('an accredited reprocessor is warned the 2026 PRN issuing window is closing', async ({
      page
    }) => {
      const operator = await accreditedReprocessorSignedIn(page)
      expect(await prnIssuingWindowOf(operator)).toStrictEqual({
        status: WINDOW_STATUS.OPEN,
        period: { to: '2027-01-31' }
      })

      const wasteRecordsPage = await open2026Registration(page)
      await expect(wasteRecordsPage.closingSoonBanners()).toHaveCount(1)
      await expect(wasteRecordsPage.closingSoonBanners()).toContainText(
        'The 2026 PRN issuing window is closing soon. You’ll no longer be able to create and manage PRNs for 2026 after 31 January 2027.'
      )
    })

    test('a registered-only exporter is not warned', async ({ page }) => {
      await registeredOnlyExporterSignedIn(page)

      const wasteRecordsPage = await open2026Registration(page)
      await expect(wasteRecordsPage.closingSoonBanners()).toHaveCount(0)
    })
  })

  test.describe('once every 2026 activity has closed', () => {
    onSimulatedDate('2026-activities-closed')

    test('an accredited reprocessor is no longer warned', async ({ page }) => {
      const operator = await accreditedReprocessorSignedIn(page)
      expect(await prnIssuingWindowOf(operator)).toStrictEqual({
        status: WINDOW_STATUS.CLOSED,
        reason: DEADLINE_PASSED,
        period: { to: '2027-01-31' }
      })

      const wasteRecordsPage = await open2026Registration(page)
      await expect(wasteRecordsPage.closingSoonBanners()).toHaveCount(0)
    })
  })
})
