import { test, expect } from '@playwright/test'
import { DashboardPage } from 'page-objects/dashboard.page.js'
import { UploadSummaryLogPage } from 'page-objects/upload.summary.log.page.js'
import { WasteRecordsPage } from 'page-objects/waste.records.page.js'
import {
  seedAccreditedInConsecutiveYears,
  seedOverseasSites,
  seedRegisteredOnlyInConsecutiveYears
} from '~/test/support/seeding/organisation.js'
import { submitSummaryLogContent } from '~/test/support/seeding/summary-logs.js'
import { generateSummaryLogContent } from '~/test/support/spreadsheet/summarylogs-content-generator.js'
import { SEEDED_ORS_ID } from '~/test/support/overseas-site.js'
import { createLinkAndLogin } from '~/test/support/login-helper.js'
import { defraIdStub } from '~/test/support/defra-id-stub.js'
import { parseCsvRows } from '~/test/support/csv.js'
import { checkOnUploadPage } from '~/test/support/summary-log-checks.js'

const PREVIOUS = 2026
const CURRENT = PREVIOUS + 1

const NOT_REFUSED_OR_STOPPED = {
  DID_WASTE_PASS_THROUGH_AN_INTERIM_SITE: 'No',
  WAS_THE_WASTE_REFUSED: 'No',
  WAS_THE_WASTE_STOPPED: 'No',
  DATE_THE_REFUSED_STOPPED_WASTE_REPATRIATED: ''
}

const ACCREDITED_WOOD = /** @type {const} */ ({
  wasteProcessingType: 'exporter',
  materialSuffix: 'WO'
})

const REGISTERED_ONLY_PAPER = /** @type {const} */ ({
  wasteProcessingType: 'regOnlyExporter',
  materialSuffix: 'PA'
})

const EXAMPLES = [
  {
    kind: 'Accredited',
    seed: async () => {
      const seeded = await seedAccreditedInConsecutiveYears(PREVIOUS, {
        material: 'Wood (R3)',
        wasteProcessingType: 'Exporter',
        numbering: ACCREDITED_WOOD
      })
      const accNumber = seeded.accNumbers[PREVIOUS]
      return { ...seeded, accNumber, streamNumber: accNumber }
    },
    numbering: ACCREDITED_WOOD,
    worksheet: 'Exported (sections 1, 2 and 3)',
    incompleteLoad: {
      rowId: 1000,
      seed: 1000,
      fields: {
        DATE_RECEIVED_FOR_EXPORT: `15/06/${PREVIOUS}`,
        GROSS_WEIGHT: 400,
        TARE_WEIGHT: 5,
        PALLET_WEIGHT: 5,
        WEIGHT_OF_NON_TARGET_MATERIALS: 10,
        RECYCLABLE_PROPORTION_PERCENTAGE: 0.8,
        BAILING_WIRE_PROTOCOL: 'No',
        WERE_PRN_OR_PERN_ISSUED_ON_THIS_WASTE: 'No',
        TONNAGE_OF_UK_PACKAGING_WASTE_EXPORTED: '',
        DATE_OF_EXPORT: '',
        DATE_RECEIVED_BY_OSR: '',
        OSR_ID: SEEDED_ORS_ID,
        ...NOT_REFUSED_OR_STOPPED
      }
    }
  },
  {
    kind: 'Registered-only',
    seed: async () => {
      const seeded = await seedRegisteredOnlyInConsecutiveYears(PREVIOUS, {
        material: 'Paper or board (R3)',
        wasteProcessingType: 'Exporter',
        numbering: REGISTERED_ONLY_PAPER
      })
      return { ...seeded, accNumber: undefined, streamNumber: seeded.regNumber }
    },
    numbering: REGISTERED_ONLY_PAPER,
    worksheet: 'Exported (sections 2 and 3)',
    incompleteLoad: {
      rowId: 2000,
      seed: 2000,
      fields: {
        OSR_ID: SEEDED_ORS_ID,
        WAS_THE_WASTE_REFUSED: '',
        WAS_THE_WASTE_STOPPED: '',
        DATE_THE_REFUSED_STOPPED_WASTE_REPATRIATED: ''
      }
    }
  }
]

test.describe(`Exporter downloads ${PREVIOUS}'s incomplete loads from the ${CURRENT} upload page @incompleteLoads`, () => {
  for (const example of EXAMPLES) {
    test(`${example.kind} exporter downloads the load left incomplete in ${PREVIOUS}`, async ({
      page
    }) => {
      const dashboardPage = new DashboardPage(page)
      const wasteRecordsPage = new WasteRecordsPage(page)
      const uploadSummaryLogPage = new UploadSummaryLogPage(page)

      const {
        organisationDetails,
        email,
        regNumber,
        registrationId,
        accNumber,
        streamNumber
      } = await example.seed()
      await seedOverseasSites(organisationDetails.refNo)

      const user = await createLinkAndLogin(
        page,
        organisationDetails.refNo,
        email
      )

      const submitted = await submitSummaryLogContent(
        organisationDetails.refNo,
        registrationId,
        defraIdStub.authHeader(user.userId),
        await generateSummaryLogContent({
          ...example.numbering,
          regNumber,
          accNumber,
          rows: { [example.worksheet]: [example.incompleteLoad] },
          year: PREVIOUS
        }),
        PREVIOUS
      )
      expect(submitted.status, JSON.stringify(submitted.validation)).toBe(
        'submitted'
      )

      await dashboardPage.chooseYear(CURRENT)
      await dashboardPage.selectTableLink(1, 1)
      await wasteRecordsPage.expectYear(CURRENT)
      await wasteRecordsPage.submitSummaryLogLink().click()
      await checkOnUploadPage(page, CURRENT)

      const downloadLink = uploadSummaryLogPage.incompleteLoadsDownloadLink()
      await expect(downloadLink).toBeVisible()
      const csv = await uploadSummaryLogPage.download(downloadLink)
      expect(csv.failure).toBeNull()
      expect(csv.filename).toBe(
        `${streamNumber}-${PREVIOUS}-incomplete-loads.csv`
      )
      expect(
        parseCsvRows(csv.body.toString('utf8'), 'Row ID').map(
          (record) => record['Row ID']
        )
      ).toEqual([String(example.incompleteLoad.rowId)])
    })
  }
})
