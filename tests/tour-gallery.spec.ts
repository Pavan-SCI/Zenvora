import { expect, test } from '@playwright/test'

test('tour photos sit below the title and above the category, with an accessible full-image viewer', async ({ page }, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  for (const tour of [
    { id: 'kandy', category: 'Culture & heritage' },
    { id: 'ella', category: 'Hills & adventure' },
    { id: 'bentota', category: 'Nature & wildlife' },
  ]) {
    await page.goto(`/tours/${tour.id}`)
    const gallery = page.locator('.tour-gallery')
    const mainPhoto = gallery.locator('.tour-page-photo')
    const mainImage = mainPhoto.locator('img')
    const category = page.locator('.tour-page-category')
    await expect(page.locator('.tour-page-heading')).toHaveCSS('opacity', '1')
    await expect(category).toHaveText(tour.category)
    const titleBox = await page.getByRole('heading', { level: 1 }).boundingBox()
    const photoBox = await mainPhoto.boundingBox()
    const galleryBox = await gallery.boundingBox()
    const categoryBox = await category.boundingBox()
    expect(photoBox!.y).toBeGreaterThan(titleBox!.y + titleBox!.height)
    expect(categoryBox!.y).toBeGreaterThan(galleryBox!.y + galleryBox!.height)
    await expect(gallery.getByRole('button', { name: /^Show photo/ })).toHaveCount(2)
    await expect.poll(() => gallery.locator('.tour-gallery-thumbnails img').evaluateAll(images => images.every(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0))).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.screenshot({ path: `test-results/${testInfo.project.name}-${tour.id}-gallery.png` })

    const firstSource = await mainImage.getAttribute('src')
    const secondThumbnail = gallery.getByRole('button', { name: /^Show photo 2:/ })
    await secondThumbnail.click()
    await expect(secondThumbnail).toHaveAttribute('aria-pressed', 'true')
    await expect(mainImage).not.toHaveAttribute('src', firstSource!)
    const secondSource = await mainImage.getAttribute('src')
    await mainPhoto.click()
    const viewer = page.getByRole('dialog')
    await expect(viewer).toBeVisible()
    await expect(viewer.getByRole('img')).toHaveAttribute('src', secondSource!)
    await expect(viewer.getByRole('img')).toHaveCSS('object-fit', 'contain')
    await expect(page.getByRole('button', { name: 'Close photo gallery' })).toBeFocused()
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden')
    await page.keyboard.press('ArrowRight')
    await expect(viewer.getByRole('img')).toHaveAttribute('src', firstSource!)
    await viewer.getByRole('button', { name: 'Previous tour photo' }).click()
    await expect(viewer.getByRole('img')).toHaveAttribute('src', secondSource!)
    if (tour.id === 'kandy') await page.screenshot({ path: `test-results/${testInfo.project.name}-tour-photo-viewer.png` })
    await page.keyboard.press('Escape')
    await expect(viewer).not.toBeVisible()
    await expect(mainPhoto).toBeFocused()
    expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden')
    await gallery.getByRole('button', { name: 'All 2 photos' }).click()
    await expect(viewer).toBeVisible()
    await viewer.getByRole('button', { name: 'Close photo gallery' }).click()
    await expect(viewer).not.toBeVisible()
  }
  expect(errors).toEqual([])
})
