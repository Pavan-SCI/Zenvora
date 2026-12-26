import assert from 'node:assert/strict'
import test from 'node:test'
import {
  computeClientResizePlan,
  computeContainRect,
  computeCoverCropRect,
  suggestFitMode,
} from '../src/lib/clientImageOptimizer.ts'
import { optimizeCloudinaryUrl } from '../src/lib/mediaService.ts'

test('computeCoverCropRect preserves 4:3 card aspect ratio around chosen focal point', () => {
  // Ultrawide 3200x1200 photo cropped to 4:3 (1600x1200 window)
  const centered = computeCoverCropRect(3200, 1200, 4 / 3, 50, 50)
  assert.equal(centered.width, 1600)
  assert.equal(centered.height, 1200)
  assert.equal(centered.x, 800)
  assert.equal(centered.y, 0)

  // Aimed near the right edge -> x shifts right without exceeding bounds
  const rightAimed = computeCoverCropRect(3200, 1200, 4 / 3, 95, 50)
  assert.equal(rightAimed.x, 1600)
  assert.equal(rightAimed.x + rightAimed.width, 3200)

  // Tall portrait 1200x2400 photo cropped to 4:3 (1200x900 window) aimed at top
  const portraitTop = computeCoverCropRect(1200, 2400, 4 / 3, 50, 10)
  assert.equal(portraitTop.width, 1200)
  assert.equal(portraitTop.height, 900)
  assert.equal(portraitTop.y, 0)

  const portraitBottom = computeCoverCropRect(1200, 2400, 4 / 3, 50, 90)
  assert.equal(portraitBottom.y, 1500)
})

test('computeClientResizePlan scales large DSLR/phone photos down to exact 4:3 1600x1200 for tour-cover', () => {
  const dslrPlan = computeClientResizePlan({
    srcWidth: 6000,
    srcHeight: 4000,
    slot: 'tour-cover',
    fitMode: 'cover',
    focalX: 50,
    focalY: 50,
  })
  assert.equal(dslrPlan.outputWidth, 1600)
  assert.equal(dslrPlan.outputHeight, 1200)
  assert.equal(dslrPlan.upscaled, false)
  // Source crop keeps full 4000 height and trims width to 5333 for clean 4:3
  assert.equal(dslrPlan.srcRect.height, 4000)
  assert.equal(dslrPlan.srcRect.width, 5333)
})

test('computeClientResizePlan handles smaller or vertical photos gracefully in both cover and contain-blur modes', () => {
  // Small 640x480 landscape photo gently upscales at most 1.5x (960x720) without huge bloat
  const smallPlan = computeClientResizePlan({
    srcWidth: 640,
    srcHeight: 480,
    slot: 'tour-cover',
    fitMode: 'cover',
  })
  assert.equal(smallPlan.outputWidth, 960)
  assert.equal(smallPlan.outputHeight, 720)
  assert.equal(smallPlan.upscaled, true)

  // Vertical 1080x1920 phone photo in 'contain-blur' preserves whole photo centered inside 4:3
  const containPlan = computeClientResizePlan({
    srcWidth: 1080,
    srcHeight: 1920,
    slot: 'tour-cover',
    fitMode: 'contain-blur',
  })
  assert.equal(containPlan.outputWidth, 1200)
  assert.equal(containPlan.outputHeight, 900)
  assert.ok(containPlan.destRect.height < containPlan.outputHeight)
  assert.ok(containPlan.destRect.width < containPlan.destRect.height)
})

test('suggestFitMode keeps standard landscape/square photos full-bleed cover and flags extreme vertical/panoramic shots', () => {
  assert.equal(suggestFitMode('tour-cover', 4032, 3024), 'cover')
  assert.equal(suggestFitMode('tour-cover', 1920, 1080), 'cover')
  assert.equal(suggestFitMode('tour-cover', 1000, 1000), 'cover')
  assert.equal(suggestFitMode('tour-cover', 900, 1900), 'contain-blur')
  assert.equal(suggestFitMode('story', 1000, 1250), 'cover')
})

test('computeContainRect centers subject proportionally inside frame padding', () => {
  const placed = computeContainRect(1000, 2000, 1600, 1200, 0.05)
  assert.equal(placed.height, 1080)
  assert.equal(placed.width, 540)
  assert.equal(placed.x, 530)
  assert.equal(placed.y, 60)
})

test('optimizeCloudinaryUrl helper remains exported without modifying non-Cloudinary URLs', () => {
  assert.equal(
    optimizeCloudinaryUrl('https://example.com/photo.webp'),
    'https://example.com/photo.webp'
  )
})
