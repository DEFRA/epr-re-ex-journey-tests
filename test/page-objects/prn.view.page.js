import { Page } from 'page-objects/page'

class PRNViewPage extends Page {
  open(orgId, registrationNumber, year, prnId) {
    return this.page.goto(
      `/organisations/${orgId}/registrations/${registrationNumber}/accreditations/${year}/packaging-recycling-notes/${prnId}/view`
    )
  }

  // The note view's heading is a size smaller than the action page's.
  heading() {
    return this.page.locator('main h1')
  }

  async detailsHeadingText() {
    return this.page.locator('main h2.govuk-heading-m').innerText()
  }

  /**
   * The note view's first table, from Status to Accreditation number, as
   * label and value pairs in page order.
   * @returns {Promise<Array<[string, string]>>}
   */
  async noteStatusTable() {
    return this.summaryListRows(1)
  }

  /**
   * The note view's second table, under the details heading.
   * @returns {Promise<Array<[string, string]>>}
   */
  async noteDetailsTable() {
    return this.summaryListRows(2)
  }

  /**
   * @param {number} position
   * @returns {Promise<Array<[string, string]>>}
   */
  async summaryListRows(position) {
    const rows = this.page.locator(
      `dl.govuk-summary-list:nth-of-type(${position}) > div.govuk-summary-list__row`
    )
    return Promise.all(
      (await rows.all()).map(async (row) => [
        await row.locator('.govuk-summary-list__key').innerText(),
        await row.locator('.govuk-summary-list__value').innerText()
      ])
    )
  }

  returnToPRNList() {
    return this.page.getByRole('link', {
      name: 'Return to PRN list',
      exact: true
    })
  }

  returnToPERNList() {
    return this.page.getByRole('link', {
      name: 'Return to PERN list',
      exact: true
    })
  }

  /**
   * The view page shows the number in the inset under the heading; the action
   * page still lists it as a details row. Null until the note is issued.
   *
   * @param {'PRN' | 'PERN'} noteType
   * @returns {Promise<string | null>}
   */
  async prnNumber(noteType) {
    const label = `${noteType} number: `
    const line = this.page.locator('.govuk-inset-text').getByText(label)

    if ((await line.count()) > 0) {
      return (await line.innerText()).replace(label, '')
    }

    const details = await this.prnDetails()
    return details[`${noteType} number`] || null
  }

  cancelPRNButton() {
    return this.page.getByRole('button', { name: /^Cancel (PRN|PERN)$/ })
  }

  deletePRNButton() {
    return this.page.locator('.govuk-button-group a.govuk-button')
  }

  // Name-matched rather than selected by class: the cookie-consent banner's
  // Accept/Reject buttons also render as a .govuk-button-group of plain
  // govuk-buttons, so a class-only locator is ambiguous once that banner is
  // showing.
  issuePRNButton() {
    return this.page.getByRole('button', { name: /^Issue (PRN|PERN)$/ })
  }

  async issueAndCheckDoubleClickPrevented() {
    await this.submitAndCheckDoubleClickPrevented(this.issuePRNButton())
  }

  /**
   * The issue button posts back to this page, so its form is what says it is
   * there.
   *
   * @returns {Promise<number>}
   */
  async formCount() {
    return this.page.locator('#main-content form').count()
  }
}

export { PRNViewPage }
