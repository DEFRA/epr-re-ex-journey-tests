import {
  createAndRegisterDefraIdUser,
  linkDefraIdUser
} from '../defra-id-linking.js'
import {
  createLinkedOrganisation,
  lastCompletedPeriod,
  updateMigratedOrganisation
} from './organisation.js'
import { createPrn, externalAPICancelPrn, updatePrnStatus } from './prns.js'
import { seedReportSubmission } from './reports.js'
import { submitSummaryLogContent } from './summary-logs.js'
import { generateSummaryLogContent } from '../spreadsheet/summarylogs-content-generator.js'
import { waitForWasteBalance } from './waiters.js'
import { defraIdStub } from '../defra-id-stub.js'
import { generateNumbers, generateRegNumber } from '../reg-acc-number.js'

// The tonnage each seeded note is worth, and the figures the seeded report
// carries. A journey asserts these back off the page, so they are the values
// that say the page rendered the operator's data rather than an empty shell.
// The two notes carry different tonnages so a journey can tell their rows
// apart without depending on which table it read.
const PRN_TONNAGE = 5
const CANCELLATION_PRN_TONNAGE = 7

// Pinned so a journey can tell the right band from any band.
const TONNAGE_BAND = 'Up to 5,000 tonnes'
const TONNAGE_BAND_LIMIT = 5000

// What submitting the fixture credits the waste balance with. The figure is
// the spreadsheet's own, so a journey reading it back off a page is reading
// the seeded log rather than whatever balance it happened to find.
const SUMMARY_LOG_CREDIT = 391.62
const REPORT_FIGURES = {
  tonnageRecycled: 432,
  tonnageNotRecycled: 0,
  prnRevenue: 0,
  freeTonnage: 0
}

/**
 * Seeds one accredited reprocessor holding the things a regulator has any
 * reason to open: a PRN awaiting authorisation, a PRN awaiting cancellation,
 * and a report submitted for the last completed period. All are written over
 * HTTP as the operator, so a regulator journey can start at sign-in with the
 * data already in place.
 *
 * The two notes fill the two tables of the awaiting-action tab, which is the
 * only place either is filed. Neither goes on to issued.
 *
 * Only the last completed period is submitted, which leaves every earlier
 * period in the action-required table - the rows whose action is a write one.
 *
 * @returns {Promise<{
 *   companyName: string,
 *   refNo: string,
 *   registrationNumber: string,
 *   orgId: number,
 *   registrationId: string,
 *   accreditationId: string,
 *   accreditationNumber: string,
 *   prnId: string,
 *   prnTonnage: number,
 *   cancellationPrnId: string,
 *   cancellationPrnNumber: string,
 *   cancellationPrnTonnage: number,
 *   summaryLogCredit: number,
 *   tonnageBand: string,
 *   tonnageBandLimit: number,
 *   reportPeriod: {year: number, cadence: string, period: number},
 *   startYear: number
 * }>} startYear is the year the registration and accreditation start in
 */
export async function seedAwaitingPrnAndSubmittedReport() {
  const organisation = await createLinkedOrganisation([
    {
      material: 'Paper or board (R3)',
      wasteProcessingType: 'Reprocessor',
      tonnageBand: TONNAGE_BAND
    }
  ])

  const { regNumber, accNumber } = generateNumbers({
    wasteProcessingType: 'reprocessor',
    materialSuffix: 'PA'
  })

  // An approved accreditation carrying a number puts the registration on the
  // monthly cadence, which is what the reports calendar is built from.
  const { year, period } = lastCompletedPeriod('monthly')
  const reportPeriod = { year, cadence: 'monthly', period }

  // The accreditation's year is its validFrom's, so in January, when the last
  // completed month is last December, it has to start last year.
  const migrated = await updateMigratedOrganisation(
    organisation.refNo,
    [
      {
        reprocessingType: 'input',
        regNumber,
        accNumber,
        status: 'approved'
      }
    ],
    undefined,
    `${year}-01-01`
  )
  const registrationId = migrated.registrationIds[0]
  const accreditationId = migrated.accreditationIds[0]

  const user = await createAndRegisterDefraIdUser(migrated.email)
  await linkDefraIdUser(organisation.refNo, user.userId, migrated.email)
  const defraAuthHeader = defraIdStub.authHeader(user.userId)

  // The load is dated into that same month rather than "today". A page showing
  // one reporting period at a time only holds this tonnage while the service is
  // still reporting on that period, so a fixed date is a failure waiting for a
  // particular new year. Pinned fields take UK dates (DD/MM/YYYY), as a
  // template cell would. A December load is December waste, which the notes
  // below cannot draw on, so in January it goes in November instead.
  const loadMonth = period === 12 ? 11 : period
  const periodDate = new Date(Date.UTC(year, loadMonth - 1, 1))
  const ukPeriodDate = periodDate.toLocaleDateString('en-GB', {
    timeZone: 'UTC'
  })

  // A PRN draws its tonnage from the waste balance, which the summary log is
  // what produces - so the log has to be submitted and the balance computed
  // before the note can be created.
  const content = await generateSummaryLogContent({
    wasteProcessingType: 'reprocessorInput',
    materialSuffix: 'PA',
    regNumber,
    accNumber,
    year,
    rows: {
      'Received (sections 1, 2 and 3)': [
        {
          rowId: 9001,
          fields: {
            DATE_RECEIVED_FOR_REPROCESSING: ukPeriodDate,
            WERE_PRN_OR_PERN_ISSUED_ON_THIS_WASTE: 'No',
            GROSS_WEIGHT: SUMMARY_LOG_CREDIT,
            TARE_WEIGHT: 0,
            PALLET_WEIGHT: 0,
            WEIGHT_OF_NON_TARGET_MATERIALS: 0,
            RECYCLABLE_PROPORTION_PERCENTAGE: 1,
            BAILING_WIRE_PROTOCOL: 'No'
          }
        }
      ]
    }
  })
  await submitSummaryLogContent(
    organisation.refNo,
    registrationId,
    defraAuthHeader,
    content,
    year
  )
  await waitForWasteBalance(
    organisation.refNo,
    accreditationId,
    defraAuthHeader
  )

  const { prnId, prnPath } = await createPrn(
    organisation.refNo,
    registrationId,
    accreditationId,
    defraAuthHeader,
    PRN_TONNAGE
  )
  await updatePrnStatus(prnPath, defraAuthHeader, 'awaiting_authorisation')

  // The second note goes all the way out to the recipient, who rejects it -
  // which is what puts a note into awaiting_cancellation and files it into the
  // second table of the awaiting-action tab.
  const cancellation = await createPrn(
    organisation.refNo,
    registrationId,
    accreditationId,
    defraAuthHeader,
    CANCELLATION_PRN_TONNAGE
  )
  await updatePrnStatus(
    cancellation.prnPath,
    defraAuthHeader,
    'awaiting_authorisation'
  )
  const issued = await updatePrnStatus(
    cancellation.prnPath,
    defraAuthHeader,
    'awaiting_acceptance'
  )
  await externalAPICancelPrn({ prnNumber: issued.prnNumber })

  await seedReportSubmission(
    organisation.refNo,
    registrationId,
    defraAuthHeader,
    { ...reportPeriod, submissionNumber: 1 },
    REPORT_FIGURES
  )

  return {
    companyName: organisation.organisation.companyName,
    refNo: organisation.refNo,
    orgId: organisation.orgId,
    registrationId,
    registrationNumber: regNumber,
    accreditationId,
    accreditationNumber: accNumber,
    prnId,
    prnTonnage: PRN_TONNAGE,
    cancellationPrnId: cancellation.prnId,
    cancellationPrnNumber: issued.prnNumber,
    cancellationPrnTonnage: CANCELLATION_PRN_TONNAGE,
    summaryLogCredit: SUMMARY_LOG_CREDIT,
    tonnageBand: TONNAGE_BAND,
    tonnageBandLimit: TONNAGE_BAND_LIMIT,
    reportPeriod,
    startYear: year
  }
}

const INPUT_SITE = 'Regulator read - reprocessor input site'
const OUTPUT_SITE = 'Regulator read - reprocessor output site'

/**
 * Seeds one organisation holding three registrations, so a regulator journey
 * can prove the two things a single-registration organisation cannot: that
 * registrations group by site, and that reprocessor and exporter
 * registrations are shown apart.
 *
 * The reprocessor input and output registrations sit at two different sites,
 * so the Reprocessor tab renders two site tables rather than one. The exporter
 * registration lives on its own tab and, unlike a reprocessor's, its table
 * carries no site caption at all.
 *
 * All three registrations and the (two) accreditations are approved
 * over HTTP as the operator, exactly as seedAwaitingPrnAndSubmittedReport
 * does, so a regulator journey can start at sign-in with the data already in
 * place.
 *
 * @returns {Promise<{
 *   companyName: string,
 *   refNo: string,
 *   orgId: number,
 *   inputSite: string,
 *   outputSite: string,
 *   inputRegistrationNumber: string,
 *   outputRegistrationNumber: string,
 *   exporterRegistrationNumber: string
 * }>}
 */
export async function seedMultiSiteMultiTypeOrganisation() {
  const organisation = await createLinkedOrganisation([
    {
      material: 'Paper or board (R3)',
      wasteProcessingType: 'Reprocessor',
      street: INPUT_SITE
    },
    {
      material: 'Steel (R4)',
      wasteProcessingType: 'Reprocessor',
      street: OUTPUT_SITE,
      withoutAccreditation: true
    },
    { material: 'Plastic (R3)', wasteProcessingType: 'Exporter' }
  ])

  const input = generateNumbers({
    wasteProcessingType: 'reprocessor',
    materialSuffix: 'PA'
  })
  const outputRegistrationNumber = generateRegNumber({
    wasteProcessingType: 'reprocessor',
    materialSuffix: 'ST'
  })
  const exporter = generateNumbers({
    wasteProcessingType: 'exporter',
    materialSuffix: 'PL'
  })
  const inputRegistrationNumber = input.regNumber
  const exporterRegistrationNumber = exporter.regNumber

  const migrated = await updateMigratedOrganisation(organisation.refNo, [
    {
      reprocessingType: 'input',
      ...input,
      status: 'approved'
    },
    {
      // The output registration is deliberately left without an
      // accreditation - withoutAccreditation has to be set on both this row
      // and its matching createLinkedOrganisation row above, or
      // updateMigratedOrganisation's accreditation index drifts by one and
      // stamps a reprocessor accreditation shape onto the exporter's record.
      reprocessingType: 'output',
      regNumber: outputRegistrationNumber,
      status: 'approved',
      withoutAccreditation: true
    },
    {
      ...exporter,
      status: 'approved'
    }
  ])

  const user = await createAndRegisterDefraIdUser(migrated.email)
  await linkDefraIdUser(organisation.refNo, user.userId, migrated.email)

  return {
    companyName: organisation.organisation.companyName,
    refNo: organisation.refNo,
    orgId: organisation.orgId,
    inputSite: INPUT_SITE,
    outputSite: OUTPUT_SITE,
    inputRegistrationNumber,
    outputRegistrationNumber,
    exporterRegistrationNumber
  }
}
