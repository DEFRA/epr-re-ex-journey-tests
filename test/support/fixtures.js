import { todayddMMMMyyyy } from './date.js'
import { WASTE_BALANCE_POOL } from './waste-balance-pool.js'

// The create page lists only recipients registered for the accreditation's
// year, so both of these need a registration for the current year in every
// environment the PRN journeys run against, and an entry in
// compose/wire-mock/mappings/waste-organisations.json for local and CI runs.
export const tradingName = 'GLOBAL VA SUPPORT LTD'

export const secondTradingName =
  '13 BUCKINGHAM PLACE MANAGEMENT COMPANY LIMITED'

export const tonnageWordings = {
  integer: 203,
  word: 'Two hundred and three'
}

/**
 * @param {Object} params
 * @param {string} [params.process]
 * @param {string} [params.materialDesc]
 * @param {string} [params.accNumber]
 * @param {string} [params.tradingName]
 * @param {string} [params.issuerNotes]
 * @param {Object} [params.organisationDetails]
 * @param {string} [params.regAddress]
 * @param {Object} [params.tonnageWordings]
 * @param {string} [params.selectDecemberWasteAnswer] - 'Yes' or 'No' to click on the create-PRN
 *   radios (only when the radios are expected to render); omit to leave them untouched.
 * @param {string} [params.wasteBalancePool] - WASTE_BALANCE_POOL.december or
 *   .nonDecember to click on the create-PRN "Select which waste balance"
 *   radios (mutually exclusive with selectDecemberWasteAnswer - an
 *   accreditation renders one control or the other, never both); omit to
 *   leave them untouched.
 */
export const createPrnDetails = ({
  process = 'R3',
  materialDesc = 'Plastic',
  accNumber = '',
  tradingName: recipientName = tradingName,
  issuerNotes = 'Testing',
  organisationDetails,
  regAddress = '',
  tonnageWordings = {
    integer: 203,
    word: 'Two hundred and three'
  },
  selectDecemberWasteAnswer,
  wasteBalancePool
} = {}) => {
  const companyName = organisationDetails.organisation?.companyName ?? ''
  if (regAddress === '') {
    regAddress = organisationDetails.regAddresses?.[0]
  }

  return {
    tonnageWordings,
    tradingName: recipientName,
    issuerNotes,
    companyName,
    regAddress,
    status: '',
    materialDesc,
    accNumber,
    prnNumber: '',
    issuedDate: '',
    process,
    createdDate: todayddMMMMyyyy,
    selectDecemberWasteAnswer,
    wasteBalancePool,
    // The persisted value the check/view pages show, regardless of whether
    // either control was touched: unticked (or never rendered) always means
    // No, and the pool radios set isDecemberWaste true only when December is
    // chosen.
    decemberWaste:
      selectDecemberWasteAnswer ??
      (wasteBalancePool === WASTE_BALANCE_POOL.december ? 'Yes' : 'No')
  }
}
