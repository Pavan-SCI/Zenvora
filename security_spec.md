# Zenvora Tours — Security Specification & Data Invariants

## Collections & Master Source of Truth
- `/admins/{adminId}`: Trusted RBAC documents. Bootstrapped admin (`pavanwish2002@gmail.com` with `email_verified == true`) has master access; additional UIDs may exist here.
- `/heroSlides/{slideId}`: Publicly readable only when `active == true`; full CRUD restricted to `isAdmin()`.
- `/tours/{tourId}`: Publicly readable only when `active == true`; full CRUD restricted to `isAdmin()`.
- `/bookings/{bookingId}`: Contains traveler PII (`guestName`, `guestEmail`, `guestPhone`, `notes`). Public creation allowed strictly with `status == 'pending'` and server timestamps; `get`, `list`, `update`, and `delete` restricted strictly to `isAdmin()`.

## Core Data Invariants
1. No anonymous/non-admin user may create, edit, or delete `heroSlides` or `tours`.
2. No non-admin user may read, list, modify, or delete any `bookings` document (PII isolation).
3. Every booking created publicly must begin with `status == 'pending'`, valid guest count (`1..20`), bounded string sizes, and `createdAt == request.time && updatedAt == request.time`.
4. Shadow fields are blocked via `hasAll` + `hasOnly` on `create` and `affectedKeys().hasOnly(...)` on `update`.
5. Admin email bootstrap strictly checks `request.auth.token.email_verified == true`.
6. Document IDs are hardened via `isValidId(id)` (`^[a-zA-Z0-9_-]+$`, `<= 128` chars) on single-doc operations.
7. Every string and list field enforces explicit `.size()` bounds to prevent resource exhaustion.

## Dirty Dozen Adversarial Payloads
1. Unauthenticated `create` on `/heroSlides/evil` → DENIED
2. Authenticated non-admin `update` on `/tours/kandy` → DENIED
3. Unverified email matching admin string trying `list` on `/bookings` → DENIED
4. Public booking `create` with `status: "confirmed"` (state shortcutting) → DENIED
5. Public booking `create` with shadow field `{ isAdmin: true }` → DENIED
6. Public booking `create` with client-forged `createdAt` timestamp → DENIED
7. Public booking `create` with `guests: 999` → DENIED
8. Public booking `create` with 1MB `notes` string → DENIED
9. Non-admin `get` on `/bookings/{id}` (PII leak attempt) → DENIED
10. Public `list` on `/tours` without `where('active', '==', true)` → DENIED
11. Invalid ID poisoning `/heroSlides/bad$id%20...` → DENIED
12. Admin `update` on `/bookings/{id}` changing immutable `createdAt` or `tourId` → DENIED
