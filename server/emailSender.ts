import nodemailer from 'nodemailer'
import {
  DEFAULT_BOOKING_ALERT_EMAIL,
  escapeHtml,
  sanitizeHeaderLine,
  type BookingAlertPayload,
} from './bookingAlertCore.ts'

export interface EmailProviderStatus {
  configured: boolean
  provider: 'resend' | 'smtp' | null
}

export function getBookingAlertRecipient(): string {
  return process.env.BOOKING_ALERT_EMAIL?.trim() || DEFAULT_BOOKING_ALERT_EMAIL
}

export function getEmailProviderStatus(): EmailProviderStatus {
  const resendKey = process.env.RESEND_API_KEY?.trim()
  if (resendKey) {
    return { configured: true, provider: 'resend' }
  }
  const smtpHost = process.env.SMTP_HOST?.trim()
  const smtpUser = process.env.SMTP_USER?.trim()
  const smtpPass = process.env.SMTP_PASS?.trim()
  if (smtpHost && smtpUser && smtpPass) {
    return { configured: true, provider: 'smtp' }
  }
  return { configured: false, provider: null }
}

export function getBookingEmailProviderStatus(): EmailProviderStatus {
  const bookingResendKey = process.env.BOOKING_RESEND_API_KEY?.trim() || process.env.RESEND_API_KEY?.trim()
  if (bookingResendKey) {
    return { configured: true, provider: 'resend' }
  }
  return getEmailProviderStatus()
}

function buildOtpEmailHtml(code: string): string {
  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#f4f0e6;font-family:Inter,Arial,sans-serif;color:#1b2a24;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:36px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background:#fffdf9;border:1px solid #e2dccd;border-radius:12px;padding:32px 28px;">
            <tr>
              <td>
                <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#9d7b35;font-weight:700;margin-bottom:10px;">ZENVORA ADMIN SECURITY</div>
                <h1 style="margin:0 0 12px;font-family:Georgia,serif;font-size:24px;font-weight:500;color:#0f3d33;">Your verification code</h1>
                <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#4a554d;">
                  Use this 6-digit one-time code to finish signing in to the Zenvora Admin Studio. This code expires in <strong>5 minutes</strong>.
                </p>
                <div style="background:#f3efe6;border:1px solid #dfd8c7;border-radius:10px;padding:18px;text-align:center;margin:0 0 22px;">
                  <span style="font-family:'SFMono-Regular',Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:0.28em;color:#0f3d33;">${code}</span>
                </div>
                <p style="margin:0;font-size:12.5px;line-height:1.55;color:#667067;">
                  If you didn’t try to sign in to Zenvora Admin, you can safely ignore this email — nobody can enter Admin Studio without this code.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

function buildOtpEmailText(code: string): string {
  return `Zenvora Admin Security\n\nYour 6-digit verification code is: ${code}\n\nThis code expires in 5 minutes. Do not share it with anyone.\nIf you did not request this sign-in, please ignore this email.`
}

async function deliverEmail(params: {
  to: string
  subject: string
  html: string
  text: string
  fromName: string
  replyTo?: string
  resendApiKeyOverride?: string
  emailFromOverride?: string
}): Promise<void> {
  const overrideKey = params.resendApiKeyOverride?.trim()
  const status = overrideKey ? { configured: true, provider: 'resend' as const } : getEmailProviderStatus()
  if (!status.configured || !status.provider) {
    throw new Error('EMAIL_NOT_CONFIGURED')
  }

  if (status.provider === 'resend') {
    const apiKey = overrideKey || process.env.RESEND_API_KEY!.trim()
    const from =
      params.emailFromOverride?.trim() ||
      process.env.EMAIL_FROM?.trim() ||
      `${params.fromName} <onboarding@resend.dev>`
    const bodyPayload: Record<string, unknown> = {
      from,
      to: [params.to],
      subject: params.subject,
      html: params.html,
      text: params.text,
    }
    if (params.replyTo) {
      bodyPayload.reply_to = params.replyTo
    }
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(bodyPayload),
    })
    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      throw new Error(`Resend API error (${response.status}): ${detail.slice(0, 180)}`)
    }
    return
  }

  const host = process.env.SMTP_HOST!.trim()
  const port = Number(process.env.SMTP_PORT || '587')
  const secure = process.env.SMTP_SECURE === 'true' || port === 465
  const user = process.env.SMTP_USER!.trim()
  const pass = process.env.SMTP_PASS!.trim()
  const from = process.env.EMAIL_FROM?.trim() || `${params.fromName} <${user}>`

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  })

  await transporter.sendMail({
    from,
    to: params.to,
    subject: params.subject,
    text: params.text,
    html: params.html,
    replyTo: params.replyTo,
  })
}

export async function sendAdminOtpEmail(toEmail: string, code: string): Promise<void> {
  if (!/^\d{6}$/.test(code)) {
    throw new Error('INVALID_OTP_CODE')
  }
  await deliverEmail({
    to: toEmail,
    subject: `${code} is your Zenvora Admin verification code`,
    html: buildOtpEmailHtml(code),
    text: buildOtpEmailText(code),
    fromName: 'Zenvora Security',
  })
}

function formatPriceLine(booking: BookingAlertPayload): string {
  if (booking.unitPrice === null) return 'Custom quote requested'
  return `$${booking.unitPrice} USD (${booking.optionLabel})`
}

function buildBookingAlertHtml(booking: BookingAlertPayload): string {
  const ref = escapeHtml(booking.reference)
  const tour = escapeHtml(booking.tourName)
  const option = escapeHtml(booking.optionLabel)
  const date = escapeHtml(booking.date || 'Flexible')
  const guests = `${booking.guests} ${booking.guests === 1 ? 'traveller' : 'travellers'}`
  const price = escapeHtml(formatPriceLine(booking))
  const name = escapeHtml(booking.guestName)
  const phone = escapeHtml(booking.guestPhone)
  const email = escapeHtml(booking.guestEmail || 'Not provided')
  const notes = booking.notes ? escapeHtml(booking.notes).replaceAll('\n', '<br />') : 'No extra notes'

  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#f4f0e6;font-family:Inter,Arial,sans-serif;color:#1b2a24;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fffdf9;border:1px solid #e2dccd;border-radius:12px;padding:28px;">
            <tr>
              <td>
                <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#9d7b35;font-weight:700;margin-bottom:8px;">NEW ZENVORA BOOKING ALERT</div>
                <h1 style="margin:0 0 8px;font-family:Georgia,serif;font-size:23px;font-weight:500;color:#0f3d33;">${tour}</h1>
                <p style="margin:0 0 20px;font-size:13.5px;color:#5a655d;">Booking Reference: <strong style="color:#0f3d33;">${ref}</strong> · Status: <strong>Pending</strong></p>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="border-collapse:collapse;background:#f9f6ee;border:1px solid #e5decb;border-radius:8px;font-size:13.5px;">
                  <tr><td style="color:#667067;width:140px;"><strong>Guest Name</strong></td><td>${name}</td></tr>
                  <tr><td style="color:#667067;"><strong>WhatsApp / Phone</strong></td><td>${phone}</td></tr>
                  <tr><td style="color:#667067;"><strong>Email</strong></td><td>${email}</td></tr>
                  <tr><td style="color:#667067;"><strong>Option / Pickup</strong></td><td>${option}</td></tr>
                  <tr><td style="color:#667067;"><strong>Preferred Date</strong></td><td>${date}</td></tr>
                  <tr><td style="color:#667067;"><strong>Travellers</strong></td><td>${guests}</td></tr>
                  <tr><td style="color:#667067;"><strong>Rate / Quote</strong></td><td>${price}</td></tr>
                  <tr><td style="color:#667067;vertical-align:top;"><strong>Trip Notes</strong></td><td>${notes}</td></tr>
                </table>
                <p style="margin:18px 0 0;font-size:12.5px;color:#667067;">
                  Review and confirm this booking in your Zenvora Admin Studio (/zenvora-desk).
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

function buildBookingAlertText(booking: BookingAlertPayload): string {
  return [
    `New Zenvora Booking Alert (${booking.reference})`,
    '',
    `Tour: ${booking.tourName}`,
    `Option / Pickup: ${booking.optionLabel}`,
    `Rate: ${formatPriceLine(booking)}`,
    `Preferred Date: ${booking.date || 'Flexible'}`,
    `Travellers: ${booking.guests}`,
    '',
    `Guest Name: ${booking.guestName}`,
    `WhatsApp / Phone: ${booking.guestPhone}`,
    `Email: ${booking.guestEmail || 'Not provided'}`,
    `Notes: ${booking.notes || 'No extra notes'}`,
    '',
    'Review and confirm in Zenvora Admin Studio (/zenvora-desk).',
  ].join('\n')
}

export async function sendBookingAlertEmail(booking: BookingAlertPayload): Promise<void> {
  const recipient = getBookingAlertRecipient()
  const safeTour = sanitizeHeaderLine(booking.tourName, 80)
  const safeGuest = sanitizeHeaderLine(booking.guestName, 60)
  const safeRef = sanitizeHeaderLine(booking.reference, 24)
  const safeReplyTo = booking.guestEmail ? sanitizeHeaderLine(booking.guestEmail, 160) : undefined
  const subject = `New Zenvora Booking (${safeRef}): ${safeTour} — ${safeGuest}`

  await deliverEmail({
    to: recipient,
    subject,
    html: buildBookingAlertHtml(booking),
    text: buildBookingAlertText(booking),
    fromName: 'Zenvora Bookings',
    replyTo: safeReplyTo,
    resendApiKeyOverride: process.env.BOOKING_RESEND_API_KEY,
    emailFromOverride: process.env.BOOKING_EMAIL_FROM,
  })
}

