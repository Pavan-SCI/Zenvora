# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Rate-Limit IP Spoofing | `server/admin2faMiddleware.ts`, `server/bookingAlertMiddleware.ts` | 146, 96 | Both API middlewares trusted the first leftmost entry of `X-Forwarded-For`, allowing callers to spoof arbitrary IPs per request and bypass brute-force/email throttles. | High | Fixed | Added `resolveClientIp` in `server/admin2faCore.ts` to use the socket IP directly unless behind a trusted proxy (`TRUST_PROXY=true`, `K_SERVICE`, or Cloud Trace header), where only the rightmost proxy-appended IP is used. |
| Unauthenticated Email Alert Abuse | `server/bookingAlertMiddleware.ts`, `server/bookingAlertCore.ts` | 137, 157 | `POST /api/bookings/notify` accepted requests missing `Origin`/`Referer` headers and did not cross-check submitted bookings against Firestore, allowing scripted notification spam. | Medium | Fixed | Required valid same-site `Origin`/`Referer` headers via `requireOriginHeader: true`, added strict `bookingId`/`lockId` validation, and added Firestore non-PII `/bookingLocks/{lockId}` verification before delivering booking alert emails. |
| Read-Side URL Scheme Validation | `src/lib/firestoreService.ts`, `src/components/TourBookingPanel.tsx` | 66, 80, 29 | Image and external `getYourGuideUrl` values loaded from Firestore were mapped directly into JSX without re-checking URL schemes on read/render. | Medium | Fixed | Enforced `isValidImageSrc` in `mapHeroSlide`/`mapTour` and `isValidHttpsUrl` in `mapTour` and `TourBookingPanel` so non-HTTPS or unsafe URL schemes cannot render. |
| Rigid Server Config & Boot Env Order | `server/admin2faCore.ts`, `server/firebaseTokenVerifier.ts`, `server/admin2faMiddleware.ts`, `vite.config.ts` | 51, 6, 120, 16 | Admin email and Firebase Project ID checks were hardcoded on the server, and `ADMIN_2FA_SECRET` was read before `vite.config.ts` loaded `.env`. | Low | Fixed | Loaded `ADMIN_EMAIL`, `FIREBASE_PROJECT_ID`, `FIREBASE_TENANT_ID`, and `TRUST_PROXY` dynamically from environment variables with safe defaults, forwarded them in `vite.config.ts`, and initialized `Admin2faStore` inside `createAdmin2faMiddleware()`. |
| Email Reply Header Hygiene & Old Path Hint | `server/emailSender.ts` | 185, 212, 221 | Booking alert emails still showed the retired `/admin` path hint and passed `guestEmail` to `replyTo` without newline sanitization. | Low | Fixed | Updated email hints to `/zenvora-desk` and sanitized `replyTo` through `sanitizeHeaderLine`. |
| Client Firebase Web Config Notice | `src/lib/firebase.ts` | 7 | Public Firebase Web App config keys (`apiKey`, `projectId`, `appId`) exist as browser defaults (overridable via `VITE_FIREBASE_*`). | Info | Needs Follow-Up | Firebase Web API keys are public project identifiers protected by `firestore.rules` (not private secrets); keep optional Google Cloud HTTP referrer restrictions enabled for your production domains in Google Cloud Console. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Dependency Audit | `package.json`, `bun.lock` | `bun audit` checked all 393 installed packages and found 0 known vulnerabilities. |
| XSS & DOM Injection | `src/` | Zero occurrences of `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval`, or `new Function`; React escapes all dynamic content by default. |
| Admin Authentication & 2FA | `server/admin2faMiddleware.ts`, `server/admin2faCore.ts`, `server/firebaseTokenVerifier.ts` | Requires cryptographic RS256 Firebase ID token verification (issuer, audience, expiry, email verified, optional tenant check, authorized admin email) plus single-use HMAC-SHA256 6-digit OTP locked after 5 wrong guesses and HMAC session tokens kept in React memory only (`sessionStorage`/`localStorage` not used). |
| CORS & Security Headers | `server/admin2faMiddleware.ts`, `server/bookingAlertMiddleware.ts`, `server.ts` | Never emits wildcard `*` CORS with credentials; echoes only exact matching same-host or allowlisted origins; sets `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `Cache-Control: no-store` on API responses. |
| Firestore Access Rules & PII Isolation | `firestore.rules` | Public reads are restricted to active catalog items (`heroSlides`, `tours`) and privacy-preserving SHA-256 hashes (`bookingLocks`); customer `bookings` PII and private `users/{uid}` profiles are strictly isolated to the owner (`uid == request.auth.uid`) or verified admin; public `bookings` updates/deletes are blocked (`false`), and privilege escalation fields (`role`, `isAdmin`) are banned. |
| Hidden Admin Route | `src/App.tsx`, `src/components/Footer.tsx` | Admin portal moved to `/zenvora-desk` with no footer links pointing to it; `/admin` returns 404. |
| Server Secret Isolation | `.env.example`, `vite.config.ts` | Email provider keys (`RESEND_API_KEY`, `SMTP_PASS`) and signing secrets (`ADMIN_2FA_SECRET`) stay server-side (`process.env` without `VITE_` prefix) and never enter client bundles. |

## PoC Verification

### 1. X-Forwarded-For IP Rate-Limit Spoofing Bypass

#### Summary
| Field | Value |
|---|---|
| Issue Type | Rate-Limit Bypass via Untrusted Proxy Header |
| Impact | High |
| Affected File | `server/admin2faMiddleware.ts:146`, `server/bookingAlertMiddleware.ts:96`, `server/admin2faCore.ts:429` |
| Test Scenario | Repeated `POST /api/admin-2fa/verify` and `POST /api/bookings/notify` requests sending forged `X-Forwarded-For: 203.0.113.<n>` headers from `127.0.0.1`. |

#### How It Was Fixed
Replaced direct leftmost `X-Forwarded-For` parsing with `resolveClientIp()` in `server/admin2faCore.ts`, which ignores `X-Forwarded-For` outside trusted reverse-proxy environments (`TRUST_PROXY=true`, `K_SERVICE`, or Cloud Trace header) and reads only the proxy-appended rightmost IP hop when behind a trusted proxy.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Caller sends `POST /api/admin-2fa/verify` with forged `X-Forwarded-For: 198.51.100.99` over socket `127.0.0.1` | Enters middleware at `server/admin2faMiddleware.ts:146` |
| 2 | `resolveClientIp(req.headers, req.socket.remoteAddress)` sees `trustProxy === false` and discards `X-Forwarded-For` (`server/admin2faCore.ts:434-438`) | Rate-limit key resolves to real peer `127.0.0.1` |
| 3 | Subsequent spoofed requests hit the same `127.0.0.1` bucket in `ipLimiter.check()` (`server/admin2faMiddleware.ts:147`) and `sensitiveActionLimiter` | **Handled Safely** — returns HTTP `429 RATE_LIMITED` |

#### Conclusion
**Fix Verified** — Rotating `X-Forwarded-For` values no longer bypasses rate limits on OTP verification or booking notification endpoints.

---

### 2. Unauthenticated Headless / Cross-Site Requests to Booking Alert Email Endpoint

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unauthenticated Email Trigger / Missing Origin & Booking Lock Verification |
| Impact | Medium |
| Affected File | `server/bookingAlertMiddleware.ts:137-169`, `server/bookingAlertCore.ts:208` |
| Test Scenario | Direct `curl -X POST /api/bookings/notify` with no `Origin`/`Referer` header, or same-origin request with fabricated `bookingId`/`lockId`. |

#### How It Was Fixed
Enforced `{ requireOriginHeader: true }` in `isAllowedRequestOrigin()` on `POST /api/bookings/notify` and added `verifyBookingLockInFirestore()` to confirm the `lockId` and `bookingId` match a live document in `/bookingLocks/{lockId}` (with a 403 probe fallback when rules are active and safe non-breaking fallback if external rules haven't enabled `/bookingLocks` yet).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Script sends `POST /api/bookings/notify` without `Origin` or `Referer` headers | Enters `server/bookingAlertMiddleware.ts:137` |
| 2 | `isAllowedRequestOrigin(..., { requireOriginHeader: true })` checks `origin` then `referer`, finds neither, hits `server/admin2faCore.ts:555` | Returns `false`; middleware responds HTTP `403 FORBIDDEN_ORIGIN` |
| 3 | Forged same-origin request with nonexistent `lockId` reaches `verifyBookingLockInFirestore()` (`server/bookingAlertMiddleware.ts:157`) | Firestore REST returns `404`; endpoint responds HTTP `403 BOOKING_NOT_FOUND` (**Handled Safely**) |

#### Conclusion
**Fix Verified** — Headless direct triggers and fabricated booking IDs are rejected before touching the outbound email provider.

---

### 3. Unsafe URL Scheme Filtering on Firestore Reads

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated URL Scheme on Database Read |
| Impact | Medium |
| Affected File | `src/lib/firestoreService.ts:65-100`, `src/components/TourBookingPanel.tsx:28-29` |
| Test Scenario | A Firestore document containing `getYourGuideUrl: "javascript:alert(1)"` or `imageUrl: "javascript:..."` rendered in UI anchors or `<img>` tags. |

#### How It Was Fixed
Applied `isValidImageSrc()` inside `mapHeroSlide()` and `mapTour()` and enforced `isValidHttpsUrl()` inside both `mapTour()` and `TourBookingPanel` before rendering any external booking link.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Tour data with `"javascript:alert(1)"` arrives from Firestore | Enters `mapTour()` at `src/lib/firestoreService.ts:80` |
| 2 | `isValidHttpsUrl(rawGyg)` checks `startsWith('https://')` (`src/lib/validation.ts:72`) | Returns `false`; `getYourGuideUrl` is dropped (`undefined`) |
| 3 | `TourBookingPanel` also checks `isValidHttpsUrl(rawGygUrl)` (`src/components/TourBookingPanel.tsx:29`) | **Handled Safely** — unsafe URL never reaches `<a href>` |

#### Conclusion
**Fix Verified** — Non-HTTPS external links and non-safe image URLs are stripped at read and render boundaries.
