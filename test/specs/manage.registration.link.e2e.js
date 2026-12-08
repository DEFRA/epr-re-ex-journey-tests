import { test, expect } from '@playwright/test'
import { DashboardPage } from 'page-objects/dashboard.page.js'
import {
  createLinkedOrganisation,
  updateMigratedOrganisation
} from '~/test/support/seeding/organisation.js'
import { createLinkAndLogin } from '~/test/support/login-helper.js'
import { generateNumbers } from '~/test/support/reg-acc-number.js'

// The stack sets the switch-over in the past, so both material pages offer the
// manage link. It points at WS2, which is not in this stack, so the link is
// asserted rather than followed.

const manageLink = 'Manage your registration and accreditation'

/**
 * @param {import('@playwright/test').Page} page
 */
const registrationAndAccreditationBox = (page) =>
  page
    .getByRole('heading', { name: 'Registration and accreditation' })
    .locator(
      `xpath=ancestor::div[contains(concat(' ', @class, ' '), ' govuk-summary-card ')][1]`
    )

/**
 * @param {string} text
 */
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * @param {{ withoutAccreditation: boolean }} options
 */
const seedAluminiumExporter = async ({ withoutAccreditation }) => {
  const { regNumber, accNumber } = generateNumbers({
    wasteProcessingType: 'exporter',
    materialSuffix: 'AL'
  })

  const organisationDetails = await createLinkedOrganisation([
    {
      material: 'Aluminium (R4)',
      wasteProcessingType: 'Exporter',
      withoutAccreditation
    }
  ])

  const migrationResponse = await updateMigratedOrganisation(
    organisationDetails.refNo,
    [
      withoutAccreditation
        ? { regNumber, status: 'approved', withoutAccreditation }
        : { regNumber, accNumber, status: 'approved' }
    ]
  )

  return { organisationDetails, migrationResponse, regNumber }
}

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
        await seedAluminiumExporter({ withoutAccreditation })

      await createLinkAndLogin(
        page,
        organisationDetails.refNo,
        migrationResponse.email
      )
      await dashboardPage.selectTableLink(1, 1)

      const box = registrationAndAccreditationBox(page)
      await expect(box.getByRole('link')).toHaveText([
        manageLink,
        'contact your regulator'
      ])
      await expect(box).not.toContainText(
        'Registration and accreditation management is not yet available.'
      )
      await expect(box.getByRole('link', { name: manageLink })).toHaveAttribute(
        'href',
        new RegExp(
          `^https?://[^/]+/manage/${organisationDetails.orgId}/${escapeRegExp(regNumber)}/aluminium$`
        )
      )
    })
  }
})
