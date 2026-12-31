import ExcelJS from 'exceljs'

import {
  FIRST_DATA_ROW,
  fieldColumns
} from '~/test/support/spreadsheet/summarylogs-spreadsheet-data-generator.js'
import {
  PROCESSING_TYPE_CONFIG,
  templateFileFor
} from '~/test/support/spreadsheet/spreadsheet-config.js'

export const EXPORTED = 'Exported (sections 1, 2 and 3)'

/**
 * An accredited exporter's first Exported row as the template leaves it, so a
 * linked row keeps the formulas and placeholders that fill it in from the
 * previous year's row.
 *
 * @param {number} year
 * @returns {Promise<Record<string, string>>}
 */
export const untouchedTemplateRow = async (year) => {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(
    templateFileFor(PROCESSING_TYPE_CONFIG.exporter.templateFile, year)
  )
  const sheet = workbook.getWorksheet(EXPORTED)
  if (!sheet) {
    throw new Error(`No worksheet named '${EXPORTED}' in the ${year} template`)
  }
  return Object.fromEntries(
    Object.entries(fieldColumns(sheet))
      .filter(([marker]) => marker !== 'ROW_ID')
      .map(([marker, column]) => {
        const { value } = sheet.getCell(`${column}${FIRST_DATA_ROW}`)
        return [marker, typeof value === 'string' ? value : '']
      })
  )
}
