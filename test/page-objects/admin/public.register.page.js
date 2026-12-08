import { AdminPage } from 'page-objects/admin/page'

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

  /** @param {number} year */
  async fetchCsvForYear(year) {
    return super.fetchCsv(
      `/public-register?year=${year}`,
      '#main-content form[method="POST"]'
    )
  }
}

export { PublicRegisterPage }
