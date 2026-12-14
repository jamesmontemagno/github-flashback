// Usage: node harness/optimize-featured.mjs input.png output.webp [input.png output.webp ...]
import { chromium } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'

const paths = process.argv.slice(2)
if (!paths.length || paths.length % 2 || paths.some((path, i) => !path.toLowerCase().endsWith(i % 2 ? '.webp' : '.png'))) {
  throw new Error('Expected pairs of input.png and output.webp paths')
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
try {
  const page = await browser.newPage()
  for (let i = 0; i < paths.length; i += 2) {
    const source = readFileSync(paths[i])
    const result = await page.evaluate(async (base64) => {
      const image = new Image()
      image.src = `data:image/png;base64,${base64}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.height = Math.min(480, image.naturalHeight)
      canvas.width = Math.round(image.naturalWidth / image.naturalHeight * canvas.height)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas 2D context is unavailable')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      return { url: canvas.toDataURL('image/webp', 0.82), width: canvas.width, height: canvas.height }
    }, source.toString('base64'))
    if (!result.url.startsWith('data:image/webp;base64,')) throw new Error('WebP encoding is unavailable')
    const output = Buffer.from(result.url.split(',')[1], 'base64')
    if (output.length > 80 * 1024) throw new Error(`${paths[i]} exceeds the 80 KiB featured image budget`)
    writeFileSync(paths[i + 1], output)
    console.log(`${paths[i + 1]}: ${result.width}x${result.height}, ${output.length} bytes (${Math.round((1 - output.length / source.length) * 100)}% smaller)`)
  }
} finally {
  await browser.close()
}
