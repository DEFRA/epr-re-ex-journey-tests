import assert from 'node:assert/strict'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  SEEDED_ORS_ID,
  SEEDED_SITE_COUNTRY,
  SEEDED_SITE_NAME
} from '../overseas-site.js'
import { generateNumbers } from '../reg-acc-number.js'
import { evaluateUnderClock } from '../simulator/clock/under-clock.js'
import { externalAccreditationDocument } from './organisation.js'

/** @import { SeededAccreditedSite } from './organisation.js' */

const module = join(dirname(fileURLToPath(import.meta.url)), 'organisation.js')

/**
 * @param {string} instant
 * @param {'monthly' | 'quarterly'} cadence
 */
const landingHasNoClosedPeriodAt = (instant, cadence) =>
  evaluateUnderClock(
    instant,
    `const { reportsLandingHasNoClosedPeriod } = await import('${module}')
     console.log(reportsLandingHasNoClosedPeriod('${cadence}'))`
  )

describe('the reports landing having no closed period', () => {
  for (const { instant, cadence, expected } of /** @type {const} */ ([
    { instant: '2027-01-15T10:00:00Z', cadence: 'monthly', expected: 'true' },
    { instant: '2027-02-15T10:00:00Z', cadence: 'monthly', expected: 'false' },
    { instant: '2027-03-31T10:00:00Z', cadence: 'quarterly', expected: 'true' },
    { instant: '2027-04-15T10:00:00Z', cadence: 'quarterly', expected: 'false' }
  ])) {
    it(`should be ${expected} for ${cadence} reporting at ${instant}`, () => {
      assert.equal(landingHasNoClosedPeriodAt(instant, cadence), expected)
    })
  }
})

/** @param {string} validFrom */
const seededCreatedOnFor = (validFrom) =>
  evaluateUnderClock(
    '2027-06-15T10:00:00Z',
    `const { seededCreatedOn } = await import('${module}')
     console.log(seededCreatedOn('${validFrom}'))`
  )

describe('the creation date seeded before a valid-from date, whatever the year now', () => {
  for (const { validFrom, createdOn } of [
    { validFrom: '2026-01-01', createdOn: '2025-12-31' },
    { validFrom: '2027-01-01', createdOn: '2026-12-31' }
  ]) {
    it(`should create a record starting ${validFrom} on ${createdOn}`, () => {
      assert.equal(seededCreatedOnFor(validFrom), createdOn)
    })
  }
})

describe("the external accreditation document a year's accreditation is seeded with", () => {
  /**
   * @param {'exporter' | 'reprocessor'} wasteProcessingType
   * @returns {import('./organisation.js').SeededExternalAccreditation}
   */
  const accreditationOf = (wasteProcessingType) => {
    const { regNumber, accNumber } = generateNumbers({
      wasteProcessingType,
      materialSuffix: 'PA',
      year: '27'
    })
    return {
      organisationNumber: 500123,
      registrationNumber: regNumber,
      year: 2027,
      accreditationNumber: accNumber
    }
  }

  /** @type {SeededAccreditedSite} */
  const approvedSite = {
    name: SEEDED_SITE_NAME,
    country: SEEDED_SITE_COUNTRY,
    status: 'approved',
    approvedOn: '2027-01-01'
  }

  it('should approve the seeded overseas site on an exporter from 1 January of the year, by the seeded name and country', () => {
    const document = externalAccreditationDocument(accreditationOf('exporter'))

    assert.deepEqual(document.overseasSites, {
      [String(SEEDED_ORS_ID)]: approvedSite
    })
  })

  it('should keep the overseas sites when it moves the accreditation to another status', () => {
    const document = externalAccreditationDocument({
      ...accreditationOf('exporter'),
      status: 'suspended',
      from: '2027-01-02T00:00:00.000Z'
    })

    assert.deepEqual(document.status, {
      lastUpdatedAt: '2027-01-02T00:00:00.000Z',
      timeline: [{ status: 'suspended', at: '2027-01-02T00:00:00.000Z' }]
    })
    assert.deepEqual(document.overseasSites, {
      [String(SEEDED_ORS_ID)]: approvedSite
    })
  })

  it('should approve each overseas site it is given on an exporter in place of the seeded one', () => {
    const document = externalAccreditationDocument({
      ...accreditationOf('exporter'),
      orsIds: [200, 201]
    })

    assert.deepEqual(document.overseasSites, {
      200: approvedSite,
      201: approvedSite
    })
  })

  it('should give a reprocessor no overseas sites', () => {
    const document = externalAccreditationDocument(
      accreditationOf('reprocessor')
    )

    assert.equal('overseasSites' in document, false)
  })
})
