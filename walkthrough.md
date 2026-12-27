# Security Summary

**Reviewed Files**: 61
**Issues Resolved**: 5

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Spoofed Host Header Origin Bypass | `server/admin2faCore.ts` | 484, 518 | `resolveAllowedCorsOrigin` and `isAllowedRequestOrigin` unconditionally trusted `X-Forwarded-Host` ahead of `Host`, letting direct Node callers forge `X-Forwarded-Host: evil.com` + `Origin: https://evil.com` to pass CORS and CSRF origin checks. | High | Fixed | Restricted `X-Forwarded-Host` evaluation to trusted reverse-proxy environments (`TRUST_PROXY=true` or `K_SERVICE`) and defaulted to the canonical `Host` header. |
| Booking Notification Deduplication Replay | `server/bookingAlertMiddleware.ts` | 200 | Node `POST /api/bookings/notify` deduplicated emails only by client-supplied `reference`, allowing a caller reusing a verified `bookingId` + `lockId` pair with altered `reference` strings to replay alert emails. | Medium | Fixed | Aligned Node deduplication with Cloudflare Pages Functions to claim and release `id:${bookingId}` whenever `bookingId` is present. |
| Stale Booking Lock Replay | `server/bookingAlertCore.ts`, `functions/_lib/bookingAlert.ts` | 251, 234 | `verifyBookingLockInFirestore` checked `bookingId` match on `/bookingLocks/{lockId}` without verifying lock creation age, allowing old locks past the deduplication TTL to be replayed after dedup eviction. | Medium | Fixed | Enforced a 15-minute `BOOKING_LOCK_MAX_AGE_MS` freshness check against the Firestore document's `createTime`, rejecting older locks with HTTP `403 BOOKING_ALERT_EXPIRED`. |
| Unvalidated Cached Image URL | `src/lib/mediaService.ts` | 150, 160 | `readLocalStoryImage()` and `saveLocalStoryImage()` stored and returned URLs from `localStorage` without verifying URL schemes against `isValidImageSrc`. | Low | Fixed | Applied `isValidImageSrc` validation on both `readLocalStoryImage()` and `saveLocalStoryImage()` so unsafe schemes such as `javascript:` or `data:` are blocked. |
| Unescaped Preload Image Attribute | `vite.config.ts` | 111 | Preload link generation interpolated `metadata.image` directly into HTML while sibling meta tags used `escapeAttribute()`. | Low | Fixed | Wrapped `metadata.image` in `escapeAttribute()` during static tour page generation. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Dependency Audit | `package.json`, `bun.lock` | `bun audit` scanned all 393 installed packages with 0 known vulnerabilities. |
| XSS & DOM Injection | `src/` | Zero instances of `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval`, or `new Function`; React escapes dynamic values by default. |
| Admin Authentication & 2FA | `server/admin2faCore.ts`, `functions/_lib/admin2fa.ts`, `server/firebaseTokenVerifier.ts`, `functions/_lib/firebaseAuth.ts` | Requires cryptographic RS256 Firebase ID token verification (issuer, audience, expiry, `email_verified`, optional tenant check, authorized admin email) plus CSPRNG 6-digit single-use HMAC-SHA256 OTP codes, 5-attempt lockout, resend cooldowns, and short-lived HMAC session tokens stored strictly in React memory (`useRef`). |
| Cloudflare Origin & Proxy Safety | `functions/_lib/security.ts`, `functions/api/` | Derives expected host directly from `new URL(request.url).host` rather than spoofable headers, enforces strict `Sec-Fetch-Site` and exact origin matching, never emits wildcard `*` CORS, and applies KV-backed sliding rate limits. |
| Firestore Access Control & PII Isolation | `firestore.rules` | Restricts public catalog reads (`heroSlides`, `tours`) and privacy-preserving SHA-256 `bookingLocks` (`allow get` only); enforces authenticated ownership (`userId == request.auth.uid`) on `bookings` creation/read, atomic `getAfter` batch validation, locked guest/booking updates, and verified admin email checks on privileged edits. |
| File Upload Safety | `src/lib/imageValidation.ts`, `src/lib/mediaService.ts` | Validates extensions, blocks double extensions, verifies MIME types and magic file signatures (JPEG, PNG, WebP, AVIF while blocking SVG, HTML, PHP, ELF, and PE), and verifies Cloudinary HTTPS response URLs and formats. |
| HTTP Security Headers & Secrets | `public/_headers`, `server.ts`, `.env.example` | Applies strict CSP (`object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `Permissions-Policy`, `no-store` on HTML and API responses, and keeps `RESEND_API_KEY`, `SMTP_PASS`, and `ADMIN_2FA_SECRET` strictly server-side. |

## PoC Verification

### 1. Spoofed `X-Forwarded-Host` Origin & CORS Bypass

#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Origin / CSRF Origin Validation Bypass via Untrusted Header |
| Impact | High |
| Affected File | `server/admin2faCore.ts:465-524` |
| Test Scenario | HTTP request sent directly to Node (`host: zenvoratours.pages.dev`) carrying forged headers `X-Forwarded-Host: evil.com` and `Origin: https://evil.com`. |

#### How It Was Fixed
Updated `resolveAllowedCorsOrigin` and `isAllowedRequestOrigin` in `server/admin2faCore.ts` to ignore `X-Forwarded-Host` unless `trustProxy` is explicitly enabled (`TRUST_PROXY === 'true'` or `K_SERVICE` is set).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Cross-site request with `Origin: https://evil.com` and `X-Forwarded-Host: evil.com` enters `server/admin2faMiddleware.ts:129` or `server/bookingAlertMiddleware.ts:94` | Enters origin validation helpers |
| 2 | `resolveAllowedCorsOrigin` and `isAllowedRequestOrigin` evaluate `trustProxy` as `false` (`server/admin2faCore.ts:468,517`) and ignore `X-Forwarded-Host` | `expectedHost` stays `zenvoratours.pages.dev` |
| 3 | `parsed.host` (`evil.com`) fails `=== expectedHost` and `allowedOrigins` lookup (`server/admin2faCore.ts:490,536`) | **Handled Safely** — CORS headers omitted and `POST` rejected with HTTP `403 FORBIDDEN_ORIGIN` |

#### Conclusion
**Fix Verified** — Forging `X-Forwarded-Host` against the Node server can no longer whitelist arbitrary attacker origins for CORS or state-changing requests.

---

### 2. Booking Notification Replay via Mutated Reference & Stale Lock

#### Summary
| Field | Value |
|---|---|
| Issue Type | Duplicate Notification Replay & Missing Lock Freshness Window |
| Impact | Medium |
| Affected File | `server/bookingAlertMiddleware.ts:200`, `server/bookingAlertCore.ts:251-261`, `functions/_lib/bookingAlert.ts:234-244` |
| Test Scenario | Signed-in user replays `POST /api/bookings/notify` reusing a valid `bookingId` + `lockId` pair with a modified `reference` (`ZN-AAAAAA` -> `ZN-BBBBBB`) or using a lock created more than 15 minutes earlier. |

#### How It Was Fixed
Keyed Node booking alert deduplication on `id:${bookingId}` (matching Cloudflare Pages) and added a 15-minute `BOOKING_LOCK_MAX_AGE_MS` check against Firestore document `createTime` in both Node and Cloudflare lock verifiers.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Replayed `POST /api/bookings/notify` with valid `bookingId`, `lockId`, and altered `reference` enters `server/bookingAlertMiddleware.ts` | Passes token and payload shape checks |
| 2 | If the lock is older than 15 minutes, `verifyBookingLockInFirestore()` checks `nowMs - createdAtMs > BOOKING_LOCK_MAX_AGE_MS` (`server/bookingAlertCore.ts:253`, `functions/_lib/bookingAlert.ts:236`) | Rejects request with HTTP `403 BOOKING_ALERT_EXPIRED` |
| 3 | Within 15 minutes, `dedupKey` resolves to `id:${bookingId}` (`server/bookingAlertMiddleware.ts:200`, `functions/api/bookings/notify.ts:118`) | **Handled Safely** — `tryClaim` returns `false` and suppresses duplicate email (`duplicate: true`) |

#### Conclusion
**Fix Verified** — Altering `reference` fields or replaying expired booking locks cannot trigger repeat booking notification emails.

---

### 3. Unsafe Cached Story Image URL & HTML Attribute Escaping

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated Local Cache URL Scheme & Unescaped HTML Attribute |
| Impact | Low |
| Affected File | `src/lib/mediaService.ts:150-166`, `vite.config.ts:111` |
| Test Scenario | `localStorage` entry `zenvora.story.media.v1` tampered to `{"url":"javascript:alert(1)"}` read by `readLocalStoryImage()`, or a tour image string containing quotes injected into build-time preload HTML. |

#### How It Was Fixed
Enforced `isValidImageSrc()` inside `readLocalStoryImage()` and `saveLocalStoryImage()`, and wrapped `metadata.image` in `escapeAttribute()` inside `vite.config.ts`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Tampered payload `"javascript:alert(1)"` reaches `saveLocalStoryImage()` or `readLocalStoryImage()` (`src/lib/mediaService.ts:150,160`) | Evaluated by `isValidImageSrc` |
| 2 | `isValidImageSrc` requires `https://` or single-slash relative path (`/`) (`src/lib/validation.ts:62-67`) | Returns `false`; `readLocalStoryImage()` returns `null` |
| 3 | Static tour page generator evaluates `escapeAttribute(metadata.image)` (`vite.config.ts:111`) | **Handled Safely** — special HTML attribute characters are entity-escaped |

#### Conclusion
**Fix Verified** — Unsafe URL schemes in local story cache are discarded and static build HTML attributes are consistently escaped.
