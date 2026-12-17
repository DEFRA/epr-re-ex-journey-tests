import { describe, it, before } from 'node:test'
import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import {
  firstDataRowCell,
  generateSpreadsheetData
} from './summarylogs-spreadsheet-data-generator.js'

const RECEIVED = 'Received (sections 1, 2 and 3)'
const FIRST_DATA_ROW = 4

const baseOptions = {
  wasteProcessingType: 'reprocessorInput',
  materialSuffix: 'PA',
  sheets: [0],
  silentLogging: true
}

/** The named worksheet of a workbook rendered with these options. */
async function renderSheet(options, worksheetName = RECEIVED) {
  const workbook = await render(options)
  const sheet = workbook.getWorksheet(worksheetName)
  assert.ok(sheet, `no worksheet named ${worksheetName}`)
  return sheet
}

async function render(options) {
  const file = await generateSpreadsheetData({ ...baseOptions, ...options })
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(file)
  return workbook
}

/** The value a cell holds, unwrapping ExcelJS's formula objects. */
function valueOf(cell) {
  const value = cell.value
  if (value && typeof value === 'object' && 'result' in value) {
    return value.result
  }
  return value
}

/** Column letter of the field carrying `marker` in the sheet's marker row. */
function columnOf(sheet, marker) {
  let letter = null
  sheet.getRow(1).eachCell((cell, column) => {
    if (String(cell.value) === marker) {
      letter = sheet.getColumn(column).letter
    }
  })
  assert.ok(letter, `no column marked ${marker}`)
  return letter
}

function field(sheet, marker, row) {
  return valueOf(sheet.getCell(`${columnOf(sheet, marker)}${row}`))
}

/** Every filled cell of the sheet's data rows, as `<address>=<value>`. */
function cellsOf(sheet) {
  const cells = []
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber < FIRST_DATA_ROW) {
      return
    }
    row.eachCell((cell) => {
      cells.push(`${cell.address}=${JSON.stringify(valueOf(cell))}`)
    })
  })
  return cells
}

function rowIds(sheet, count) {
  return Array.from({ length: count }, (_, i) =>
    valueOf(sheet.getCell(`B${FIRST_DATA_ROW + i}`))
  )
}

describe('summary log spreadsheet generator', () => {
  describe('given a row list', () => {
    let sheet

    before(async () => {
      sheet = await renderSheet({
        rows: {
          [RECEIVED]: [
            {
              rowId: 1000,
              fields: { GROSS_WEIGHT: 200, TARE_WEIGHT: 20, PALLET_WEIGHT: 10 }
            },
            { rowId: 1001 },
            { rowId: 1002, fields: { EWC_CODE: '' } },
            {
              rowId: 1003,
              fields: { DATE_RECEIVED_FOR_REPROCESSING: 'not a date' }
            },
            { rowId: 1004, fields: { NET_WEIGHT: 12.5 } }
          ]
        }
      })
    })

    it('renders exactly the planned rows, in order, from the first data row', () => {
      assert.deepEqual(rowIds(sheet, 6), [
        '1000',
        '1001',
        '1002',
        '1003',
        '1004',
        null
      ])
    })

    it('pins a field named by its template marker', () => {
      assert.equal(field(sheet, 'GROSS_WEIGHT', 4), 200)
      assert.equal(field(sheet, 'TARE_WEIGHT', 4), 20)
      assert.equal(field(sheet, 'PALLET_WEIGHT', 4), 10)
    })

    it('derives net weight from the pinned weights', () => {
      assert.equal(field(sheet, 'NET_WEIGHT', 4), 170)
    })

    it('fills the fields a row leaves unplanned', () => {
      assert.ok(field(sheet, 'EWC_CODE', 5))
      assert.ok(field(sheet, 'GROSS_WEIGHT', 5) > 0)
    })

    it('blanks a required field, for FIELD_REQUIRED', () => {
      // The parser counts an empty string as an empty cell, alongside a cell
      // holding nothing at all (its isCellEmpty).
      assert.equal(field(sheet, 'EWC_CODE', 6), '')
    })

    it('writes a bad date as the literal text it was given, for INVALID_DATE', () => {
      assert.equal(
        field(sheet, 'DATE_RECEIVED_FOR_REPROCESSING', 7),
        'not a date'
      )
    })

    it('lets a pinned field outrank the value derived for it', () => {
      assert.equal(field(sheet, 'NET_WEIGHT', 8), 12.5)
    })

    it('derives the tonnage from the pinned field, not the value it replaced', () => {
      const bailingWire = field(sheet, 'BAILING_WIRE_PROTOCOL', 8)
      const nonTarget = field(sheet, 'WEIGHT_OF_NON_TARGET_MATERIALS', 8)
      const proportion = field(sheet, 'RECYCLABLE_PROPORTION_PERCENTAGE', 8)
      const lossAllowance = bailingWire === 'Yes' ? 0.9985 : 1

      assert.equal(
        field(sheet, 'TONNAGE_RECEIVED_FOR_RECYCLING', 8),
        (12.5 - nonTarget) * lossAllowance * proportion
      )
    })
  })

  it('restates a row id the plan repeats, so a later upload amends it', async () => {
    const sheet = await renderSheet({
      rows: {
        [RECEIVED]: [
          {
            rowId: 1001,
            fields: { WERE_PRN_OR_PERN_ISSUED_ON_THIS_WASTE: 'Yes' }
          },
          { rowId: 1003 }
        ]
      }
    })

    assert.deepEqual(rowIds(sheet, 2), ['1001', '1003'])
    assert.equal(
      field(sheet, 'WERE_PRN_OR_PERN_ISSUED_ON_THIS_WASTE', 4),
      'Yes'
    )
  })

  describe('given a seeded plan, rendered twice', () => {
    // What an amendment needs: the service reads any changed field as an
    // adjustment, so a restated row has to come back identical but for the
    // field the plan changed.
    const plan = (prnIssued) => ({
      rows: {
        [RECEIVED]: [
          {
            rowId: 1000,
            seed: 7,
            fields: {
              DATE_RECEIVED_FOR_REPROCESSING: '03/03/2026',
              WERE_PRN_OR_PERN_ISSUED_ON_THIS_WASTE: prnIssued
            }
          },
          {
            rowId: 1001,
            seed: 8,
            fields: { DATE_RECEIVED_FOR_REPROCESSING: '04/03/2026' }
          }
        ]
      }
    })

    let firstRender
    let secondRender

    before(async () => {
      firstRender = cellsOf(await renderSheet(plan('No')))
      secondRender = cellsOf(await renderSheet(plan('Yes')))
    })

    it('changes only the field the plan changed', () => {
      assert.equal(firstRender.length, secondRender.length)
      assert.ok(firstRender.length > 40, 'too few cells for this to mean much')

      const changed = firstRender
        .filter((cell, i) => cell !== secondRender[i])
        .map((cell) => cell.split('=')[0])

      assert.deepEqual(changed, ['J4'])
    })
  })

  it('rejects a field the template does not carry', async () => {
    await assert.rejects(
      render({
        rows: { [RECEIVED]: [{ rowId: 1000, fields: { NOT_A_FIELD: 1 } }] }
      }),
      /NOT_A_FIELD/
    )
  })

  it('derives the tonnage of another stream from its pinned field', async () => {
    const sheet = await renderSheet(
      {
        wasteProcessingType: 'reprocessorOutput',
        sheets: [1],
        rows: {
          'Reprocessed (sections 3 and 4)': [
            { rowId: 3000, fields: { PRODUCT_TONNAGE: 40 } }
          ]
        }
      },
      'Reprocessed (sections 3 and 4)'
    )

    assert.equal(
      field(sheet, 'PRODUCT_UK_PACKAGING_WEIGHT_PROPORTION', 4),
      40 * field(sheet, 'UK_PACKAGING_WEIGHT_PERCENTAGE', 4)
    )
  })

  it('rejects a worksheet this render leaves out', async () => {
    await assert.rejects(
      render({
        sheets: [0],
        rows: { 'Sent on (sections 5, 6 and 7)': [{ rowId: 5000 }] }
      }),
      /Sent on \(sections 5, 6 and 7\)/
    )
  })

  it('rejects a worksheet this workbook would never render', async () => {
    await assert.rejects(
      render({ rows: { 'Received (sections 1 and 2)': [{ rowId: 1000 }] } }),
      /Received \(sections 1 and 2\)/
    )
  })

  it('misplaces a metadata marker when the workbook is to be unreadable', async () => {
    const cover = await renderSheet(
      { unreadable: true, rows: { [RECEIVED]: [] } },
      'Cover'
    )

    const markers = []
    cover.getRow(1).eachCell((cell) => {
      if (String(cell.value).startsWith('__EPR_META_')) {
        markers.push(String(cell.value))
      }
    })

    assert.equal(markers.length, 2)
    assert.equal(markers[0], markers[1])
  })

  describe('given a year', () => {
    it('fills the 2026 template by default', async () => {
      const cover = await renderSheet({ numberOfRows: 1 }, 'Cover')

      assert.equal(valueOf(cover.getCell('F2')), 5.1)
    })

    it('fills the 2027 template, keeping the 2026 columns where they were', async () => {
      const workbook = await render({ numberOfRows: 1, year: 2027 })
      const cover = workbook.getWorksheet('Cover')
      const sheet = workbook.getWorksheet(RECEIVED)
      assert.ok(cover && sheet)

      assert.equal(valueOf(cover.getCell('F2')), 2027.03)
      assert.equal(columnOf(sheet, 'DWT_SUPPLY_ID'), 'AM')
      assert.equal(valueOf(sheet.getCell('B4')), '1000')
      assert.ok(field(sheet, 'EWC_CODE', 4))
    })

    it('fills an earlier template version of the year when asked', async () => {
      const workbook = await render({
        numberOfRows: 1,
        year: 2027,
        templateVersion: '2027.02'
      })
      const cover = workbook.getWorksheet('Cover')
      const sheet = workbook.getWorksheet(RECEIVED)
      assert.ok(cover && sheet)

      assert.equal(valueOf(cover.getCell('F2')), 2027.02)
      assert.equal(valueOf(sheet.getCell('B4')), '1000')
    })

    it('writes each template version to its own file', async () => {
      const options = {
        ...baseOptions,
        numberOfRows: 1,
        regNumber: 'R1',
        accNumber: 'A1',
        year: 2027
      }

      const latest = await generateSpreadsheetData(options)
      const earlier = await generateSpreadsheetData({
        ...options,
        templateVersion: '2027.02'
      })

      assert.notEqual(latest, earlier)
    })

    it('rejects a template version it does not hold', async () => {
      await assert.rejects(
        render({ numberOfRows: 1, year: 2027, templateVersion: '2027.01' }),
        /No summary log template version 2027.01/
      )
    })

    it('rejects a template version from another year', async () => {
      await assert.rejects(
        render({ numberOfRows: 1, year: 2026, templateVersion: '2027.02' }),
        /Template version 2027.02 is not a 2026 version/
      )
    })

    it('fills the 2027 exporter template, whose row ID formula is shared across two columns', async () => {
      const sheet = await renderSheet(
        {
          wasteProcessingType: 'exporter',
          materialSuffix: 'WO',
          sheets: null,
          numberOfRows: 1,
          year: 2027
        },
        'Exported (sections 1, 2 and 3)'
      )

      assert.equal(valueOf(sheet.getCell('B4')), '1000')
    })

    it('names the first data row cell of a field in a generated workbook', async () => {
      const path = await generateSpreadsheetData({
        ...baseOptions,
        wasteProcessingType: 'exporter',
        materialSuffix: 'WO',
        sheets: null,
        numberOfRows: 1,
        year: 2027
      })

      assert.equal(
        await firstDataRowCell(
          path,
          'Exported (sections 1, 2 and 3)',
          'DATE_OF_EXPORT'
        ),
        'U4'
      )
    })

    it('writes each year to its own file', async () => {
      const options = {
        ...baseOptions,
        numberOfRows: 1,
        regNumber: 'R1',
        accNumber: 'A1'
      }

      const thisYears = await generateSpreadsheetData(options)
      const nextYears = await generateSpreadsheetData({
        ...options,
        year: 2027
      })

      assert.notEqual(thisYears, nextYears)
    })

    it('rejects a year it holds no template for', async () => {
      await assert.rejects(
        render({ numberOfRows: 1, year: 2028 }),
        /No summary log template for 2028/
      )
    })
  })

  describe('given no row list', () => {
    it('invents the requested number of rows, numbered from the sheet base', async () => {
      const sheet = await renderSheet({ numberOfRows: 3 })

      assert.deepEqual(rowIds(sheet, 4), ['1000', '1001', '1002', null])
      assert.ok(field(sheet, 'EWC_CODE', 4))
    })

    it('honours a row offset', async () => {
      const sheet = await renderSheet({ numberOfRows: 2, rowOffset: 2 })

      assert.equal(valueOf(sheet.getCell('B6')), '1002')
      assert.equal(valueOf(sheet.getCell('B7')), '1003')
    })
  })
})
