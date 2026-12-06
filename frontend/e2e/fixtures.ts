import { expect, test as base } from '@playwright/test'

export const test = base.extend<{ guestSession: void }>({
  guestSession: [
    async ({ page }, use) => {
      await page.route('**/api/auth/refresh', async (route) => {
        await route.fulfill({ status: 401, json: { message: 'Refresh token is required' } })
      })

      await use()
    },
    { auto: true },
  ],
})

export { expect }
