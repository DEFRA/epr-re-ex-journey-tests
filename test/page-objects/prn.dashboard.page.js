import { Page } from 'page-objects/page'

class PRNDashboardPage extends Page {
  // The row's action anchor, so a journey can read what the row offers before
  // it follows it. The action a row offers depends on what the session may do,
  // so both the text and the target are worth asserting.
  awaitingLink(index, tableIndex = 1) {
    return this.page.locator(
      `#awaiting-action table.govuk-table:nth-of-type(${tableIndex}) tr:nth-child(${index}) a.govuk-link`
    )
  }

  async selectAwaitingLink(index, tableIndex = 1) {
    await this.awaitingLink(index, tableIndex).click()
  }

  async selectIssuedLink(index) {
    await this.page
      .locator(
        '#issued table.govuk-table tr:nth-child(' + index + ') a.govuk-link'
      )
      .click()
  }

  async selectCancelledLink(index) {
    await this.page
      .locator(
        '#cancelled table.govuk-table tr:nth-child(' + index + ') a.govuk-link'
      )
      .click()
  }

  // The GOV.UK tabs component only assigns role="tab" once its JS enhances
  // the plain anchors on load, so getByRole here waits on the enhancement
  // rather than racing it the way a plain text/XPath match would.
  issuedTab() {
    return this.page.getByRole('tab', { name: 'Issued', exact: true })
  }

  cancelledTab() {
    return this.page.getByRole('tab', { name: 'Cancelled', exact: true })
  }

  // Index changes depending on whether PRN cancellation / PRN awaiting authorisation exists
  async getTableHeading(index = 1) {
    return this.page
      .locator(`#awaiting-action > h2.govuk-heading-m:nth-of-type(${index})`)
      .innerText()
  }

  async getCancelledRow(rowIndex) {
    return this.getTableRow('#cancelled', rowIndex)
  }

  async getTableRow(tableId, rowIndex) {
    return this.readGovukTableRow(`${tableId} table.govuk-table`, rowIndex)
  }

  async getIssuedRow(rowIndex) {
    return this.getTableRow('#issued', rowIndex)
  }

  awaitingActionTab() {
    return this.page.getByRole('tab', { name: 'Awaiting action', exact: true })
  }

  // Depending on whether PRN cancellation / PRN awaiting authorisation exists, the table index might change / shift accordingly
  async getAwaitingRow(rowIndex, tableIndex = 1) {
    return this.readGovukTableRow(
      `#awaiting-action table.govuk-table:nth-of-type(${tableIndex})`,
      rowIndex
    )
  }

  async cancelHintText() {
    return this.page.locator('#main-content div.govuk-inset-text').innerText()
  }

  async selectPrnHeadingText() {
    return this.page
      .getByRole('heading', { level: 2, name: /^Select a (PRN|PERN)$/ })
      .innerText()
  }

  async getNoPrnMessage() {
    return this.page.locator('#awaiting-action > p').innerText()
  }

  async getNoIssuedPrnMessage() {
    return this.page.locator('#issued > p').innerText()
  }

  async getNoCreatedPrnMessage() {
    return this.page
      .getByText(/^You have not created any (PRNs|PERNs)\.$/)
      .innerText()
  }

  wasteBalancePanel() {
    return this.page.getByTestId('december-balance-panel')
  }

  totalWasteBalance() {
    return this.page.getByTestId('total-waste-balance')
  }

  createAPrnButton() {
    return this.page.locator(
      '#main-content div.epr-heading-with-action > a[data-module="govuk-button"]'
    )
  }
}

export { PRNDashboardPage }
