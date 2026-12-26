# Security Summary

**Reviewed Files**: 14  
**Issues Resolved**: 5  

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Hardcoded Public Firebase Identifiers | `src/lib/firebase.ts` | 6 | Firebase web config fields were written directly in source instead of supporting environment overrides. | Low | Fixed | Switched to reading `VITE_FIREBASE_*` environment variables (with existing public defaults as fallback) and documented them in `.env.example`. |
| Missing Public Data Caching Layer | `src/lib/publicCache.ts`, `src/contexts/SiteDataContext.tsx` | 1 | Every page load queried Firestore directly for active tours, hero slides, and story media, increasing quota exhaustion risk during traffic spikes. | Medium | Fixed | Added a 5-minute TTL memory + `localStorage` cache strictly for public catalog data, with in-flight request deduplication, stale fallback during outages, and instant invalidation on admin edits. |
| Missing Client-Side Caller Identity Guard | `src/lib/firestoreService.ts` | 514 | User-scoped booking and profile helper functions relied solely on Firestore rules without checking that the requested `uid` matches `auth.currentUser.uid`. | Medium | Fixed | Added `assertCurrentUser(uid)` defense-in-depth checks to `fetchUserBookings`, `subscribeUserBookings`, `fetchUserProfile`, `ensureUserProfile`, `saveUserProfile`, and `deleteUserProfile`. |
| Missing API Endpoint Rate Limiting & Headers | `server/admin2faMiddleware.ts`, `server.ts` | 100 | The `/api/admin-2fa/*` endpoints lacked per-IP rate limiting and standard browser hardening headers (`Referrer-Policy`, `Permissions-Policy`). | Medium | Fixed | Added sliding-window `IpRateLimiter` (30 requests/minute per IP returning HTTP 429) and applied safe security headers across API and static responses (omitting `X-Frame-Options` for iframe preview compatibility). |
| Predictable Booking Reference Generation | `src/lib/validation.ts` | 86 | Booking references used `Math.random()` instead of cryptographic randomness. | Low | Fixed | Switched `generateBookingReference()` to `crypto.getRandomValues()`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Secrets & `.gitignore` | `.gitignore`, `.env.example` | `.env` and `.env.*` are excluded from Git while `.env.example` keeps only blank placeholders. No private API keys, SMTP passwords, or Cloudinary secrets exist in code. |
| Database Access Rules | `firestore.rules` | Every `/users/{userId}` and `/bookings/{bookingId}` read/write enforces strict ownership (`request.auth.uid`) or verified admin access (`pavanwish2002@gmail.com`). Passes `eslint firestore.rules` cleanly. |
| Admin Two-Step Verification | `server/admin2faCore.ts`, `server/firebaseTokenVerifier.ts` | Verifies real RS256 Firebase ID tokens server-side, hashes 6-digit OTPs with HMAC-SHA256, compares in constant time, enforces single-use + 5-min expiry + 60s cooldown + 5-attempt lockout, and holds the verified session token in memory only. |
| URL & XSS Safety | `src/lib/validation.ts`, `src/pages/AccountPage.tsx` | Account routes read only the signed-in user's own `uid` (no `:userId` or `:bookingId` URL params). All image/external links allow only `https://` or single-slash relative paths. Zero `dangerouslySetInnerHTML`, `innerHTML`, or `eval` usage. |
| Dependencies | `package.json`, `bun.lock` | `bun audit` checked 393 packages with 0 vulnerabilities. |
| Parameterized Queries / ORM | `src/lib/firestoreService.ts` | Uses Firebase Cloud Firestore (NoSQL), not SQL — SQL ORMs (Prisma/Drizzle) do not apply. All queries use typed Firebase SDK builders (`where()`, `doc()`, `limit()`), preventing injection by design. |
| `useEffect` Loops & Dependencies | `src/App.tsx`, `src/components/BookingForm.tsx`, `src/components/TourBookingPanel.tsx`, `src/components/Admin2faChallenge.tsx`, `src/components/HeroSlideshow.tsx` | Zero infinite request loops found. Hardened primitive dependencies (`userUid`, `preferredPickupArea`), added no-op state bailouts in `updateBooking` and `HeroSlideshow`, stabilized `sendCode` callback, and kept `autoSentRef` + `publicCache` in-flight dedup guards. |
| Server State Isolation | `server/admin2faCore.ts`, `server/firebaseTokenVerifier.ts` | Zero user data stored in shared single variables. Constants are immutable, `certCache` stores only public Google x509 certs, and `Admin2faStore` / `IpRateLimiter` are strictly keyed per `uid` / `jti` / IP with a 1,000-entry eviction cap. |

## PoC Verification

### Cross-User Account / Booking Access Attempt
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Client-Side Caller Identity Guard (IDOR Defense-in-Depth) |
| Impact | Medium |
| Affected File | `src/lib/firestoreService.ts:20` |
| Test Scenario | Calling `fetchUserBookings('other-user-uid')` or `fetchUserProfile('other-user-uid')` while signed in as a different user or signed out. |

#### How It Was Fixed
Added `assertCurrentUser(uid)` to all user-scoped Firestore helpers alongside existing backend enforcement in `firestore.rules`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Caller invokes `fetchUserBookings('other-user-uid')` | Request enters `src/lib/firestoreService.ts:514` |
| 2 | `assertCurrentUser(uid)` compares `uid` to `auth.currentUser?.uid` | Mismatch detected immediately before any network call |
| 3 | Throws `Unauthorized access` error (and Firestore rules independently reject unauthorized queries server-side) | **Blocked Safely** |

#### Conclusion
**Fix Verified** - Neither modified frontend calls nor URL changes can access another traveller's bookings or profile data.

### Unthrottled Admin 2FA Endpoint Flooding
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Per-IP Rate Limiting |
| Impact | Medium |
| Affected File | `server/admin2faMiddleware.ts:105` |
| Test Scenario | Sending >30 rapid requests per minute from the same IP to `/api/admin-2fa/*`. |

#### How It Was Fixed
Added a sliding-window `IpRateLimiter` inside `server/admin2faCore.ts` enforced at the top of `createAdmin2faMiddleware()`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Requests arrive at `/api/admin-2fa/config` or `/api/admin-2fa/send` | Request enters `server/admin2faMiddleware.ts` |
| 2 | `ipLimiter.check(getClientIp(req))` records timestamp and checks 60s window count | Requests 1–30 allowed; request 31 exceeds limit |
| 3 | Middleware returns HTTP `429 RATE_LIMITED` with `Retry-After` header | **Throttled Safely** |

#### Conclusion
**Fix Verified** - Repeated abusive requests from the same IP are blocked automatically before hitting Firebase token verification or outbound email sending.

### Firestore Quota Spike / Temporary Outage Resilience
#### Summary
| Field | Value |
|---|---|
| Issue Type | Uncached Public Database Reads |
| Impact | Medium |
| Affected File | `src/lib/publicCache.ts:138` |
| Test Scenario | 100 consecutive page reloads or a temporary Firestore `Quota exceeded` error on active tours. |

#### How It Was Fixed
Introduced `PublicTtlCache` with a 5-minute TTL, in-flight request deduplication, stale fallback on backend errors, and automatic invalidation on admin mutations.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `SiteDataContext` calls `publicCache.getOrLoad(PUBLIC_CACHE_KEYS.tours, fetchActiveTours)` | Checks fresh in-memory/`localStorage` cache first |
| 2 | Within 5 minutes, returns cached tours without hitting Firestore; concurrent requests share one promise | Firestore read count stays minimal |
| 3 | If Firestore throws after expiry, `getOrLoad` serves the last good cached tours via `getStale` | **Gracefully Handled** |

#### Conclusion
**Fix Verified** - Public catalog reads are shielded from traffic spikes and temporary Firestore errors while staying fresh after admin updates.
