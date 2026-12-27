import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { tours } from './src/data/tours'
import { tourMetadata } from './src/lib/pageMetadata'
import { createAdmin2faMiddleware } from './server/admin2faMiddleware.ts'
import { createBookingAlertMiddleware } from './server/bookingAlertMiddleware.ts'

function escapeAttribute(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const serverEnv = loadEnv(mode, process.cwd(), '')
  for (const key of [
    'ADMIN_EMAIL',
    'VITE_ADMIN_EMAIL',
    'FIREBASE_PROJECT_ID',
    'VITE_FIREBASE_PROJECT_ID',
    'FIREBASE_TENANT_ID',
    'TRUST_PROXY',
    'RESEND_API_KEY',
    'EMAIL_FROM',
    'BOOKING_RESEND_API_KEY',
    'BOOKING_EMAIL_FROM',
    'BOOKING_ALERT_EMAIL',
    'ALLOWED_ORIGINS',
    'APP_URL',
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_SECURE',
    'SMTP_USER',
    'SMTP_PASS',
    'ADMIN_2FA_SECRET',
  ]) {
    if (!process.env[key] && serverEnv[key]) {
      process.env[key] = serverEnv[key]
    }
  }
  const configuredUrl = env.VITE_SITE_URL?.trim()
  let origin = ''
  if (configuredUrl) {
    try {
      origin = new URL(configuredUrl).origin
    } catch {
      origin = ''
    }
  }
  const admin2faMiddleware = createAdmin2faMiddleware()
  const bookingAlertMiddleware = createBookingAlertMiddleware()
  return {
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true,
      cors: false,
    },
    preview: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true,
      cors: false,
    },
    plugins: [react(), tailwindcss(), {
      name: 'zenvora-admin-2fa-api',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          void admin2faMiddleware(req, res, () => {
            void bookingAlertMiddleware(req, res, next)
          })
        })
      },
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          void admin2faMiddleware(req, res, () => {
            void bookingAlertMiddleware(req, res, next)
          })
        })
      },
    }, {
      name: 'zenvora-social-metadata',
      transformIndexHtml(html) {
        const result = html.replaceAll('__SITE_URL__', origin)
        return origin ? result.replace('</head>', `  <link rel="canonical" href="${origin}/" />\n    <meta property="og:url" content="${origin}/" />\n  </head>`) : result
      },
    }, {
      name: 'zenvora-tour-entry-pages',
      enforce: 'post',
      generateBundle(_options, bundle) {
        const entry = bundle['index.html']
        if (!entry || entry.type !== 'asset') return
        const homeHtml = typeof entry.source === 'string' ? entry.source : new TextDecoder().decode(entry.source)
        for (const tour of tours) {
          const metadata = tourMetadata(tour)
          let html = homeHtml.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeAttribute(metadata.title)}</title>`)
          const replacements = [
            ['name', 'description', metadata.description],
            ['property', 'og:title', metadata.title],
            ['property', 'og:description', metadata.description],
            ['property', 'og:image', `${origin}${metadata.image}`],
            ['property', 'og:image:alt', metadata.imageAlt],
            ['property', 'og:url', `${origin}${metadata.path}`],
          ]
          for (const [attribute, key, value] of replacements) {
            const pattern = new RegExp(`(<meta ${attribute}="${key}" content=")[^"]*("\\s*/?>)`)
            html = html.replace(pattern, (_match, prefix, suffix) => `${prefix}${escapeAttribute(value)}${suffix}`)
          }
          html = html.replace(/(<link rel="canonical" href=")[^"]*("\s*\/?>)/, (_match, prefix, suffix) => `${prefix}${origin}${metadata.path}${suffix}`)
          const responsive = tour.id === 'ella' ? ' imagesrcset="/images/ella-bridge-mobile.webp 960w, /images/ella-bridge.webp 1920w" imagesizes="(max-width: 1280px) calc(100vw - 40px), 1216px"' : ''
          html = html.replace(/<link rel="preload" as="image"[^>]*\/>/, `<link rel="preload" as="image" href="${escapeAttribute(metadata.image)}"${responsive} />`)
          this.emitFile({ type: 'asset', fileName: `tours/${tour.id}/index.html`, source: html })
        }
      },
    }],
  }
})
