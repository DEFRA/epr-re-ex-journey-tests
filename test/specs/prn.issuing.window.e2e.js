import { test, expect } from '@playwright/test'
import { DashboardPage } from 'page-objects/dashboard.page.js'
import { WasteRecordsPage } from 'page-objects/waste.records.page.js'
import { PRNDashboardPage } from 'page-objects/prn.dashboard.page.js'
import { BaseAPI } from '../apis/base-api.js'
import {
  seedAccreditedInConsecutiveYears,
  seedOverseasSites,
  seedRegisteredOnlyInConsecutiveYears
} from '../support/seeding/organisation.js'
import {
  decemberWasteDeclarationWindowPath,
  prnIssuingWindowPath,
  prnsPath
} from '../support/seeding/natural-key-paths.js'
import { decemberWasteWindowStart } from '../support/december-waste-window.js'
import { signInDefraIdUser } from '../support/defra-id-linking.js'
import { createLinkAndLogin } from '../support/login-helper.js'
import { onSimulatedDate } from '../support/simulator/clock/on-simulated-date.js'

const WINDOW_STATUS = Object.freeze({ OPEN: 'open', CLOSED: 'closed' })
const DEADLINE_PASSED = 'deadlinePassed'
/** Both 2026 PRN windows end as RPD last fetches the year's PRNs. */
const PRN_ISSUING_PERIOD_2026 = Object.freeze({
  to: '2027-01-31',
  closesAt: '2027-01-31T23:30:00.000Z'
})
const ISSUING_WINDOW_CLOSED = 'The 2026 PRN issuing window has closed'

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
    /** @type {{ data: { type: string, attributes: { status: string, reason?: string, period: { to: string, closesAt: string } } } }} */ (
      await response.body.json()
    )
  expect(data.type).toBe('prnIssuingWindows')
  return data.attributes
}

/**
 * The backend's 2026 December waste declaration window for the operator.
 *
 * @param {Operator} operator
 */
async function decemberWasteDeclarationWindowOf({
  refNo,
  registrationId,
  user,
  email
}) {
  const path = await decemberWasteDeclarationWindowPath(
    refNo,
    registrationId,
    2026
  )
  const response = await new BaseAPI().get(
    path,
    await signInDefraIdUser(user.userId, email)
  )
  expect(response.statusCode, `GET ${path}`).toBe(200)
  const { data } =
    /** @type {{ data: { type: string, attributes: { status: string, reason?: string, period: { from: string, to: string, closesAt: string } } } }} */ (
      await response.body.json()
    )
  expect(data.type).toBe('decemberWasteDeclarationWindows')
  return data.attributes
}

/**
 * The 2026 December waste declaration period, from the start the stack under
 * test was given.
 */
const decemberWasteDeclarationPeriod2026 = () => ({
  from: `2026-${decemberWasteWindowStart()}`,
  ...PRN_ISSUING_PERIOD_2026
})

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
        period: PRN_ISSUING_PERIOD_2026
      })

      const wasteRecordsPage = await open2026Registration(page)
      await expect(wasteRecordsPage.closingSoonBanners()).toHaveCount(1)
      await expect(wasteRecordsPage.closingSoonBanners()).toContainText(
        'The 2026 PRN issuing window is closing soon. You’ll no longer be able to create and manage PRNs for 2026 from 11:30pm on 31 January 2027.'
      )
    })

    test('a registered-only exporter is not warned', async ({ page }) => {
      await registeredOnlyExporterSignedIn(page)

      const wasteRecordsPage = await open2026Registration(page)
      await expect(wasteRecordsPage.closingSoonBanners()).toHaveCount(0)
    })

    test('the 2026 December waste declaration window is open', async ({
      page
    }) => {
      const operator = await accreditedReprocessorSignedIn(page)
      expect(await decemberWasteDeclarationWindowOf(operator)).toStrictEqual({
        status: WINDOW_STATUS.OPEN,
        period: decemberWasteDeclarationPeriod2026()
      })
    })
  })

  test.describe('once every 2026 activity has closed', () => {
    onSimulatedDate('2026-activities-closed')

    test('an accredited reprocessor is no longer warned', async ({ page }) => {
      const operator = await accreditedReprocessorSignedIn(page)
      expect(await prnIssuingWindowOf(operator)).toStrictEqual({
        status: WINDOW_STATUS.CLOSED,
        reason: DEADLINE_PASSED,
        period: PRN_ISSUING_PERIOD_2026
      })

      const wasteRecordsPage = await open2026Registration(page)
      await expect(wasteRecordsPage.closingSoonBanners()).toHaveCount(0)
    })

    test('the PRNs card says the 2026 PRN issuing window has closed and leads to a read-only list showing the unused waste balance', async ({
      page
    }) => {
      await accreditedReprocessorSignedIn(page)

      const wasteRecordsPage = await open2026Registration(page)
      const notesCard = wasteRecordsPage.notesCard('PRNs')
      await expect(notesCard).toContainText(
        `${ISSUING_WINDOW_CLOSED}. You can no longer create and manage PRNs for 2026.`
      )
      await expect(wasteRecordsPage.createNewPRNLink()).toHaveCount(0)

      await wasteRecordsPage.viewYearNotesLink(2026, 'PRNs').click()
      const prnDashboardPage = new PRNDashboardPage(page)
      expect(await prnDashboardPage.getNoCreatedPrnMessage()).toBe(
        'You have not created any PRNs.'
      )
      await expect(prnDashboardPage.createAPrnButton()).toHaveCount(0)
      await expect(prnDashboardPage.wasteBalancePanel()).toContainText(
        '2026 unused waste balance'
      )
      await expect(prnDashboardPage.totalWasteBalance()).toHaveText(
        '0.00 tonnes (no longer available)'
      )
    })

    test('creating a 2026 PRN shows the issuing window closed page', async ({
      page
    }) => {
      await accreditedReprocessorSignedIn(page)
      const wasteRecordsPage = await open2026Registration(page)
      await wasteRecordsPage.viewYearNotesLink(2026, 'PRNs').click()

      await page.goto(`${page.url()}/create`)

      await expect(wasteRecordsPage.heading()).toHaveText(ISSUING_WINDOW_CLOSED)
      await wasteRecordsPage.viewYearNotesLink(2026, 'PRNs').click()
      await expect(new PRNDashboardPage(page).createAPrnButton()).toHaveCount(0)
    })

    test('the backend refuses a 2026 PRN as the year is closed', async ({
      page
    }) => {
      const { refNo, registrationId, user, email } =
        await accreditedReprocessorSignedIn(page)
      const path = await prnsPath(refNo, registrationId, 2026)

      const response = await new BaseAPI().post(
        path,
        JSON.stringify({
          issuedToOrganisation: { id: 'testId', name: 'Test Organisation Ltd' },
          tonnage: 1
        }),
        await signInDefraIdUser(user.userId, email)
      )

      expect(response.statusCode, `POST ${path}`).toBe(409)
      const { errors } = /** @type {{ errors: { code: string }[] }} */ (
        await response.body.json()
      )
      expect(errors.map(({ code }) => code)).toStrictEqual([
        'relevant-year-closed'
      ])
    })

    test('the 2026 December waste declaration window has closed', async ({
      page
    }) => {
      const operator = await accreditedReprocessorSignedIn(page)
      expect(await decemberWasteDeclarationWindowOf(operator)).toStrictEqual({
        status: WINDOW_STATUS.CLOSED,
        reason: DEADLINE_PASSED,
        period: decemberWasteDeclarationPeriod2026()
      })
    })
  })
})
