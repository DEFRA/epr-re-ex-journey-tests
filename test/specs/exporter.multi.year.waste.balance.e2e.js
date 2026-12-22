import { test, expect } from '@playwright/test'
import { CreatePRNPage } from 'page-objects/create.prn.page.js'
import { PRNCreatedPage } from 'page-objects/prn.created.page.js'
import { UploadSummaryLogPage } from 'page-objects/upload.summary.log.page.js'
import { WasteRecordsPage } from 'page-objects/waste.records.page.js'
import {
  seedAccreditedInConsecutiveYears,
  seedOverseasSites
} from '~/test/support/seeding/organisation.js'
import { SEEDED_ORS_ID } from '~/test/support/overseas-site.js'
import { generateSpreadsheetData } from '~/test/support/spreadsheet/summarylogs-spreadsheet-data-generator.js'
import { createLinkAndLogin } from '~/test/support/login-helper.js'
import { createPrnDetails } from '~/test/support/fixtures.js'
import { PrnHelper } from '~/test/support/prn.helper.js'
import { isPrnIssuingWindowOpen } from '~/test/support/date.js'
import { checkWasteBalanceForWindow } from '~/test/support/waste-balance-mode.js'
import { isDecemberWasteWindowOpenFor } from '~/test/support/december-waste-window.js'
import { checkOnUploadPage } from '~/test/support/summary-log-checks.js'
import { openAccreditationFor } from '~/test/support/accreditation-navigation.js'
import { formatTonnage } from '~/test/support/tonnage.js'

const JOURNEY_TIMEOUT_MS = 4 * 60 * 1000
const FIRST_YEAR = 2026
const YEARS = [FIRST_YEAR, FIRST_YEAR + 1]
const [EARLIER, LATER] = YEARS

const EXPORTS = [
  {
    year: EARLIER,
    tonnage: 1000,
    datedOn: `01/06/${EARLIER}`,
    pern: { integer: 100, word: 'One hundred' }
  },
  {
    year: LATER,
    tonnage: 400,
    datedOn: `01/01/${LATER}`,
    pern: { integer: 40, word: 'Forty' }
  }
]

const exportedTonnes = (tonnage, datedOn) => ({
  'Exported (sections 1, 2 and 3)': [
    {
      fields: {
        WERE_PRN_OR_PERN_ISSUED_ON_THIS_WASTE: 'No',
        DID_WASTE_PASS_THROUGH_AN_INTERIM_SITE: 'No',
        WAS_THE_WASTE_REFUSED: 'No',
        WAS_THE_WASTE_STOPPED: 'No',
        OSR_ID: SEEDED_ORS_ID,
        TONNAGE_OF_UK_PACKAGING_WASTE_EXPORTED: tonnage,
        ...(datedOn && {
          DATE_RECEIVED_FOR_EXPORT: datedOn,
          DATE_OF_EXPORT: datedOn,
          DATE_RECEIVED_BY_OSR: datedOn,
          DATE_THE_REFUSED_STOPPED_WASTE_REPATRIATED: datedOn
        })
      }
    }
  ]
})

test.describe('Accredited exporter waste balance across years @multiYearWasteBalance', () => {
  test("Each year keeps its own waste balance and a PERN draws on its own year's balance", async ({
    page
  }) => {
    test.setTimeout(JOURNEY_TIMEOUT_MS)
    expect(
      YEARS.some((year) => isPrnIssuingWindowOpen(year)),
      `PERNs can no longer be raised for ${EARLIER} or ${LATER}: move FIRST_YEAR on, to a year with summary log templates for it and the next`
    ).toBe(true)

    const wasteRecordsPage = new WasteRecordsPage(page)
    const uploadSummaryLogPage = new UploadSummaryLogPage(page)
    const createPRNPage = new CreatePRNPage(page)
    const prnCreatedPage = new PRNCreatedPage(page)
    const prnHelper = new PrnHelper(page, true)

    const numbering = /** @type {const} */ ({
      wasteProcessingType: 'exporter',
      materialSuffix: 'WO'
    })
    const { organisationDetails, email, regNumber, accNumbers } =
      await seedAccreditedInConsecutiveYears(FIRST_YEAR, {
        material: 'Wood (R3)',
        wasteProcessingType: 'Exporter',
        numbering
      })
    await seedOverseasSites(organisationDetails.refNo)

    const summaryLogFor = ({ year, tonnage, datedOn }) =>
      generateSpreadsheetData({
        ...numbering,
        regNumber,
        accNumber: accNumbers[year],
        rows: exportedTonnes(tonnage, datedOn),
        year,
        silentLogging: true
      })

    const openAccreditation = (year) =>
      openAccreditationFor(page, organisationDetails.refNo, year)

    const expectWasteBalances = async (balances) => {
      for (const [year, balance] of Object.entries(balances)) {
        await openAccreditation(Number(year))
        expect(
          await wasteRecordsPage.wasteBalanceAmount(),
          `${year} waste balance`
        ).toBe(formatTonnage(balance))
      }
    }

    const expectPernRefused = async (year) => {
      await openAccreditation(year)
      await wasteRecordsPage.createNewPERNLink().click()
      await expect(page).toHaveURL(
        new RegExp(`/accreditations/${year}/packaging-recycling-notes$`)
      )
    }

    const createPern = async ({
      year,
      accNumber,
      balance,
      tonnageWordings
    }) => {
      await openAccreditation(year)
      await wasteRecordsPage.createNewPERNLink().click()
      const wasteBalancePool = await checkWasteBalanceForWindow(
        createPRNPage,
        isDecemberWasteWindowOpenFor(year),
        balance,
        'PERNs'
      )
      await prnHelper.createAndCheckPrnDetails(
        createPrnDetails({
          materialDesc: 'Wood',
          accNumber,
          organisationDetails,
          tonnageWordings,
          wasteBalancePool
        })
      )
      await prnCreatedPage.returnToRegistrationPage().click()
    }

    await createLinkAndLogin(page, organisationDetails.refNo, email)

    for (const exported of EXPORTS) {
      const log = await summaryLogFor(exported)
      await openAccreditation(exported.year)
      await wasteRecordsPage.submitSummaryLogLink().click()
      await checkOnUploadPage(page, exported.year)
      await uploadSummaryLogPage.performUploadAndReturnToHomepage(
        log,
        exported.year
      )
    }

    const balances = Object.fromEntries(
      EXPORTS.map(({ year, tonnage }) => [year, tonnage])
    )
    await expectWasteBalances(balances)

    for (const { year, pern } of EXPORTS.toReversed()) {
      if (isPrnIssuingWindowOpen(year)) {
        await createPern({
          year,
          accNumber: accNumbers[year],
          balance: formatTonnage(balances[year]),
          tonnageWordings: pern
        })
        balances[year] -= pern.integer
      } else {
        await expectPernRefused(year)
      }
      await expectWasteBalances(balances)
    }
  })
})
