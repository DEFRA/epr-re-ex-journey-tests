import { test, expect } from '@playwright/test'

import { AdminLoginPage } from 'page-objects/admin/login.page'
import { Navigation } from 'page-objects/admin/navigation.page'
import { PublicRegisterPage } from 'page-objects/admin/public.register.page'
import {
  createLinkedOrganisation,
  registerSinceLastYear,
  reportsLandingHasNoClosedPeriod,
  updateMigratedOrganisation
} from '../../support/seeding/organisation.js'
import { generateNumbers } from '../../support/reg-acc-number.js'
import { createSubmittedReport } from '../../support/seeding/reports.js'
import { parseCsvRows } from '../../support/csv.js'
import { checkAccessibility } from '../../support/accessibility.js'
import { currentYear } from '../../support/date.js'
import { availableWasteRecordYears } from '../../support/waste-record-years.js'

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

/**
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<PublicRegisterPage>}
 */
async function openPublicRegister(page) {
  const loginPage = new AdminLoginPage(page)
  await loginPage.open()
  await expect(page).toHaveTitle(/Login/)
  await loginPage.enterCredentials('ea@test.gov.uk', 'pass')
  await loginPage.submitCredentials()

  await new Navigation(page).clickOnLink('Public register')
  await expect(page).toHaveURL(
    new RegExp(`/public-register\\?year=${currentYear()}$`)
  )
  return new PublicRegisterPage(page)
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {PublicRegisterPage} publicRegisterPage
 * @param {string} year
 */
async function showYear(page, publicRegisterPage, year) {
  await publicRegisterPage.showYear(year)
  await expect(page).toHaveURL(new RegExp(`/public-register\\?year=${year}$`))
  await expect(publicRegisterPage.yearDropdown()).toHaveValue(year)
}

/**
 * @param {string} csvBody
 * @param {string | number} orgId
 */
function orgRowIn(csvBody, orgId) {
  const orgRow = parseCsvRows(csvBody, 'Type,').findLast(
    (row) => row['Org ID'] === String(orgId)
  )
  if (!orgRow) {
    throw new Error('Organisation row not found in public register CSV')
  }
  return orgRow
}

test.describe('Public Register page', () => {
  // In January the seeded report falls in last year, and the seeded
  // accreditation is this year's, so last year's register has none to show.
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
    const navigation = new Navigation(page)
    const publicRegisterPage = await openPublicRegister(page)
    const year = String(report.year)
    await showYear(page, publicRegisterPage, year)

    await expect(publicRegisterPage.downloadPublicRegisterButton).toBeVisible()
    await checkAccessibility(page, 'Public register')
    await publicRegisterPage.downloadPublicRegisterButton.click()

    const csv = await publicRegisterPage.fetchCsv()
    expect(csv.status).toEqual(200)
    expect(csv.contentType).toContain('text/csv')
    expect(csv.contentDisposition).toContain('attachment')
    expect(csv.contentDisposition).toContain(`public-register-${year}`)
    expect(csv.body).toContain(orgName)

    const firstLine = csv.body.replace(/^\uFEFF/, '').split(/\r?\n/)[0]
    expect(firstLine).toMatch(/^Generated at \d{2}\.\d{2}\.\d{2} \d{2}:\d{2}/)

    const orgRow = orgRowIn(csv.body, orgId)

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

test.describe("Last year's public register", () => {
  test('Should download last year with every month and quarter, listing a registration approved since then @publicRegister', async ({
    page
  }) => {
    const lastYear = String(currentYear() - 1)
    test.skip(
      !(await availableWasteRecordYears()).includes(lastYear),
      `${lastYear} has no register: the first year offered is 2026`
    )

    const { orgId, refNo } = await createLinkedOrganisation([
      { material: 'Paper or board (R3)', wasteProcessingType: 'Reprocessor' }
    ])
    const numbers = generateNumbers({
      wasteProcessingType: 'reprocessor',
      materialSuffix: 'PA'
    })
    await updateMigratedOrganisation(refNo, [
      { reprocessingType: 'input', ...numbers, status: 'approved' }
    ])
    await registerSinceLastYear(refNo)

    const publicRegisterPage = await openPublicRegister(page)
    await showYear(page, publicRegisterPage, lastYear)

    const csv = await publicRegisterPage.fetchCsv()
    expect(csv.status).toEqual(200)
    expect(csv.contentDisposition).toContain(`public-register-${lastYear}`)

    const orgRow = orgRowIn(csv.body, orgId)
    expect(orgRow['Registration number']).toEqual(numbers.regNumber)
    expect(Object.keys(orgRow)).toEqual(
      expect.arrayContaining([
        ...MONTH_ABBR.map((month) => `${month} Report`),
        'Q1 Report',
        'Q2 Report',
        'Q3 Report',
        'Q4 Report'
      ])
    )
  })
})
