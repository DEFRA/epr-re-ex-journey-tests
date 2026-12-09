import { test, expect } from '@playwright/test'
import { DashboardPage } from 'page-objects/dashboard.page.js'
import { WasteRecordsPage } from 'page-objects/waste.records.page.js'
import { seedApprovedRegistration } from '~/test/support/seeding/organisation.js'
import { createLinkAndLogin } from '~/test/support/login-helper.js'
import config from '~/test/config/config.js'

// The stack sets the switch-over in the past, so both material pages offer the
// manage link. It points at WS2, which is not in this stack, so the link is
// asserted rather than followed.

const manageLink = 'Manage your registration and accreditation'

test.describe('Manage registration and accreditation link @manageLink', () => {
  for (const { page: materialPage, withoutAccreditation } of [
    { page: 'accredited', withoutAccreditation: false },
    { page: 'registered-only', withoutAccreditation: true }
  ]) {
    test(`${materialPage} operator sees the manage registration and accreditation link once the switch-over has passed`, async ({
      page
    }) => {
      const dashboardPage = new DashboardPage(page)
      const { organisationDetails, migrationResponse, regNumber } =
        await seedApprovedRegistration({
          material: 'Aluminium (R4)',
          materialSuffix: 'AL',
          wasteProcessingType: 'exporter',
          withoutAccreditation
        })

      await createLinkAndLogin(
        page,
        organisationDetails.refNo,
        migrationResponse.email
      )
      await dashboardPage.selectTableLink(1, 1)

      const box = new WasteRecordsPage(page).registrationAndAccreditationCard()
      await expect(box.getByRole('link')).toHaveText([
        manageLink,
        'contact your regulator'
      ])

      await expect(box.getByRole('link', { name: manageLink })).toHaveAttribute(
        'href',
        new URL(
          `/manage/${organisationDetails.orgId}/${regNumber}/aluminium`,
          config.regAccredUri
        ).href
      )
    })
  }
})
