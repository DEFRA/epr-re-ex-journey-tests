import { checkBodyText } from '../support/checks.js'
import { checkOnCheckPage } from '../support/summary-log-checks.js'
import {
  SummaryLogUploadActions,
  UPLOAD_YEAR
} from './summary-log-upload-actions.js'
import { CheckSummaryLogPage } from './check.summary.log.page.js'

class UploadSummaryLogPage extends SummaryLogUploadActions {
  async performUploadAndReturnToHomepage(filePath, year = UPLOAD_YEAR) {
    await this.uploadFile(filePath)
    await this.continue()

    await checkBodyText(this.page, 'Your summary log is being checked', 30)
    await checkOnCheckPage(this.page, year)

    await new CheckSummaryLogPage(this.page).uploadButton().click()

    await checkBodyText(this.page, 'Your waste records are being updated', 30)
    await this.checkUploaded(year)
    await this.returnToHomePageLink().click()
  }

  async getValidationErrors() {
    const rows = this.page.locator(
      '[data-testid="app-page-body"] table.govuk-table tbody tr'
    )
    const rowCount = await rows.count()
    const results = []

    for (let i = 0; i < rowCount; i++) {
      const values = await rows.nth(i).locator('td').allInnerTexts()

      // A record's first row carries the rowspanned Row ID + Section cells
      // (6 cells); its remaining cells render only the 4 per-cell columns.
      if (values.length === 6) {
        const [rowId, section, columnHeader, cell, dataEntered, errorMessage] =
          values
        results.push({
          rowId,
          section,
          columnHeader,
          cell,
          dataEntered,
          errorMessage
        })
        continue
      }

      const [columnHeader, cell, dataEntered, errorMessage] = values
      results.push({
        rowId: '',
        section: '',
        columnHeader,
        cell,
        dataEntered,
        errorMessage
      })
    }

    return results
  }

  async expandLoadsList() {
    // Excluded/non-balance-affecting loads render inside govuk-details
    // accordions, so their per-row reason text is only in innerText when open.
    // Force every accordion open (idempotent — avoids toggling closed any that
    // already default to open).
    await this.page.evaluate(() => {
      document.querySelectorAll('details.govuk-details').forEach((details) => {
        details.setAttribute('open', '')
      })
    })
  }

  async returnToSubmissionPage() {
    await this.page
      .locator('#main-content form > div.govuk-button-group > a')
      .click()
  }

  // The "Go to reports" button in the success page's "Further action needed"
  // section. A PAE-1648 addition, shown only when the upload contains
  // closed-period adjustments.
  goToReportsButton() {
    return this.page.getByRole('button', { name: 'Go to reports', exact: true })
  }

  // Found by its route, not its text: the copy is a placeholder until content
  // design agrees it.
  incompleteLoadsDownloadLink() {
    return this.page.locator(
      'a[href*="/incomplete-loads"][href$="/records.csv"]'
    )
  }
}

export { UploadSummaryLogPage }
