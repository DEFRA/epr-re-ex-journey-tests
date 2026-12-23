import { test, expect } from '@playwright/test'

import { AdminLoginPage } from 'page-objects/admin/login.page'
import { OrganisationsPage } from 'page-objects/admin/organisations.page'
import { OrganisationOverviewPage } from 'page-objects/admin/organisation.overview.page'
import { RegistrationOverviewPage } from 'page-objects/admin/registration.overview.page'
import { RegistrationYearPage } from 'page-objects/admin/registration.year.page'
import { ReportResubmissionReasonsPage } from 'page-objects/admin/report.resubmission.reasons.page'
import {
  RESTATED_PERIOD,
  seedRestatedClosedPeriod
} from '../../support/seeding/reports.js'

// The summary-log pipeline (upload, scan, async validation and submission)
// needs longer than the default per-test timeout.
test.describe('Report resubmission reasons', () => {
  test.describe.configure({ timeout: 3 * 60 * 1000 })

  test.beforeEach(async ({ page }) => {
    const loginPage = new AdminLoginPage(page)
    await loginPage.loginAsServiceMaintainer()
  })

  test('explains why a restated report requires resubmission and downloads the differences as CSV @organisations @resubmissionReasons', async ({
    page
  }) => {
    const organisationsPage = new OrganisationsPage(page)
    const organisationOverviewPage = new OrganisationOverviewPage(page)
    const registrationOverviewPage = new RegistrationOverviewPage(page)
    const registrationYearPage = new RegistrationYearPage(page)
    const reasonsPage = new ReportResubmissionReasonsPage(page)

    const { companyName } = await seedRestatedClosedPeriod()

    await organisationsPage.open()
    await organisationsPage.searchFor(companyName)
    await organisationsPage.viewLink(1)
    await organisationOverviewPage.viewRegistrationLink(1)
    await registrationOverviewPage.viewYear(RESTATED_PERIOD.year)

    const reportsData = await registrationYearPage.getReportsTableData()
    const flaggedRowNumber =
      reportsData.findIndex((row) => row.status === 'Requires resubmission') + 1
    expect(flaggedRowNumber).toBeGreaterThan(0)

    await registrationYearPage.clickOnViewReasonsLink(flaggedRowNumber)

    expect(await reasonsPage.getHeaderText()).toEqual(
      `Why Quarter 1 ${RESTATED_PERIOD.year} requires resubmission`
    )
    const mainText = await reasonsPage.getMainText()
    expect(mainText).toContain('Why it was flagged')
    expect(mainText).toContain(
      'changed figures in this report after it was submitted.'
    )
    expect(mainText).toContain('What has changed since it was submitted')

    // The link only shows when the backend resolves the flagging upload.
    await expect(reasonsPage.flaggingSummaryLogLink()).toHaveAttribute(
      'href',
      /\/summary-logs\/[^/]+$/
    )

    // The restating summary log adds waste received rows the report lacked.
    const wasteReceived = await reasonsPage.getSectionRows('Waste received')
    expect(wasteReceived).toContainEqual(
      expect.objectContaining({
        'Row ID': '1000',
        Change: 'Added',
        Field: expect.stringContaining('TONNAGE_RECEIVED_FOR_RECYCLING'),
        Before: '',
        After: '8.65'
      })
    )

    const { filename, rows } = await reasonsPage.downloadCsv()
    expect(filename).toEqual(
      `resubmission-reasons-${RESTATED_PERIOD.year}-quarterly-1-submission-1.csv`
    )
    expect(rows[0]).toEqual([
      'Section',
      'Row ID',
      'Change',
      'Field',
      'Before',
      'After'
    ])
    expect(rows).toContainEqual([
      'Waste received',
      '1000',
      'Added',
      'Tonnage received for recycling',
      '',
      '8.65'
    ])
  })
})
