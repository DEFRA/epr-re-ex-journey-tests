import { test, expect } from '@playwright/test'
import { CreatePRNPage } from 'page-objects/create.prn.page.js'
import { WasteRecordsPage } from 'page-objects/waste.records.page.js'
import { seedAccreditedInConsecutiveYears } from '~/test/support/seeding/organisation.js'
import { createLinkAndLogin } from '~/test/support/login-helper.js'
import { openAccreditationFor } from '~/test/support/accreditation-navigation.js'
import { currentYear } from '~/test/support/date.js'
import { secondTradingName } from '~/test/support/fixtures.js'

// The waste-organisations stub registers this producer as a large producer
// for next calendar year only, so it shows its legal name only where the
// frontend picks the registration type for next year. Elsewhere it has no
// type and falls back to its trading name.
const NEXT_YEAR_PRODUCER = 'NEXT YEAR PRODUCER LTD'
const NEXT_YEAR_PRODUCER_TRADING_NAME = 'Next Year Producer Trading'

// The stub copies the requested year into Ball Corporation's registrations,
// so it shows its legal name (and not its trading name, test10) only when the
// frontend asks for the same year it picks the registration type for.
const ECHOED_YEAR_PRODUCER = secondTradingName

test.describe('PRN recipients follow the accreditation year @prnRecipientYear', () => {
  test("A PERN lists its producers by the accreditation's year, not the calendar year", async ({
    page
  }) => {
    const wasteRecordsPage = new WasteRecordsPage(page)
    const createPRNPage = new CreatePRNPage(page)

    // Next year is always open in this stack (see latestOpenYear) and never
    // the calendar year, so the journey holds whatever the date.
    const thisYear = currentYear()
    const nextYear = thisYear + 1

    const { organisationDetails, email } =
      await seedAccreditedInConsecutiveYears(thisYear, {
        material: 'Wood (R3)',
        wasteProcessingType: 'Exporter',
        numbering: { wasteProcessingType: 'exporter', materialSuffix: 'WO' }
      })

    const openCreatePern = async (year) => {
      await openAccreditationFor(page, organisationDetails.refNo, year)
      await wasteRecordsPage.createNewPERNLink().click()
      await createPRNPage.headingText()
    }

    await createLinkAndLogin(page, organisationDetails.refNo, email)

    await openCreatePern(nextYear)
    const nextYearRecipients = await createPRNPage.recipientDisplayNames()
    expect(nextYearRecipients).toContain(NEXT_YEAR_PRODUCER)
    expect(nextYearRecipients).toContain(ECHOED_YEAR_PRODUCER)

    // A form with errors fetches the recipients again to show them.
    await createPRNPage.continue()
    await expect(page.locator('.govuk-error-summary')).toBeVisible()
    const redisplayedRecipients = await createPRNPage.recipientDisplayNames()
    expect(redisplayedRecipients).toContain(NEXT_YEAR_PRODUCER)
    expect(redisplayedRecipients).toContain(ECHOED_YEAR_PRODUCER)

    await openCreatePern(thisYear)
    const thisYearRecipients = await createPRNPage.recipientDisplayNames()
    expect(thisYearRecipients).toContain(NEXT_YEAR_PRODUCER_TRADING_NAME)
    expect(thisYearRecipients).not.toContain(NEXT_YEAR_PRODUCER)
    expect(thisYearRecipients).toContain(ECHOED_YEAR_PRODUCER)
  })
})
