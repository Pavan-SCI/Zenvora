import { expect, test } from '@playwright/test'

test('loads all tours and images without overflow or runtime errors', async ({ page }, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'A little island. A world of wonder.' })).toBeVisible()
  await expect(page.locator('.tour-card')).toHaveCount(3)
  await expect(page.locator('body')).not.toContainText('Our fleet')
  const height = await page.evaluate(() => document.documentElement.scrollHeight)
  for (let y = 0; y < height; y += 600) {
    await page.evaluate(scrollY => window.scrollTo(0, scrollY), y)
    await page.waitForTimeout(80)
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await page.waitForTimeout(800)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  const missingImages = await page.locator('img').evaluateAll(images => images.filter(image => !image.complete || image.naturalWidth === 0).map(image => image.src))
  expect(missingImages).toEqual([])
  expect(errors).toEqual([])
  const pause = page.getByRole('button', { name: 'Pause motion', exact: true })
  if (await pause.isVisible()) await pause.click()
  await page.screenshot({ path: `test-results/${testInfo.project.name}.png`, fullPage: true })
})

test('filters experiences and resets the destination filter', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Hills & adventure', exact: true }).click()
  await expect(page.locator('.tour-card')).toHaveCount(1)
  await expect(page.locator('.tour-card h3')).toHaveText('A little escape to Ella')
  await page.getByRole('button', { name: 'All experiences', exact: true }).click()
  await expect(page.locator('.tour-card')).toHaveCount(3)
  await page.getByRole('combobox', { name: 'Choose a destination' }).selectOption('bentota')
  await page.getByRole('button', { name: 'Let’s explore' }).click()
  await expect(page.locator('.tour-card')).toHaveCount(1)
  await expect(page.locator('.tour-card h3')).toHaveText('Into the mangroves')
  await page.getByRole('button', { name: 'Show all' }).click()
  await expect(page.locator('.tour-card')).toHaveCount(3)
})

test('Kandy options update price, inclusions and the WhatsApp enquiry', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'View details for The heart of Kandy' }).click()
  const details = page.locator('.tour-page')
  await expect(details).toBeVisible()
  await expect(details.locator('.detail-price')).toContainText('$24')
  await details.getByRole('combobox', { name: 'Tour option or pickup city' }).selectOption('kandy-inclusive')
  await expect(details.locator('.detail-price')).toContainText('$65')
  await expect(details.locator('.inclusions-grid')).toContainText('Lunch at Oak Ray Restaurant')
  const day = new Date()
  day.setDate(day.getDate() + 7)
  const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
  await details.getByLabel('Tour date', { exact: true }).fill(date)
  await details.getByRole('combobox', { name: 'Tour travellers' }).selectOption('3')
  const href = await details.getByRole('link', { name: 'Book via WhatsApp' }).getAttribute('href')
  const link = new URL(href!)
  expect(link.origin + link.pathname).toBe('https://wa.me/94714628954')
  const text = link.searchParams.get('text')!
  expect(text).toContain('Kandy: Temples, Tea & Timeless Traditions')
  expect(text).toContain('Tickets, lunch & dance show')
  expect(text).toContain('Guests: 3')
  expect(text).not.toContain('Flexible — to discuss')
  await expect(page).toHaveURL(/\/tours\/kandy$/)
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden')
  await page.goBack()
  await expect(page.locator('.tour-card')).toHaveCount(3)
  await page.goForward()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Kandy: Temples, Tea & Timeless Traditions')
  await expect(page.getByRole('combobox', { name: 'Tour option or pickup city' })).toHaveValue('kandy-inclusive')
})

test('Ella city prices and request-a-quote option work', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'View details for A little escape to Ella' }).click()
  const details = page.locator('.tour-page')
  await expect(details.locator('.detail-price')).toContainText('$106')
  await details.getByRole('combobox', { name: 'Tour option or pickup city' }).selectOption('ella-kalutara')
  await expect(details.locator('.detail-price')).toContainText('$114')
  await details.getByRole('combobox', { name: 'Tour option or pickup city' }).selectOption('ella-colombo')
  await expect(details.locator('.detail-price')).toContainText('Your personal quote.')
  const link = new URL((await details.getByRole('link', { name: 'Book via WhatsApp' }).getAttribute('href'))!)
  expect(link.searchParams.get('text')).toContain('Pickup from Colombo')
  await expect(page).toHaveURL(/\/tours\/ella$/)
  await details.locator('.tour-back-link').click()
  await expect(page).toHaveURL(/\/#experiences$/)
  await expect(page.locator('.tour-card')).toHaveCount(3)
})

test('inquiry form preserves options, guest count and notes without submitting a booking', async ({ page }) => {
  await page.goto('/')
  const form = page.locator('.booking-form-card form')
  await form.getByLabel('Your name').fill('Alex')
  await form.getByLabel('Which experience is calling?').selectOption('bentota')
  await form.getByLabel('Pickup / experience option').selectOption('river-kalutara')
  await form.getByRole('combobox', { name: 'Travellers', exact: true }).selectOption('4')
  await form.getByLabel('Anything else?').fill('Hotel pickup please. We love birdwatching.')
  const link = new URL((await form.locator('a[target="_blank"]').getAttribute('href'))!)
  expect(link.searchParams.get('text')).toContain('Name: Alex')
  expect(link.searchParams.get('text')).toContain('Departing from Kalutara')
  expect(link.searchParams.get('text')).toContain('Guests: 4')
  expect(link.searchParams.get('text')).toContain('We love birdwatching.')
  expect(link.searchParams.get('text')).toContain('Flexible — to discuss')
  await page.getByRole('link', { name: 'View details for Into the mangroves' }).click()
  const details = page.locator('.tour-page')
  await expect(details.getByRole('combobox', { name: 'Tour option or pickup city' })).toHaveValue('river-kalutara')
  await expect(details.getByRole('combobox', { name: 'Tour travellers' })).toHaveValue('4')
})

test('FAQ and mobile navigation are keyboard accessible', async ({ page }, testInfo) => {
  await page.goto('/')
  const faq = page.getByRole('button', { name: 'Can I customise my day?' })
  await faq.click()
  await expect(faq).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('region', { name: 'Can I customise my day?' })).toBeVisible()
  await faq.click()
  await expect(faq).toHaveAttribute('aria-expanded', 'false')
  if (testInfo.project.name === 'mobile-375') {
    await page.getByRole('button', { name: 'Open menu' }).click()
    await expect(page.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true')
    await page.locator('#mobile-navigation').getByRole('link', { name: 'Our story' }).click()
    await expect(page.getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false')
  }
})


test('tour links open dedicated pages that work on direct load and refresh', async ({ page }, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  for (const tour of [
    { id: 'kandy', name: 'Kandy: Temples, Tea & Timeless Traditions' },
    { id: 'ella', name: 'Ella: A Little Escape to the Hills' },
    { id: 'bentota', name: 'Bentota: A Slower Kind of River Safari' },
  ]) {
    await page.goto(`/tours/${tour.id}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(tour.name)
    await expect(page).toHaveTitle(`${tour.name} | Zenvora`)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('.tour-page-photo img')).toBeVisible()
    expect(await page.locator('.tour-page-photo img').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp(`/tours/${tour.id}$`))
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(tour.name)
    await page.getByRole('navigation', { name: 'Tour sections' }).getByRole('link', { name: 'Itinerary', exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`/tours/${tour.id}#tour-itinerary$`))
    await expect(page.getByRole('heading', { name: 'The journey unfolds' })).toBeVisible()
    await page.locator('.tour-page .tour-back-link').click()
    await expect(page).toHaveURL(/\/#experiences$/)
    await expect(page.locator('.tour-card')).toHaveCount(3)
  }
  expect(errors).toEqual([])
  await page.goto('/tours/kandy')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Kandy: Temples, Tea & Timeless Traditions')
  await expect(page.locator('.tour-page-heading')).toHaveCSS('opacity', '1')
  await page.evaluate(() => document.fonts.ready)
  const fullHeight = await page.evaluate(() => document.documentElement.scrollHeight)
  for (let y = 0; y < fullHeight; y += 600) {
    await page.evaluate(scrollY => window.scrollTo({ top: scrollY, behavior: 'instant' }), y)
    await page.waitForTimeout(70)
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await page.waitForTimeout(500)
  await page.screenshot({ path: `test-results/${testInfo.project.name}-tour-page.png`, fullPage: true })
})

test('tour image, heading and view-tour links lead to the same dedicated URL', async ({ page }) => {
  await page.goto('/')
  const cards = page.locator('.tour-card')
  for (const [index, id] of ['kandy', 'ella', 'bentota'].entries()) {
    const links = cards.nth(index).getByRole('link')
    await expect(links).toHaveCount(3)
    for (const link of await links.all()) await expect(link).toHaveAttribute('href', `/tours/${id}`)
  }
  await cards.nth(0).locator('.tour-image-button').click()
  await expect(page).toHaveURL(/\/tours\/kandy$/)
  await page.locator('.related-tours').getByRole('link', { name: 'View details for A little escape to Ella' }).click()
  await expect(page).toHaveURL(/\/tours\/ella$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ella: A Little Escape to the Hills')
  await page.locator('.footer-links').getByRole('link', { name: 'Our story', exact: true }).click()
  await expect(page).toHaveURL(/\/#our-story$/)
  await expect(page.locator('#our-story')).toBeInViewport()
})

test('unknown tour links show a useful page and a way back to the experiences', async ({ page }) => {
  await page.goto('/tours/unknown-tour')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow')
  await page.getByRole('link', { name: 'Explore our experiences' }).click()
  await expect(page).toHaveURL(/\/#experiences$/)
  await expect(page.locator('.tour-card')).toHaveCount(3)
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'index, follow')
})


test('a shared itinerary URL scrolls to its section after a fresh page load', async ({ page }) => {
  await page.goto('/tours/kandy#tour-itinerary')
  await expect(page.getByRole('heading', { name: 'The journey unfolds' })).toBeInViewport()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'The journey unfolds' })).toBeInViewport()
})
