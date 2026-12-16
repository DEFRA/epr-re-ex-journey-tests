import { test } from '@playwright/test'
import { DashboardPage } from 'page-objects/dashboard.page.js'
import { WasteRecordsPage } from 'page-objects/waste.records.page.js'
import { UploadSummaryLogPage } from 'page-objects/upload.summary.log.page.js'
import { CheckSummaryLogPage } from 'page-objects/check.summary.log.page.js'
import {
  createLinkedOrganisation,
  seedAccreditedInConsecutiveYears,
  seedOverseasSites,
  updateMigratedOrganisation
} from '../support/seeding/organisation.js'
import { summaryLogDatedAt } from '../support/seeding/summary-logs.js'
import { generateRegNumber } from '../support/reg-acc-number.js'
import { createLinkAndLogin } from '../support/login-helper.js'
import { checkBodyText } from '../support/checks.js'
import {
  checkOnCheckPage,
  checkOnUploadPage
} from '../support/summary-log-checks.js'
import { generateSpreadsheetData } from '../support/spreadsheet/summarylogs-spreadsheet-data-generator.js'

// The other 2027 templates are uploaded by the exporter journeys and by the
// external accreditation seeding the tonnage monitoring journey uses.
const YEAR = 2027
const REGISTERED_FROM = '2026-01-01'

/**
 * Seeds an organisation with one registration approved from 2026 and no
 * accreditation, so it is offered 2027 as registered-only.
 *
 * @param {'Reprocessor' | 'Exporter'} wasteProcessingType
 */
async function seedRegisteredOnly(wasteProcessingType) {
  const isExporter = wasteProcessingType === 'Exporter'
  const organisationDetails = await createLinkedOrganisation([
    {
      material: 'Paper or board (R3)',
      wasteProcessingType,
      withoutAccreditation: true
    }
  ])
  const regNumber = generateRegNumber({
    wasteProcessingType: isExporter ? 'exporter' : 'reprocessor',
    materialSuffix: 'PA'
  })
  const { email } = await updateMigratedOrganisation(
    organisationDetails.refNo,
    [
      {
        regNumber,
        status: 'approved',
        withoutAccreditation: true,
        ...(!isExporter && { reprocessingType: 'input' })
      }
    ],
    undefined,
    REGISTERED_FROM
  )
  if (isExporter) {
    await seedOverseasSites(organisationDetails.refNo)
  }
  return { refNo: organisationDetails.refNo, email, regNumber }
}

/**
 * Uploads a summary log for 2027 from the dashboard's only registration, and
 * submits it once the check finds only new loads.
 *
 * @param {import('@playwright/test').Page} page
 * @param {string} summaryLog - path of the workbook
 */
async function submitFor2027(page, summaryLog) {
  const dashboardPage = new DashboardPage(page)
  const wasteRecordsPage = new WasteRecordsPage(page)
  const uploadSummaryLogPage = new UploadSummaryLogPage(page)

  await dashboardPage.chooseYear(YEAR)
  await dashboardPage.selectTableLink(1, 1)
  await wasteRecordsPage.expectYear(YEAR)
  await wasteRecordsPage.submitSummaryLogLink().click()
  await checkOnUploadPage(page, YEAR)

  await uploadSummaryLogPage.uploadFile(summaryLog)
  await uploadSummaryLogPage.continue()
  await checkBodyText(page, 'Your summary log is being checked', 30)
  await checkOnCheckPage(page, YEAR)
  await checkBodyText(page, 'new loads will be recorded', 30)

  await new CheckSummaryLogPage(page).uploadButton().click()
  await uploadSummaryLogPage.checkUploaded(YEAR)
}

/**
 * A 2027 workbook filled from the processing type's 2027 template, its loads
 * dated in January 2027.
 *
 * @param {object} options - as `generateSpreadsheetData` takes them
 */
async function summaryLog2027(options) {
  return summaryLogDatedAt(
    await generateSpreadsheetData({
      materialSuffix: 'PA',
      numberOfRows: 3,
      year: YEAR,
      silentLogging: true,
      ...options
    }),
    new Date(Date.UTC(YEAR, 0, 1, 12))
  )
}

test.describe('2027 summary log upload @summaryLogs2027', () => {
  test('A registered-only reprocessor uploads and submits a 2027 summary log', async ({
    page
  }) => {
    const { refNo, email, regNumber } = await seedRegisteredOnly('Reprocessor')
    const summaryLog = await summaryLog2027({
      wasteProcessingType: 'regOnlyReprocessor',
      regNumber
    })

    await createLinkAndLogin(page, refNo, email)
    await submitFor2027(page, summaryLog)
  })

  // 2027.02 was published before 2027.03, so operators may hold logs built on it.
  test('A registered-only reprocessor uploads and submits a 2027 summary log on the 2027.02 template', async ({
    page
  }) => {
    const { refNo, email, regNumber } = await seedRegisteredOnly('Reprocessor')
    const summaryLog = await summaryLog2027({
      wasteProcessingType: 'regOnlyReprocessor',
      regNumber,
      templateVersion: '2027.02'
    })

    await createLinkAndLogin(page, refNo, email)
    await submitFor2027(page, summaryLog)
  })

  test('A registered-only exporter uploads and submits a 2027 summary log', async ({
    page
  }) => {
    const { refNo, email, regNumber } = await seedRegisteredOnly('Exporter')
    const summaryLog = await summaryLog2027({
      wasteProcessingType: 'regOnlyExporter',
      regNumber
    })

    await createLinkAndLogin(page, refNo, email)
    await submitFor2027(page, summaryLog)
  })

  test('An accredited reprocessor on output uploads and submits a 2027 summary log', async ({
    page
  }) => {
    const { organisationDetails, email, regNumber, accNumbers } =
      await seedAccreditedInConsecutiveYears(2026, {
        material: 'Paper or board (R3)',
        wasteProcessingType: 'Reprocessor',
        numbering: { wasteProcessingType: 'reprocessor', materialSuffix: 'PA' },
        reprocessingType: 'output'
      })
    const summaryLog = await summaryLog2027({
      wasteProcessingType: 'reprocessorOutput',
      regNumber,
      accNumber: accNumbers[YEAR]
    })

    await createLinkAndLogin(page, organisationDetails.refNo, email)
    await submitFor2027(page, summaryLog)
  })
})
