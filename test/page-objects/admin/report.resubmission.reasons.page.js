import { AdminPage } from 'page-objects/admin/page'
import { parseCsvBody } from '../../support/csv.js'

class ReportResubmissionReasonsPage extends AdminPage {
  async getMainText() {
    return this.page.locator('#main-content').innerText()
  }

  /** The "View summary log" link beside the sentence naming the flagging upload. */
  flaggingSummaryLogLink() {
    return this.page
      .locator('#main-content p', { hasText: 'changed figures in this report' })
      .getByRole('link', { name: 'View summary log' })
  }

  /**
   * @param {string} caption - the section title, e.g. 'Waste received'
   * @returns {Promise<Record<string, string>[]>} one record per row, keyed by column
   */
  async getSectionRows(caption) {
    const table = this.page
      .locator('#main-content table')
      .filter({ has: this.page.locator('caption', { hasText: caption }) })
    await table.waitFor({ state: 'visible', timeout: 10000 })

    const columns = await table.locator('thead th').allInnerTexts()
    const rows = table.locator('tbody tr')
    const count = await rows.count()
    const data = []
    for (let i = 0; i < count; i++) {
      const cells = await rows.nth(i).locator('td').allInnerTexts()
      data.push(
        Object.fromEntries(columns.map((name, j) => [name, cells[j].trim()]))
      )
    }
    return data
  }

  /**
   * @returns {Promise<{ filename: string, rows: string[][] }>}
   */
  async downloadCsv() {
    const { failure, filename, body } = await this.download(
      this.page.getByRole('button', { name: 'Download CSV' })
    )
    if (failure) {
      throw new Error(`CSV download failed: ${failure}`)
    }
    return {
      filename,
      rows: parseCsvBody(body.toString('utf8').replace(/^\uFEFF/, ''))
    }
  }
}

export { ReportResubmissionReasonsPage }
