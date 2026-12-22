import { test, expect } from '@playwright/test'
import { UploadSummaryLogPage } from 'page-objects/upload.summary.log.page.js'
import { WasteRecordsPage } from 'page-objects/waste.records.page.js'
import {
  createLinkedOrganisation,
  seedExternalAccreditation,
  seedOverseasSites,
  updateMigratedOrganisation
} from '~/test/support/seeding/organisation.js'
import { generateSpreadsheetData } from '~/test/support/spreadsheet/summarylogs-spreadsheet-data-generator.js'
import { createLinkAndLogin } from '~/test/support/login-helper.js'
import { generateRegNumber } from '~/test/support/reg-acc-number.js'
import { isPrnIssuingWindowOpen } from '~/test/support/date.js'
import { checkOnUploadPage } from '~/test/support/summary-log-checks.js'
import { openAccreditationFor } from '~/test/support/accreditation-navigation.js'
import { formatTonnage } from '~/test/support/tonnage.js'

const JOURNEY_TIMEOUT_MS = 4 * 60 * 1000
const YEAR = 2027
const EXPORTED_TONNES = 400

// An overseas site the operator added in the registration service, which
// re-ex never held on the registration.
const ACCREDITATION_ONLY_ORS_ID = 200

test.describe('Accredited exporter overseas sites from 2027 @accreditationOverseasSites', () => {
  test("A load exported to a site held only on the 2027 accreditation counts towards that year's waste balance", async ({
    page
  }) => {
    test.setTimeout(JOURNEY_TIMEOUT_MS)
    expect(
      isPrnIssuingWindowOpen(YEAR),
      `Summary logs can no longer be submitted for ${YEAR}: move YEAR on, to a year whose accreditations are held outside re-ex`
    ).toBe(true)

    const wasteRecordsPage = new WasteRecordsPage(page)

    const numbering = /** @type {const} */ ({
      wasteProcessingType: 'exporter',
      materialSuffix: 'WO'
    })
    const regNumber = generateRegNumber(numbering)
    const organisationDetails = await createLinkedOrganisation([
      { material: 'Wood (R3)', wasteProcessingType: 'Exporter' }
    ])
    const { email } = await updateMigratedOrganisation(
      organisationDetails.refNo,
      [{ regNumber, status: 'approved', withoutAccreditation: true }]
    )
    await seedOverseasSites(organisationDetails.refNo)
    const { accreditationNumber } = await seedExternalAccreditation(
      {
        organisationNumber: organisationDetails.orgId,
        registrationNumber: regNumber
      },
      YEAR,
      numbering,
      { orsIds: [ACCREDITATION_ONLY_ORS_ID] }
    )

    const summaryLog = await generateSpreadsheetData({
      ...numbering,
      regNumber,
      accNumber: accreditationNumber,
      rows: {
        'Exported (sections 1, 2 and 3)': [
          {
            fields: {
              WERE_PRN_OR_PERN_ISSUED_ON_THIS_WASTE: 'No',
              DID_WASTE_PASS_THROUGH_AN_INTERIM_SITE: 'No',
              WAS_THE_WASTE_REFUSED: 'No',
              WAS_THE_WASTE_STOPPED: 'No',
              OSR_ID: ACCREDITATION_ONLY_ORS_ID,
              TONNAGE_OF_UK_PACKAGING_WASTE_EXPORTED: EXPORTED_TONNES,
              DATE_RECEIVED_FOR_EXPORT: `01/01/${YEAR}`,
              DATE_OF_EXPORT: `01/01/${YEAR}`,
              DATE_RECEIVED_BY_OSR: `01/01/${YEAR}`,
              DATE_THE_REFUSED_STOPPED_WASTE_REPATRIATED: `01/01/${YEAR}`
            }
          }
        ]
      },
      year: YEAR,
      silentLogging: true
    })

    await createLinkAndLogin(page, organisationDetails.refNo, email)

    await openAccreditationFor(page, organisationDetails.refNo, YEAR)
    await wasteRecordsPage.submitSummaryLogLink().click()
    await checkOnUploadPage(page, YEAR)
    await new UploadSummaryLogPage(page).performUploadAndReturnToHomepage(
      summaryLog,
      YEAR
    )

    await openAccreditationFor(page, organisationDetails.refNo, YEAR)
    expect(await wasteRecordsPage.wasteBalanceAmount()).toBe(
      formatTonnage(EXPORTED_TONNES)
    )
  })
})
