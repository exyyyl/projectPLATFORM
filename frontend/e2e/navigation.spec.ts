import { expect, test } from './fixtures'

test.describe('Navigation', () => {
  test('redirects a guest from the dashboard to login', async ({ page }) => {
    await page.goto('/')

    await expect(page).toHaveURL('/login')
    await expect(page.getByRole('heading', { name: 'Вход в кабинет' })).toBeVisible()
  })

  test('shows 404 for unknown routes', async ({ page }) => {
    await page.goto('/nonexistent-page')

    await expect(page.getByText('404')).toBeVisible()
    await expect(page.getByText('Страница не найдена')).toBeVisible()
    await expect(page.getByRole('link', { name: 'На главную' })).toBeVisible()
  })

  test('navigates back from 404 to home', async ({ page }) => {
    await page.goto('/nonexistent-page')

    await page.getByRole('link', { name: 'На главную' }).click()

    await expect(page.getByRole('heading', { name: 'Вход в кабинет' })).toBeVisible()
  })
})
