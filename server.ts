import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAdmin2faMiddleware } from './server/admin2faMiddleware.ts'
import { createBookingAlertMiddleware } from './server/bookingAlertMiddleware.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const distDir = path.resolve(__dirname, 'dist')
const port = Number(process.env.PORT || '3000')
const admin2faMiddleware = createAdmin2faMiddleware()
const bookingAlertMiddleware = createBookingAlertMiddleware()

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
}

const HTML_CSP = [
  "default-src 'self'",
  "script-src 'self' https://apis.google.com https://www.gstatic.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://apis.google.com https://api.cloudinary.com https://res.cloudinary.com https://www.googleapis.com wss://*.firestore.googleapis.com",
  "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

function serveFile(res: http.ServerResponse, filePath: string, headOnly = false) {
  const ext = path.extname(filePath).toLowerCase()
  res.statusCode = 200
  res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  if (ext === '.html') {
    res.setHeader('Content-Security-Policy', HTML_CSP)
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate')
    res.setHeader('Pragma', 'no-cache')
    res.setHeader('Expires', '0')
    res.setHeader('Surrogate-Control', 'no-store')
  }
  if (headOnly) {
    res.end()
    return
  }
  fs.createReadStream(filePath).pipe(res)
}

const server = http.createServer((req, res) => {
  void admin2faMiddleware(req, res, () => {
    void bookingAlertMiddleware(req, res, () => {
      const method = (req.method ?? 'GET').toUpperCase()
    if (method !== 'GET' && method !== 'HEAD') {
      res.statusCode = 405
      res.setHeader('Allow', 'GET, HEAD')
      res.setHeader('Content-Type', 'text/plain; charset=utf-8')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.end('Method Not Allowed')
      return
    }
    const headOnly = method === 'HEAD'

    const rawPath = (req.url ?? '/').split('?')[0]
    let decodedPath: string
    try {
      decodedPath = decodeURIComponent(rawPath)
    } catch {
      res.statusCode = 400
      res.end('Bad Request')
      return
    }

    const relativeTarget = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '')
    const resolved = path.resolve(distDir, relativeTarget)
    if (!resolved.startsWith(distDir + path.sep) && resolved !== distDir) {
      res.statusCode = 403
      res.end('Forbidden')
      return
    }

    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      serveFile(res, resolved, headOnly)
      return
    }

    const nestedIndex = path.resolve(resolved, 'index.html')
    if (nestedIndex.startsWith(distDir + path.sep) && fs.existsSync(nestedIndex) && fs.statSync(nestedIndex).isFile()) {
      serveFile(res, nestedIndex, headOnly)
      return
    }

    const fallbackIndex = path.resolve(distDir, 'index.html')
    if (fs.existsSync(fallbackIndex)) {
      serveFile(res, fallbackIndex, headOnly)
      return
    }

    res.statusCode = 404
    res.end('Not Found')
    })
  })
})

server.listen(port, '0.0.0.0', () => {
  console.log(`Zenvora server listening on http://0.0.0.0:${port}`)
})
