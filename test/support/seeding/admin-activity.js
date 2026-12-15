import {
  createAndRegisterDefraIdUser,
  linkDefraIdUser
} from '../defra-id-linking.js'
import {
  createLinkedOrganisation,
  updateMigratedOrganisation
} from './organisation.js'
import { createPrn, externalAPIAcceptPrn, updatePrnStatus } from './prns.js'
import { generateNumbers } from '../reg-acc-number.js'
import {
  registrationStartYear,
  submitSummaryLogContent
} from './summary-logs.js'
import { generateSummaryLogContent } from '../spreadsheet/summarylogs-content-generator.js'
import { waitForWasteBalance } from './waiters.js'
import { defraIdStub } from '../defra-id-stub.js'

/**
 * Seeds one accredited reprocessor with real activity that the admin
 * reporting pages (waste balance availability, summary log uploads, PRN
 * activity, PRN tonnage, credited tonnage) surface, entirely via the API —
 * a real summary-log upload+submit (for the waste balance, summary log
 * upload row and credited-tonnage row) plus one PRN, by default taken
 * through to 'accepted' (for PRN activity and PRN tonnage); pass
 * `acceptPrn: false` to leave it at 'awaiting_acceptance' instead.
 * @param {Object} [options]
 * @param {boolean} [options.acceptPrn] - Set false to leave the seeded PRN at
 *   'awaiting_acceptance' rather than driving it to 'accepted'.
 * @returns {Promise<{
 *   refNo: string,
 *   orgId: number,
 *   companyName: string,
 *   registrationId: string,
 *   accreditationId: string,
 *   accreditationNumber: string,
 *   registrationNumber: string,
 *   prnNumber: string,
 *   tonnage: number,
 *   accreditationYear: number,
 *   issuedBy: string,
 *   authHeader: {Authorization?: string}
 * }>}
 */
export async function seedAdminActivityData({ acceptPrn = true } = {}) {
  const { regNumber: registrationNumber, accNumber: accreditationNumber } =
    generateNumbers({
      wasteProcessingType: 'reprocessor',
      materialSuffix: 'PA'
    })

  const org = await createLinkedOrganisation([
    { wasteProcessingType: 'Reprocessor' }
  ])
  const migrated = await updateMigratedOrganisation(
    org.refNo,
    [
      {
        reprocessingType: 'input',
        regNumber: registrationNumber,
        accNumber: accreditationNumber,
        status: 'approved'
      }
    ],
    'sepa'
  )
  const registrationId = migrated.registrationIds[0]
  const accreditationId = migrated.accreditationIds[0]

  const user = await createAndRegisterDefraIdUser(migrated.email)
  await linkDefraIdUser(org.refNo, user.userId, migrated.email)
  const authHeader = defraIdStub.authHeader(user.userId)

  const accreditationYear = registrationStartYear()
  const content = await generateSummaryLogContent({
    wasteProcessingType: 'reprocessorInput',
    materialSuffix: 'PA',
    regNumber: registrationNumber,
    accNumber: accreditationNumber,
    year: accreditationYear,
    rows: {
      'Received (sections 1, 2 and 3)': [
        {
          rowId: 9001,
          fields: {
            WERE_PRN_OR_PERN_ISSUED_ON_THIS_WASTE: 'No',
            GROSS_WEIGHT: 650,
            TARE_WEIGHT: 100,
            PALLET_WEIGHT: 50,
            WEIGHT_OF_NON_TARGET_MATERIALS: 0,
            RECYCLABLE_PROPORTION_PERCENTAGE: 1,
            BAILING_WIRE_PROTOCOL: 'No',
            // A load received in December goes to the December pool, but
            // this seed raises its PRN from the ordinary one.
            DATE_RECEIVED_FOR_REPROCESSING: `01/01/${accreditationYear}`
          }
        }
      ]
    }
  })
  await submitSummaryLogContent(
    org.refNo,
    registrationId,
    authHeader,
    content,
    accreditationYear
  )
  await waitForWasteBalance(org.refNo, accreditationId, authHeader)

  const tonnage = 5
  const { prnPath } = await createPrn(
    org.refNo,
    registrationId,
    accreditationId,
    authHeader,
    tonnage
  )
  await updatePrnStatus(prnPath, authHeader, 'awaiting_authorisation')
  const issued = await updatePrnStatus(
    prnPath,
    authHeader,
    'awaiting_acceptance'
  )
  if (acceptPrn) {
    await externalAPIAcceptPrn({
      prnNumber: issued.prnNumber,
      status: 'Issued'
    })
  }

  return {
    refNo: org.refNo,
    orgId: org.orgId,
    companyName: org.organisation.companyName,
    registrationId,
    accreditationId,
    accreditationNumber,
    registrationNumber,
    prnNumber: issued.prnNumber,
    tonnage,
    accreditationYear,
    issuedBy: `${user.firstName} ${user.lastName}`,
    authHeader
  }
}
