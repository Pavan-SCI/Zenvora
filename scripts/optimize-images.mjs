import sharp from 'sharp'
import { copyFile, mkdir } from 'node:fs/promises'

await mkdir('assets/source', { recursive: true })
const assets = [
  { name: 'ella-bridge', width: 1920 },
  { name: 'kandy-temple', width: 1000 },
  { name: 'bentota-river', width: 1000 },
  { name: 'sri-lanka-coast', width: 1000 },
]
for (const asset of assets) {
  const source = `public/images/${asset.name}.jpg`
  await copyFile(source, `assets/source/${asset.name}.jpg`)
  await sharp(source).resize({ width: asset.width, withoutEnlargement: true }).webp({ quality: 80 }).toFile(`public/images/${asset.name}.webp`)
}
await sharp('assets/source/ella-bridge.jpg').resize({ width: 960 }).webp({ quality: 78 }).toFile('public/images/ella-bridge-mobile.webp')
await copyFile('public/images/zenvora-badge.png', 'assets/source/zenvora-badge.png')
await sharp('assets/source/zenvora-badge.png').resize({ width: 320 }).webp({ quality: 90 }).toFile('public/images/zenvora-badge.webp')
await sharp('assets/source/zenvora-badge.png').resize({ width: 64 }).png().toFile('public/images/favicon.png')
await sharp('assets/source/ella-bridge.jpg').resize(1200, 630, { fit: 'cover', position: 'centre' }).jpeg({ quality: 80 }).toFile('public/images/social-cover.jpg')
console.log('Optimised responsive images and favicon are ready in public/images/. Original assets are retained in assets/source/.')
