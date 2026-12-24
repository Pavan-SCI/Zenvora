import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function scrollToEntry(page: Page, id: string, viewportFraction: number) {
  await page.locator(`#${id}`).evaluate((section, fraction) => {
    const top = section.getBoundingClientRect().top + window.scrollY
    window.scrollTo({ top: top - window.innerHeight * fraction, behavior: 'instant' })
  }, viewportFraction)
}

test('actual homepage sections visibly transform as scrolling enters and leaves them', async ({ page }, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: 'A little island. A world of wonder.' })).toBeVisible()
  await expect(page.locator('.hero-title-line').first()).toHaveCSS('transform', 'none')
  await expect(page.locator('.island-film')).toHaveCount(0)
  await page.screenshot({ path: `test-results/${testInfo.project.name}-cinematic-hero.png` })
  if (testInfo.project.name === 'mobile-375') await page.setViewportSize({ width: 375, height: 667 })

  const hero = await page.locator('#home').boundingBox()
  const first = await page.locator('#experiences').boundingBox()
  expect(Math.abs(first!.y - (hero!.y + hero!.height))).toBeLessThan(25)

  for (const id of ['experiences', 'why-zenvora', 'our-story', 'plan-your-trip', 'faqs']) {
    const surface = page.locator(`[data-scroll-surface="${id}"]`)
    await scrollToEntry(page, id, 0.88)
    await expect(surface).not.toHaveCSS('transform', 'none')
    await scrollToEntry(page, id, 0.1)
    await expect(surface).toHaveCSS('transform', 'none')
    const heading = surface.locator('h2.text-reveal').first()
    await heading.scrollIntoViewIfNeeded()
    await expect(heading.locator('.text-reveal-word').first()).toHaveCSS('transform', 'none')
    await page.screenshot({ path: `test-results/${testInfo.project.name}-section-${id}.png` })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  }
  await scrollToEntry(page, 'why-zenvora', 0.9)
  await expect(page.locator('[data-scroll-surface="why-zenvora"]')).not.toHaveCSS('transform', 'none')
  expect(errors).toEqual([])
})

test('card images, story photo and quote words reveal in sequence within real content', async ({ page }) => {
  await page.goto('/')
  const firstCard = page.locator('.tour-card').first()
  await firstCard.scrollIntoViewIfNeeded()
  await expect(firstCard).toHaveCSS('opacity', '1')
  await expect(firstCard.locator('[data-image-reveal="card"]')).toHaveCSS('clip-path', 'inset(0%)')
  await expect(firstCard.locator('.tour-card-content > p')).toHaveCSS('opacity', '1')
  const photo = page.locator('#our-story .image-reveal')
  await photo.scrollIntoViewIfNeeded()
  await expect(photo.locator('[data-image-reveal="wipe"]')).toHaveCSS('clip-path', 'inset(0%)')
  const quote = page.locator('.scroll-quote-section')
  await quote.evaluate(section => {
    const top = section.getBoundingClientRect().top + window.scrollY
    window.scrollTo({ top: top - window.innerHeight * 0.9, behavior: 'instant' })
  })
  await expect(quote.locator('.scroll-quote-word').last()).not.toHaveCSS('transform', 'none')
  await quote.evaluate(section => {
    const top = section.getBoundingClientRect().top + window.scrollY
    window.scrollTo({ top: top - window.innerHeight * 0.2, behavior: 'instant' })
  })
  await expect(quote.locator('.scroll-quote-word').last()).toHaveCSS('transform', 'none')
})

test('pausing motion exposes all content and keeps the tour links usable', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Pause motion', exact: true }).click()
  await expect(page.locator('.app-shell')).toHaveAttribute('data-motion', 'reduced')
  await expect(page.locator('.hero-scroll-orbit > svg')).toHaveCSS('animation-name', 'none')
  for (const surface of await page.locator('[data-scroll-surface]').all()) {
    await expect(surface).toHaveCSS('transform', 'none')
    await expect(surface).toHaveCSS('clip-path', 'none')
  }
  await expect(page.locator('.scroll-quote-word').last()).toHaveCSS('transform', 'none')
  await page.getByRole('link', { name: 'View details for The heart of Kandy' }).click()
  await expect(page).toHaveURL(/\/tours\/kandy$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Kandy: Temples, Tea & Timeless Traditions')
})

test('device reduced-motion preference presents the full page without masks or transforms', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.locator('.app-shell')).toHaveAttribute('data-motion', 'reduced')
  await expect(page.getByRole('button', { name: 'Motion reduced by your device settings' })).toBeDisabled()
  await expect(page.locator('.hero-title-line').first()).toHaveCSS('transform', 'none')
  await expect(page.locator('.text-reveal-word').last()).toHaveCSS('transform', 'none')
  await page.getByRole('link', { name: 'Find your experience', exact: true }).click()
  await expect(page.locator('#experiences')).toBeInViewport()
  await expect(page.locator('.tour-card')).toHaveCount(3)
  await expect(page.locator('[data-image-reveal="card"]').first()).toHaveCSS('clip-path', 'none')
})

test('hero fonts load locally even when external font services are unavailable', async ({ page }) => {
  const externalFontRequests: string[] = []
  const localFontRequests: string[] = []
  page.on('request', request => {
    const url = request.url()
    if (/fonts\.(googleapis|gstatic)\.com/.test(url)) externalFontRequests.push(url)
    if (url.includes('/fonts/') && url.endsWith('.woff2')) localFontRequests.push(url)
  })
  await page.route('**/fonts.googleapis.com/**', route => route.abort())
  await page.route('**/fonts.gstatic.com/**', route => route.abort())
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
  const loaded = await page.evaluate(() => Array.from(document.fonts).filter(font => font.status === 'loaded').map(font => font.family.replaceAll('"', '')))
  expect(loaded).toContain('Manrope')
  expect(loaded).toContain('Playfair Display')
  expect(localFontRequests.length).toBeGreaterThan(0)
  expect(externalFontRequests).toEqual([])
  await expect(page.getByRole('link', { name: 'Find your experience', exact: true })).toBeVisible()
})
