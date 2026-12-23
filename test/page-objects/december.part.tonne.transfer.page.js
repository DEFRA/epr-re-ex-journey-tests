import { Page } from 'page-objects/page'

// The confirmation page, then Waste balance transfer complete, of the December part-tonne
// transfer (PAE-2385).
class DecemberPartTonneTransferPage extends Page {
  question() {
    return this.page.getByTestId('transfer-question')
  }

  async figuresAfterTransfer() {
    return this.page
      .getByTestId('figures-after-transfer')
      .getByRole('listitem')
      .allInnerTexts()
  }

  async confirmTransfer() {
    await this.page.getByRole('radio', { name: /^Yes, transfer/ }).check()
    await this.page.getByRole('button', { name: 'Continue' }).click()
  }

  transferCompleteHeading() {
    return this.page.getByRole('heading', {
      level: 1,
      name: 'Waste balance transfer complete'
    })
  }

  balancesAfterTransfer() {
    return this.page.getByTestId('balances-after-transfer')
  }

  returnToDashboard() {
    return this.page.getByRole('button', { name: 'Return to dashboard' })
  }
}

export { DecemberPartTonneTransferPage }
