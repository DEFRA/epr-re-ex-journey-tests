import { BaseAPI } from '../../apis/base-api.js'
import { Accreditation, Organisation, Registration } from '../generator.js'
import { trackCreatedOrgId } from '../cleanup-tracker.js'
import logger from '../logger.js'
import config from '../../config/config.js'
import { setGlobalDispatcher } from 'undici'
import { AuthClient } from '../auth.js'
import { MATERIALS } from '../materials.js'
import { registerAndLinkDefraIdUser } from '../defra-id-linking.js'
import {
  assertSuccessResponse,
  assertSuccessResponseWithoutBody
} from '../response-assertions.js'
import { generateRegNumber, generateAccNumber } from '../reg-acc-number.js'
import { accreditationEndFor } from '../date.js'
import { SEEDED_ORS_ID } from '../overseas-site.js'
import {
  isAccreditedByRegistrationService,
  putExternalAccreditation,
  SEEDED_CREATED_ON,
  SEEDED_VALID_FROM
} from '../seeding/organisation.js'
import { fakerEN_GB } from '@faker-js/faker'

setGlobalDispatcher(config.undiciAgent)

export { MATERIALS }

export class GeneratorContext {
  constructor() {
    this.baseAPI = new BaseAPI()
    this.authClient = new AuthClient()
  }
}

export async function createOrganisation(context, isNonRegistered) {
  const organisation = new Organisation()
  const organisationPayload = isNonRegistered
    ? organisation.toNonRegisteredUKSoleTraderPayload()
    : organisation.toPayload()

  const orgResponse = await context.baseAPI.post(
    '/v1/apply/organisation',
    JSON.stringify(organisationPayload)
  )
  await assertSuccessResponseWithoutBody(orgResponse, '/v1/apply/organisation')

  const responseData = await orgResponse.body.json()
  const orgId = `${responseData.orgId}`
  trackCreatedOrgId(orgId)
  return {
    organisation,
    referenceNumber: responseData.referenceNumber,
    orgId
  }
}

/**
 * @param {GeneratorContext} context
 * @param {{ organisation: any, orgId: any, referenceNumber: any, material: any, street: string | undefined, isExporter: any, glassRecyclingProcess: any }} params
 */
export async function createRegistration(
  context,
  {
    organisation,
    orgId,
    referenceNumber,
    material,
    street,
    isExporter,
    glassRecyclingProcess
  }
) {
  const registration = street
    ? new Registration(orgId, referenceNumber, street)
    : new Registration(orgId, referenceNumber)

  registration.fullName = organisation.fullName
  registration.email = organisation.email
  registration.phoneNumber = organisation.phoneNumber
  registration.jobTitle = organisation.jobTitle
  registration.refNo = referenceNumber
  registration.orgId = orgId

  const registrationPayload = isExporter
    ? registration.toExporterPayload(material, glassRecyclingProcess)
    : registration.toAllMaterialsPayload(material, glassRecyclingProcess)

  const regResponse = await context.baseAPI.post(
    '/v1/apply/registration',
    JSON.stringify(registrationPayload)
  )
  await assertSuccessResponseWithoutBody(regResponse, '/v1/apply/registration')
  return registration
}

export async function createAccreditation(
  context,
  registration,
  {
    organisation,
    orgId,
    referenceNumber,
    material,
    isExporter,
    glassRecyclingProcess
  }
) {
  const accreditation = new Accreditation(orgId, referenceNumber)
  accreditation.fullName = organisation.fullName
  accreditation.email = organisation.email
  accreditation.phoneNumber = organisation.phoneNumber
  accreditation.jobTitle = organisation.jobTitle
  accreditation.refNo = referenceNumber
  accreditation.orgId = orgId
  accreditation.material = registration.material
  accreditation.postcode = registration.postcode

  const accreditationPayload = isExporter
    ? accreditation.toExporterPayload(material, glassRecyclingProcess)
    : accreditation.toReprocessorPayload(material, glassRecyclingProcess)

  const accResponse = await context.baseAPI.post(
    '/v1/apply/accreditation',
    JSON.stringify(accreditationPayload)
  )
  await assertSuccessResponseWithoutBody(accResponse, '/v1/apply/accreditation')
}

/**
 * @param {GeneratorContext} context
 * @param {{ organisation: any, orgId: any, referenceNumber: any, material: any, street: string | undefined, isExporter: any, glassRecyclingProcess: any }} params
 */
export async function createRegistrationAndAccreditation(
  context,
  {
    organisation,
    orgId,
    referenceNumber,
    material,
    street,
    isExporter,
    glassRecyclingProcess
  }
) {
  const registration = await createRegistration(context, {
    organisation,
    orgId,
    referenceNumber,
    material,
    street,
    isExporter,
    glassRecyclingProcess
  })

  await createAccreditation(context, registration, {
    organisation,
    orgId,
    referenceNumber,
    material,
    isExporter,
    glassRecyclingProcess
  })
}

export async function generateAuthToken(context) {
  await context.authClient.authenticate()
}

export function generateOrgUpdateData(
  index,
  suffix,
  registrationType = '',
  orgId
) {
  const baseData = {
    status: 'approved'
  }
  const serial = String(index).padStart(4, '0')
  const orgIdOption = orgId ? { orgId: String(orgId).padStart(6, '0') } : {}

  if (registrationType === 'input') {
    return {
      ...baseData,
      regNumber: generateRegNumber({
        wasteProcessingType: 'reprocessor',
        materialSuffix: suffix,
        serial,
        ...orgIdOption
      }),
      accNumber: generateAccNumber({
        wasteProcessingType: 'reprocessor',
        materialSuffix: suffix,
        serial,
        ...orgIdOption
      }),
      reprocessingType: 'input'
    }
  } else if (registrationType === 'output') {
    return {
      ...baseData,
      regNumber: generateRegNumber({
        wasteProcessingType: 'reprocessor',
        materialSuffix: suffix,
        serial,
        ...orgIdOption
      }),
      accNumber: generateAccNumber({
        wasteProcessingType: 'reprocessor',
        materialSuffix: suffix,
        serial,
        ...orgIdOption
      }),
      reprocessingType: 'output'
    }
  } else if (registrationType === 'exporter') {
    return {
      ...baseData,
      regNumber: generateRegNumber({
        wasteProcessingType: 'exporter',
        materialSuffix: suffix,
        serial,
        ...orgIdOption
      }),
      accNumber: generateAccNumber({
        wasteProcessingType: 'exporter',
        materialSuffix: suffix,
        serial,
        ...orgIdOption
      })
    }
  } else if (registrationType === 'regOnlyReproc') {
    return {
      ...baseData,
      regNumber: generateRegNumber({
        wasteProcessingType: 'reprocessor',
        materialSuffix: suffix,
        serial,
        ...orgIdOption
      }),
      reprocessingType: 'input'
    }
  } else if (registrationType === 'regOnlyExporter') {
    return {
      ...baseData,
      regNumber: generateRegNumber({
        wasteProcessingType: 'exporter',
        materialSuffix: suffix,
        serial,
        ...orgIdOption
      })
    }
  }
}

export async function updateOrganisationData(
  context,
  {
    referenceNumber,
    registrationUpdates,
    emailPrefix,
    validFrom = SEEDED_VALID_FROM
  }
) {
  const siteResponse = await context.baseAPI.post(
    '/v1/overseas-sites',
    JSON.stringify({
      name: 'Test Overseas Reprocessor',
      address: {
        line1: '1 Test Street',
        townOrCity: 'Test City'
      },
      country: 'Germany',
      validFrom: '2024-01-01'
    }),
    context.authClient.authHeader()
  )
  const site = await assertSuccessResponse(
    siteResponse,
    'POST /v1/overseas-sites'
  )

  const overseasSites = {
    [SEEDED_ORS_ID]: {
      overseasSiteId: site.id
    }
  }

  const getOrgResponse = await context.baseAPI.get(
    `/v1/organisations/${referenceNumber}`,
    context.authClient.authHeader()
  )
  await assertSuccessResponseWithoutBody(
    getOrgResponse,
    `/v1/organisations/${referenceNumber}`
  )

  const data = await getOrgResponse.body.json()

  const externalAccreditations = []

  // Apply updates to registrations and accreditations
  registrationUpdates.forEach(({ index, updateData }) => {
    data.registrations[index].status = updateData.status
    data.registrations[index].validFrom = validFrom
    if (updateData.reprocessingType) {
      data.registrations[index].reprocessingType = updateData.reprocessingType
    }
    data.registrations[index].registrationNumber = updateData.regNumber
    data.registrations[index].statusHistory = [
      ...(data.registrations[index].statusHistory || []),
      {
        status: updateData.status,
        updatedAt: data.registrations[index].validFrom
      }
    ]
    data.registrations[index].statusHistory = (
      data.registrations[index].statusHistory || []
    ).map((entry) => {
      if (entry.status === 'created') {
        return {
          ...entry,
          updatedAt: SEEDED_CREATED_ON
        }
      }
      return entry
    })
    if (data.registrations[index].wasteProcessingType === 'exporter') {
      data.registrations[index].overseasSites = overseasSites
    }
    if (updateData.accNumber) {
      data.registrations[index].accreditationId = data.accreditations[index].id
      data.accreditations[index].accreditationNumber = updateData.accNumber
      if (updateData.reprocessingType) {
        data.accreditations[index].reprocessingType =
          updateData.reprocessingType
      }

      // The organisation stores 2026 accreditations only: a later one is left
      // as applied for, and granted through the registration service instead.
      if (isAccreditedByRegistrationService(validFrom)) {
        externalAccreditations.push({
          registrationNumber: updateData.regNumber,
          year: new Date(validFrom).getUTCFullYear(),
          accreditationNumber: updateData.accNumber,
          status: updateData.status,
          from: validFrom,
          tonnageBand: data.accreditations[index].prnIssuance?.tonnageBand
        })
        return
      }

      data.accreditations[index].status = updateData.status
      data.accreditations[index].validFrom = validFrom
      data.accreditations[index].validTo = accreditationEndFor(validFrom)
      data.accreditations[index].statusHistory = [
        ...(data.accreditations[index].statusHistory || []),
        {
          status: updateData.status,
          updatedAt: data.accreditations[index].validFrom
        }
      ]
      data.accreditations[index].statusHistory = (
        data.accreditations[index].statusHistory || []
      ).map((entry) => {
        if (entry.status === 'created') {
          return {
            ...entry,
            updatedAt: SEEDED_CREATED_ON
          }
        }
        return entry
      })
    }
  })

  // Update email
  let replacementEmail = process.env.ENVIRONMENT
    ? fakerEN_GB.internet.email()
    : data.submitterContactDetails.email
  data.submitterContactDetails.email = `${emailPrefix}_${replacementEmail}`
  replacementEmail = `${emailPrefix}_${replacementEmail}`

  logger.info(
    `Generated email address: ${data.submitterContactDetails.email} | Organisation Reference: ${referenceNumber}`
  )

  data.status =
    registrationUpdates[registrationUpdates.length - 1].updateData.status
  data.statusHistory = [
    ...(data.statusHistory || []),
    {
      status: registrationUpdates[0].updateData.status,
      updatedAt: data.registrations[0].validFrom
    }
  ]

  const payload = {
    version: Number(data.version),
    updateFragment: data
  }

  // Seeding twin of PUT /v1/organisations/{id}: the public route rejects
  // registration and accreditation status changes (PAE-1645).
  const patchResponse = await context.baseAPI.put(
    `/v1/dev/organisations/${referenceNumber}`,
    JSON.stringify(payload),
    context.authClient.authHeader()
  )
  await assertSuccessResponseWithoutBody(
    patchResponse,
    `/v1/dev/organisations/${referenceNumber}`
  )

  for (const accreditation of externalAccreditations) {
    await putExternalAccreditation({
      organisationNumber: data.orgId,
      ...accreditation
    })
  }

  return replacementEmail
}

export async function linkUser(context, { referenceNumber, email }) {
  await registerAndLinkDefraIdUser(referenceNumber, email)
}

export async function migrateFormSubmission(context, referenceNumber) {
  await context.baseAPI.post(
    `/v1/dev/form-submissions/${referenceNumber}/migrate`,
    ''
  )
}
