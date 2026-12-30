import { test, expect } from '@playwright/test'
import { CheckSummaryLogPage } from 'page-objects/check.summary.log.page.js'
import { UploadSummaryLogPage } from 'page-objects/upload.summary.log.page.js'
import { WasteRecordsPage } from 'page-objects/waste.records.page.js'
import {
  seedAccreditedInConsecutiveYears,
  seedOverseasSites
} from '~/test/support/seeding/organisation.js'
import { SEEDED_ORS_ID } from '~/test/support/overseas-site.js'
import { generateSpreadsheetData } from '~/test/support/spreadsheet/summarylogs-spreadsheet-data-generator.js'
import { EXPORTED, untouchedTemplateRow } from '~/test/support/linked-rows.js'
import {
  createLinkAndLogin,
  loginViaHomePage
} from '~/test/support/login-helper.js'
import { openAccreditationFor } from '~/test/support/accreditation-navigation.js'
import { checkBodyText } from '~/test/support/checks.js'
import {
  checkOnCheckPage,
  checkOnUploadPage
} from '~/test/support/summary-log-checks.js'
import { onSimulatedDate } from '~/test/support/simulator/clock/on-simulated-date.js'
import { setSimulatedNow } from '~/test/support/simulator/clock/simulated-clock.js'

const JOURNEY_TIMEOUT_MS = 6 * 60 * 1000
const EARLIER = 2026
const LATER = EARLIER + 1
const AFTER_THE_CORRECTION_DEADLINE = '2027-03-01T12:00:00Z'

const INTERIM_SITE_ROW_ID = 1000
const LINKED_TWICE_ROW_ID = 1010
const RECEIVED_OVERSEAS_ROW_ID = 1020
const ROW_ID_NOT_IN_2026 = 9999

const exportedInDecember = (rowId) => ({
  rowId,
  seed: rowId,
  fields: {
    DATE_RECEIVED_FOR_EXPORT: `15/12/${EARLIER}`,
    GROSS_WEIGHT: 400,
    TARE_WEIGHT: 5,
    PALLET_WEIGHT: 5,
    WEIGHT_OF_NON_TARGET_MATERIALS: 10,
    RECYCLABLE_PROPORTION_PERCENTAGE: 0.8,
    BAILING_WIRE_PROTOCOL: 'No',
    WERE_PRN_OR_PERN_ISSUED_ON_THIS_WASTE: 'No',
    TONNAGE_OF_UK_PACKAGING_WASTE_EXPORTED: 50,
    DATE_OF_EXPORT: `28/12/${EARLIER}`,
    DATE_RECEIVED_BY_OSR: '',
    OSR_ID: SEEDED_ORS_ID,
    DID_WASTE_PASS_THROUGH_AN_INTERIM_SITE: 'No',
    INTERIM_SITE_ID: '',
    TONNAGE_PASSED_INTERIM_SITE_RECEIVED_BY_OSR: '',
    WAS_THE_WASTE_REFUSED: 'No',
    WAS_THE_WASTE_STOPPED: 'No',
    DATE_THE_REFUSED_STOPPED_WASTE_REPATRIATED: ''
  }
})

const receivedOverseasInDecember = {
  ...exportedInDecember(RECEIVED_OVERSEAS_ROW_ID),
  fields: {
    ...exportedInDecember(RECEIVED_OVERSEAS_ROW_ID).fields,
    DATE_RECEIVED_BY_OSR: `30/12/${EARLIER}`
  }
}

/**
 * @param {number} rowId
 * @param {number} previousYearRowId
 * @param {Record<string, unknown>} [fields]
 */
const linkedRow = async (rowId, previousYearRowId, fields = {}) => ({
  rowId,
  fields: {
    ...(await untouchedTemplateRow(LATER)),
    PREVIOUS_YEAR_ROW_ID: previousYearRowId,
    DATE_RECEIVED_BY_OSR: `06/01/${LATER}`,
    ...fields
  }
})

const throughAnInterimSite = () =>
  linkedRow(1002, INTERIM_SITE_ROW_ID, {
    DID_WASTE_PASS_THROUGH_AN_INTERIM_SITE: 'Yes',
    INTERIM_SITE_ID: SEEDED_ORS_ID,
    TONNAGE_PASSED_INTERIM_SITE_RECEIVED_BY_OSR: 24
  })

test.describe('Accredited exporter rows linked to 2026 rows, either side of the 2026 correction deadline @simulatedClock', () => {
  onSimulatedDate('2026-correction-deadline')

  test('2027 rows are refused with the link errors before the 2026 correction deadline, and a changed interim site answer is accepted and shown after it', async ({
    page
  }) => {
    test.setTimeout(JOURNEY_TIMEOUT_MS)

    const wasteRecordsPage = new WasteRecordsPage(page)
    const uploadSummaryLogPage = new UploadSummaryLogPage(page)
    const checkSummaryLogPage = new CheckSummaryLogPage(page)

    const numbering = /** @type {const} */ ({
      wasteProcessingType: 'exporter',
      materialSuffix: 'WO'
    })
    const { organisationDetails, email, regNumber, accNumbers } =
      await seedAccreditedInConsecutiveYears(EARLIER, {
        material: 'Wood (R3)',
        wasteProcessingType: 'Exporter',
        numbering
      })
    await seedOverseasSites(organisationDetails.refNo)

    const summaryLogFor = (year, rows) =>
      generateSpreadsheetData({
        ...numbering,
        regNumber,
        accNumber: accNumbers[year],
        rows: { [EXPORTED]: rows },
        year,
        silentLogging: true
      })

    const uploadFor = async (year, rows) => {
      await openAccreditationFor(page, organisationDetails.refNo, year)
      await wasteRecordsPage.submitSummaryLogLink().click()
      await checkOnUploadPage(page, year)
      await uploadSummaryLogPage.uploadFile(await summaryLogFor(year, rows))
      await uploadSummaryLogPage.continue()
    }

    await createLinkAndLogin(page, organisationDetails.refNo, email)

    await openAccreditationFor(page, organisationDetails.refNo, EARLIER)
    await wasteRecordsPage.submitSummaryLogLink().click()
    await checkOnUploadPage(page, EARLIER)
    await uploadSummaryLogPage.performUploadAndReturnToHomepage(
      await summaryLogFor(EARLIER, [
        exportedInDecember(INTERIM_SITE_ROW_ID),
        exportedInDecember(LINKED_TWICE_ROW_ID),
        receivedOverseasInDecember
      ]),
      EARLIER
    )

    await uploadFor(LATER, [
      await linkedRow(1001, ROW_ID_NOT_IN_2026),
      await throughAnInterimSite(),
      await linkedRow(1003, LINKED_TWICE_ROW_ID),
      await linkedRow(1004, LINKED_TWICE_ROW_ID),
      await linkedRow(1005, RECEIVED_OVERSEAS_ROW_ID)
    ])

    await checkBodyText(page, 'Your summary log cannot be uploaded', 30)
    const errors = await uploadSummaryLogPage.getValidationErrors()
    const messages = errors.map(({ errorMessage }) => errorMessage)
    expect(messages).toEqual(
      expect.arrayContaining([
        `Previous year Row ID (${ROW_ID_NOT_IN_2026}) not found in your ${EARLIER} summary log`,
        `Row ${LINKED_TWICE_ROW_ID} in your ${EARLIER} summary log is already linked to row 1003 in this log. A row from ${EARLIER} can only link to one row in your ${LATER} log.`,
        `Row ${RECEIVED_OVERSEAS_ROW_ID} in your ${EARLIER} summary log is complete, so cannot be linked to your ${LATER} log`
      ])
    )
    expect(errors).toContainEqual(
      expect.objectContaining({
        columnHeader: 'Did waste pass through an interim site',
        dataEntered: 'Yes',
        errorMessage: `This data does not match your ${EARLIER} summary log entry. You'll need to change your ${EARLIER} entry by 27 Feb ${LATER}.`
      })
    )

    setSimulatedNow(AFTER_THE_CORRECTION_DEADLINE)
    await page.context().clearCookies()
    await loginViaHomePage(page, email)

    await uploadFor(LATER, [await throughAnInterimSite()])

    await checkBodyText(page, 'Your summary log is being checked', 30)
    await checkOnCheckPage(page, LATER)
    await checkSummaryLogPage.expandAllLoadDetails()
    expect(await checkSummaryLogPage.loadRowItems()).toContain(
      `Row ID: 1002. The 'Did waste pass through an interim site' data is different from that in row ${INTERIM_SITE_ROW_ID} of your ${EARLIER} summary log. Your ${LATER} data will be used because your ${EARLIER} log is now closed.`
    )
  })
})
