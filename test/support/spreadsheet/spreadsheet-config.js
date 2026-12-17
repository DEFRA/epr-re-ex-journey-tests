import { existsSync } from 'node:fs'

import { generateExportedRow, generateSentOnRow } from './exporter.js'
import {
  generateOutputReprocessedRow,
  generateOutputSentOnRow,
  generateReceivedRow
} from './reprocessor-output.js'
import {
  generateInputReceivedRow,
  generateInputReprocessedRow,
  generateInputSentOnRow
} from './reprocessor-input.js'
import {
  generateRegOnlyExportedRow,
  generateRegOnlyReceivedRow,
  generateRegOnlySentOnRow
} from './exporter.reg.only.js'
import {
  generateRegOnlyReprocessorReceivedRow,
  generateRegOnlyReprocessorSentOnRow
} from './reprocessor.reg.only.js'

// A tonnage function derives a row's weight columns from the rest of the row.
// It takes the cells the caller pinned so that a pinned weight stands, and
// anything derived from it follows the pinned value rather than the one this
// would otherwise have calculated.
function calculateTonnage(rowData, pinned = {}) {
  rowData.N = pinned.N ?? rowData.K - (rowData.L + rowData.M)
  if (rowData.O === 'Yes') {
    rowData.S = pinned.S ?? (rowData.N - rowData.Q) * 0.9985 * rowData.R
  } else {
    rowData.S = pinned.S ?? (rowData.N - rowData.Q) * rowData.R
  }
}

export const WORKSHEET_CONFIG = {
  reprocessorInput: {
    'Received (sections 1, 2 and 3)': {
      rowId: 1000,
      tonnage: calculateTonnage
    },
    'Reprocessed (section 4)': { rowId: 4000 },
    'Sent on (sections 5, 6 and 7)': { rowId: 5000 }
  },
  reprocessorOutput: {
    'Received (sections 1 and 2)': {
      rowId: 1000,
      tonnage: calculateTonnage
    },
    'Reprocessed (sections 3 and 4)': {
      rowId: 3000,
      tonnage: (r, pinned = {}) => {
        r.J = pinned.J ?? r.H * r.I
      }
    },
    'Sent on (sections 5 and 6)': { rowId: 5000 }
  },
  exporter: {
    'Exported (sections 1, 2 and 3)': {
      rowId: 1000,
      tonnage: calculateTonnage
    },
    'Sent on (sections 4 and 5)': { rowId: 4000 }
  },
  regOnlyReprocessor: {
    'Received (section 1)': {
      rowId: 1000,
      tonnage: (r, pinned = {}) => {
        r.K = pinned.K ?? r.H * r.J
      }
    },
    'Sent on (section 2)': { rowId: 5000 }
  },
  regOnlyExporter: {
    'Received (section 1)': {
      rowId: 1000,
      tonnage: (r, pinned = {}) => {
        r.Q = pinned.Q ?? r.N * r.P
      }
    },
    'Exported (sections 2 and 3)': { rowId: 2000 },
    'Sent on (section 4)': { rowId: 4000 }
  }
}

export const PROCESSING_TYPE_CONFIG = {
  exporter: {
    templateFile: 'resources/templates/exporter.template.xlsx',
    worksheets: [
      { name: 'Exported (sections 1, 2 and 3)', fn: generateExportedRow },
      { name: 'Sent on (sections 4 and 5)', fn: generateSentOnRow }
    ]
  },
  reprocessorOutput: {
    templateFile: 'resources/templates/reprocessor.output.template.xlsx',
    worksheets: [
      { name: 'Received (sections 1 and 2)', fn: generateReceivedRow },
      {
        name: 'Reprocessed (sections 3 and 4)',
        fn: generateOutputReprocessedRow
      },
      { name: 'Sent on (sections 5 and 6)', fn: generateOutputSentOnRow }
    ]
  },
  reprocessorInput: {
    templateFile: 'resources/templates/reprocessor.input.template.xlsx',
    worksheets: [
      {
        name: 'Received (sections 1, 2 and 3)',
        fn: generateInputReceivedRow
      },
      { name: 'Reprocessed (section 4)', fn: generateInputReprocessedRow },
      { name: 'Sent on (sections 5, 6 and 7)', fn: generateInputSentOnRow }
    ]
  },
  regOnlyExporter: {
    templateFile: 'resources/templates/exporter.reg.only.template.xlsx',
    worksheets: [
      { name: 'Received (section 1)', fn: generateRegOnlyReceivedRow },
      {
        name: 'Exported (sections 2 and 3)',
        fn: generateRegOnlyExportedRow
      },
      { name: 'Sent on (section 4)', fn: generateRegOnlySentOnRow }
    ]
  },
  regOnlyReprocessor: {
    templateFile: 'resources/templates/reprocessor.reg.only.template.xlsx',
    worksheets: [
      {
        name: 'Received (section 1)',
        fn: generateRegOnlyReprocessorReceivedRow
      },
      {
        name: 'Sent on (section 2)',
        fn: generateRegOnlyReprocessorSentOnRow
      }
    ]
  }
}

/**
 * The template a summary log for the given year is filled from. The 2027
 * templates add columns to the 2026 ones without moving any, so every
 * worksheet's row generator fills either.
 *
 * @param {string} templateFile - the processing type's 2026 template
 * @param {number} [year]
 * @param {string|null} [templateVersion] - an earlier published version of
 *   the year's template, e.g. 2027.02, which operators may still upload.
 *   Omitted, the year's latest.
 * @returns {string}
 */
export function templateFileFor(
  templateFile,
  year = 2026,
  templateVersion = null
) {
  if (!hasSummaryLogTemplate(year)) {
    throw new Error(`No summary log template for ${year}`)
  }
  if (templateVersion !== null) {
    if (!templateVersion.startsWith(`${year}.`)) {
      throw new Error(
        `Template version ${templateVersion} is not a ${year} version`
      )
    }
    if (!existsSync(`resources/templates/${templateVersion}`)) {
      throw new Error(`No summary log template version ${templateVersion}`)
    }
  }
  const folder = templateFolderFor(year, templateVersion)
  return folder === null
    ? templateFile
    : templateFile.replace(
        'resources/templates/',
        `resources/templates/${folder}/`
      )
}

/**
 * The folder under resources/templates/ holding the template for the year and
 * version, or null for 2026's, which sit at the top. A later year's folder
 * (2027) holds its latest version; move those files to a version folder
 * (2027.03) before replacing them, so operators' older logs stay covered.
 *
 * @param {number} year
 * @param {string|null} [templateVersion]
 * @returns {string|null}
 */
export function templateFolderFor(year, templateVersion = null) {
  if (year === 2026) {
    return null
  }
  return templateVersion ?? String(year)
}

/**
 * Whether the suite holds summary log templates for the year.
 *
 * @param {number} year
 */
export function hasSummaryLogTemplate(year) {
  const folder = templateFolderFor(year)
  return folder === null || existsSync(`resources/templates/${folder}`)
}
