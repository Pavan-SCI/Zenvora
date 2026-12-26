import assert from 'node:assert/strict'
import test from 'node:test'
import {
  evaluateImageDimensions,
  formatObjectPosition,
  IMAGE_SLOT_SPECS,
  parseObjectPosition,
} from '../src/lib/imageGuidance.ts'

test('IMAGE_SLOT_SPECS defines recommended sizes and quality guidelines for every editable photo slot', () => {
  assert.equal(IMAGE_SLOT_SPECS['tour-cover'].recommendedWidth, 1600)
  assert.equal(IMAGE_SLOT_SPECS['tour-cover'].recommendedHeight, 1200)
  assert.equal(IMAGE_SLOT_SPECS['tour-cover'].minWidth, 1200)
  assert.equal(IMAGE_SLOT_SPECS['tour-cover'].aspectCss, '4 / 3')

  assert.equal(IMAGE_SLOT_SPECS['tour-gallery'].recommendedWidth, 1600)
  assert.equal(IMAGE_SLOT_SPECS['tour-gallery'].recommendedHeight, 1000)

  assert.equal(IMAGE_SLOT_SPECS.hero.recommendedWidth, 1920)
  assert.equal(IMAGE_SLOT_SPECS.hero.recommendedHeight, 1080)

  assert.equal(IMAGE_SLOT_SPECS.story.orientation, 'portrait')
})

test('evaluateImageDimensions identifies crisp photos, low-resolution images, and orientation mismatches', () => {
  const optimal = evaluateImageDimensions('tour-cover', 1600, 1200)
  assert.equal(optimal.status, 'optimal')
  assert.equal(optimal.dimensionsText, '1600 × 1200 px')

  const small = evaluateImageDimensions('tour-cover', 640, 480)
  assert.equal(small.status, 'warn')
  assert.match(small.message, /below the recommended 1200 × 900 px/i)

  const portraitOnLandscape = evaluateImageDimensions('tour-cover', 1300, 1800)
  assert.equal(portraitOnLandscape.status, 'warn')
  assert.match(portraitOnLandscape.message, /portrait-oriented/i)

  const storyPortrait = evaluateImageDimensions('story', 1000, 1250)
  assert.equal(storyPortrait.status, 'optimal')
})

test('parseObjectPosition and formatObjectPosition handle CSS keywords, percentages, and bounds', () => {
  assert.deepEqual(parseObjectPosition('64% 52%'), { x: 64, y: 52 })
  assert.deepEqual(parseObjectPosition('center 57%'), { x: 50, y: 57 })
  assert.deepEqual(parseObjectPosition('left top'), { x: 15, y: 15 })
  assert.deepEqual(parseObjectPosition(''), { x: 50, y: 50 })

  assert.equal(formatObjectPosition(64.4, 38.6), '64% 39%')
  assert.equal(formatObjectPosition(-10, 140), '0% 100%')
})
