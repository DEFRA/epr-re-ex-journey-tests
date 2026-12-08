import { test, expect } from '@playwright/test'

import { AdminLoginPage } from 'page-objects/admin/login.page'
import { Navigation } from 'page-objects/admin/navigation.page'
import { PublicRegisterPage } from 'page-objects/admin/public.register.page'
import {
  createLinkedOrganisation,
  reportsLandingHasNoClosedPeriod,
  updateMigratedOrganisation
} from '../../support/seeding/organisation.js'
import { generateNumbers } from '../../support/reg-acc-number.js'
import { createSubmittedReport } from '../../support/seeding/reports.js'
import { parseCsvRows } from '../../support/csv.js'
import { checkAccessibility } from '../../support/accessibility.js'
import { currentYear } from '../../support/date.js'

// Matches the fixed abbreviation list the backend's compliance-reporting-periods
// uses to build the CSV's dynamic "<Mon> Report" column headers.
const MONTH_ABBR = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
]

test.describe('Public Register page', () => {
  // The register's report columns are this year's ended periods only.
  test.skip(
    reportsLandingHasNoClosedPeriod('monthly'),
    'the public register has no closed month yet this year'
  )

  /** @type {import('../../support/reg-acc-number.js').SeededNumbers} */
  let numbers
  let orgId
  let orgName
  let report

  test.beforeAll(async () => {
    const linkedOrganisation = await createLinkedOrganisation([
      { material: 'Paper or board (R3)', wasteProcessingType: 'Reprocessor' }
    ])
    orgId = linkedOrganisation.orgId
    orgName = linkedOrganisation.organisation.companyName
    numbers = generateNumbers({
      wasteProcessingType: 'reprocessor',
      materialSuffix: 'PA'
    })

    await updateMigratedOrganisation(linkedOrganisation.refNo, [
      {
        reprocessingType: 'input',
        ...numbers,
        status: 'approved'
      }
    ])

    report = await createSubmittedReport(linkedOrganisation.refNo)
  })

  test('Should be able to view Public Register if logged in @publicRegister', async ({
    page
  }) => {
    const loginPage = new AdminLoginPage(page)
    const navigation = new Navigation(page)
    const publicRegisterPage = new PublicRegisterPage(page)

    await loginPage.open()
    await expect(page).toHaveTitle(/Login/)
    await loginPage.enterCredentials('ea@test.gov.uk', 'pass')
    await loginPage.submitCredentials()

    await navigation.clickOnLink('Public register')
    await expect(publicRegisterPage.downloadPublicRegisterButton).toBeVisible()
    await checkAccessibility(page, 'Public register')
    await publicRegisterPage.downloadPublicRegisterButton.click()

    const csv = await publicRegisterPage.fetchCsvForYear(currentYear())
    expect(csv.status).toEqual(200)
    expect(csv.contentType).toContain('text/csv')
    expect(csv.contentDisposition).toContain('attachment')
    expect(csv.contentDisposition).toContain('public-register')
    expect(csv.body).toContain(orgName)

    const firstLine = csv.body.replace(/^\uFEFF/, '').split(/\r?\n/)[0]
    expect(firstLine).toMatch(/^Generated at \d{2}\.\d{2}\.\d{2} \d{2}:\d{2}/)

    const orgRow = parseCsvRows(csv.body, 'Type,').findLast(
      (row) => row['Org ID'] === String(orgId)
    )
    expect(orgRow).toBeDefined()
    if (!orgRow) {
      throw new Error('Organisation row not found in public register CSV')
    }

    expect(orgRow.Type).toEqual('Reprocessor')
    expect(orgRow['Registration number']).toEqual(numbers.regNumber)
    expect(orgRow['Packaging Waste Category']).toEqual('Paper and board')
    expect(orgRow['Annex II Process']).toEqual('R3')
    expect(orgRow['Accreditation No']).toEqual(numbers.accNumber)
    expect(orgRow['Accreditation status']).toEqual('Approved')

    const reportColumn =
      report.cadence === 'monthly'
        ? `${MONTH_ABBR[report.period - 1]} Report`
        : `Q${report.period} Report`
    expect(orgRow[reportColumn]).toBeTruthy()
    expect(orgRow[reportColumn]).not.toEqual('N/A')

    await navigation.clickOnLink('Waste records export')
    await expect(page).toHaveTitle(/Waste records export/)
    await checkAccessibility(page, 'Waste records export')
  })
})
