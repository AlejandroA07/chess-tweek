import { expect, test } from '@playwright/test'
import { stubApi } from './api'

// After a rebuild while a tab is open, the tab asks for page files the server no longer has.
test('a page whose file is gone says so and offers a reload', async ({ page }) => {
  await stubApi(page, 'connected')
  await page.route('**/assets/GamesDashboard-*.js', (route) => route.fulfill({ status: 404, body: '' }))
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()

  const header = page.getByRole('navigation', { name: 'Primary' })
  await header.getByRole('link', { name: 'Games', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'This page could not be opened' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reload' })).toBeEnabled()
  await expect(page.getByText('Opening the page…')).toHaveCount(0)

  // Another page still opens.
  await header.getByRole('link', { name: 'Puzzles', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Puzzles Dashboard', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'This page could not be opened' })).toHaveCount(0)
})
