import {
  seedApprovedRegistration,
  updateStatus
} from '~/test/support/seeding/organisation.js'
import { accreditationStatus } from '~/test/support/seeding/natural-key-paths.js'
import { currentYear } from '~/test/support/date.js'
import { DashboardPage } from 'page-objects/dashboard.page.js'
import { test, expect } from '@playwright/test'
import { createLinkAndLogin } from '~/test/support/login-helper.js'

test.describe('Reinstated accreditation @reinstatedAccreditation', () => {
  test('Reapproving a suspended accreditation and reinstating a cancelled one restore PERN access @reinstatedPRN', async ({
    page
  }) => {
    const dashboardPage = new DashboardPage(page)

    const { organisationDetails, migrationResponse, regNumber, accNumber } =
      await seedApprovedRegistration({
        material: 'Aluminium (R4)',
        materialSuffix: 'AL',
        wasteProcessingType: 'exporter'
      })

    const orgId = organisationDetails.refNo

    await updateStatus(orgId, 'suspended', { regNumber, accNumber })

    await createLinkAndLogin(page, orgId, migrationResponse.email)

    let accStatus = await dashboardPage.getAccreditationStatus(1, 1)
    expect(accStatus).toBe('Suspended')

    // suspended -> approved: reapproving lifts the suspension
    await updateStatus(orgId, 'approved', { regNumber, accNumber })
    await page.reload()

    accStatus = await dashboardPage.getAccreditationStatus(1, 1)
    expect(accStatus).toBe('Approved')

    await dashboardPage.selectTableLink(1, 1)
    expect(
      (await page.locator('a', { hasText: 'Create new PERN' }).count()) > 0
    ).toBe(true)
    await dashboardPage.backLink().click()

    // approved -> suspended -> cancelled: cancellation is only reachable via
    // suspended, after which the operator is no longer accredited
    await updateStatus(orgId, 'suspended', { regNumber, accNumber })
    await updateStatus(orgId, 'cancelled', { regNumber, accNumber })
    await page.reload()

    accStatus = await dashboardPage.getAccreditationStatus(1, 1)
    expect(accStatus).toBe('Not accredited')

    // cancelled -> approved: reinstatement after a successful appeal
    await updateStatus(orgId, 'approved', { regNumber, accNumber })
    await page.reload()

    accStatus = await dashboardPage.getAccreditationStatus(1, 1)
    expect(accStatus).toBe('Approved')

    expect(
      await accreditationStatus(
        orgId,
        migrationResponse.registrationIds[0],
        currentYear()
      )
    ).toBe('approved')

    await dashboardPage.selectTableLink(1, 1)
    expect(
      (await page.locator('a', { hasText: 'Create new PERN' }).count()) > 0
    ).toBe(true)
  })
})
