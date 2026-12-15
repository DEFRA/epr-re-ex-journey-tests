import { AdminPage } from 'page-objects/admin/page'

const DOWNLOAD_FORM = '#main-content form[method="POST"]'

class PublicRegisterPage extends AdminPage {
  open() {
    return super.open('/public-register')
  }

  get downloadPublicRegisterButton() {
    return this.page.getByRole('button', {
      name: 'Download public register',
      exact: true
    })
  }

  /** @returns {import('@playwright/test').Locator} */
  yearDropdown() {
    return this.page.getByLabel('Year', { exact: true })
  }

  /** @param {string} year */
  async showYear(year) {
    await this.yearDropdown().selectOption(year)
    await this.page
      .getByRole('button', { name: 'Show year', exact: true })
      .click()
  }

  async fetchCsv() {
    const action = await this.page.locator(DOWNLOAD_FORM).getAttribute('action')
    if (!action) {
      throw new Error('Download form has no action')
    }
    return super.fetchCsv(action, DOWNLOAD_FORM)
  }
}

export { PublicRegisterPage }
