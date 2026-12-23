import { test, expect } from '@playwright/test'
import { DashboardPage } from '../page-objects/dashboard.page.js'
import { DecemberPartTonneTransferPage } from '../page-objects/december.part.tonne.transfer.page.js'
import { WasteRecordsPage } from '../page-objects/waste.records.page.js'
import {
  seedApprovedRegistration,
  seedOverseasSites
} from '../support/seeding/organisation.js'
import {
  registrationStartYear,
  submitSummaryLogContent
} from '../support/seeding/summary-logs.js'
import { generateDecemberFixture } from '../support/spreadsheet/generate-december-fixture.js'
import { summaryLogContentFromFixture } from '../support/spreadsheet/summarylogs-content-generator.js'
import { defraIdStub } from '../support/defra-id-stub.js'
import { createLinkAndLogin } from '../support/login-helper.js'

const tonnes = (/** @type {number} */ tonnage) => tonnage.toFixed(2)

test.describe('Transferring the December part-tonne (Exporter)', () => {
  test('Should transfer the December part-tonne to the non-December balance and keep the total @decWaste @transferDecPartTonneExporter', async ({
    page
  }) => {
    const dashboardPage = new DashboardPage(page)
    const wasteRecordsPage = new WasteRecordsPage(page)
    const transferPage = new DecemberPartTonneTransferPage(page)

    const { organisationDetails, migrationResponse, regNumber, accNumber } =
      await seedApprovedRegistration({
        material: 'Wood (R3)',
        materialSuffix: 'WO',
        wasteProcessingType: 'exporter'
      })

    await seedOverseasSites(organisationDetails.refNo)

    const user = await createLinkAndLogin(
      page,
      organisationDetails.refNo,
      migrationResponse.email
    )

    // The December loads credit 8.25 tonnes, so 0.25 is the part-tonne a
    // whole-tonne PERN cannot use.
    const summaryLogContent = await summaryLogContentFromFixture(
      await generateDecemberFixture(
        {
          wasteProcessingType: 'exporter',
          materialSuffix: 'WO',
          accNumber,
          regNumber,
          silentLogging: true,
          decemberPartTonne: 0.25
        },
        registrationStartYear()
      )
    )
    await submitSummaryLogContent(
      organisationDetails.refNo,
      migrationResponse.registrationIds[0],
      defraIdStub.authHeader(user.userId),
      summaryLogContent,
      registrationStartYear()
    )

    await dashboardPage.selectTableLink(1, 1)

    const before = await wasteRecordsPage.decemberBalanceBreakdown()
    expect(before.december).toBeCloseTo(8.25, 2)

    await wasteRecordsPage.decemberPartTonneTransferLink().click()

    await expect(transferPage.question()).toContainText(
      'transfer 0.25 tonnes from your December waste balance'
    )
    expect(await transferPage.figuresAfterTransfer()).toEqual([
      'December waste balance will be 8.00 tonnes',
      `non-December waste balance will be ${tonnes(before.nonDecember + 0.25)} tonnes`,
      `total tonnage will still be ${tonnes(before.total)} tonnes`
    ])

    await transferPage.confirmTransfer()

    await expect(transferPage.transferCompleteHeading()).toBeVisible()
    await expect(transferPage.balancesAfterTransfer()).toContainText(
      'December waste balance: 8.00 tonnes'
    )
    await expect(transferPage.balancesAfterTransfer()).toContainText(
      `Non-December waste balance: ${tonnes(before.nonDecember + 0.25)} tonnes`
    )
    await expect(transferPage.balancesAfterTransfer()).toContainText(
      `Total tonnage: ${tonnes(before.total)} tonnes`
    )

    await transferPage.returnToDashboard().click()

    const after = await wasteRecordsPage.decemberBalanceBreakdown()
    expect(after.december).toBeCloseTo(8, 2)
    expect(after.nonDecember).toBeCloseTo(before.nonDecember + 0.25, 2)
    expect(after.total).toBeCloseTo(before.total, 2)
    await expect(wasteRecordsPage.decemberPartTonneTransferLink()).toHaveCount(
      0
    )
  })
})
