# Security Specification & Dirty Dozen Threat Model

## 1. Data Invariants
1. Every document under `/users/{userId}` can only be read, created, updated, or deleted by the authenticated, email-verified user whose `request.auth.uid == userId`.
2. Listing `/users` is strictly denied to prevent user enumeration or profile scraping.
3. Every document under `/users/{userId}/lessons/{lessonId}` belongs strictly to the parent `/users/{userId}` profile (verified via `exists(...)` on create) and enforces `ownerId == request.auth.uid` and `id == lessonId`.
4. All document IDs (`userId`, `lessonId`) must match `^[a-zA-Z0-9_\-]+$` with length `1..128`.
5. `createdAt` is immutable and must equal `request.time` on creation; `updatedAt` must equal `request.time` on creation and update.
6. No unvalidated shadow fields (`hasOnly(...)`) or client-assigned privilege fields (`role`, `isAdmin`) are permitted.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read on `/users/user_1`.
2. Unauthenticated write on `/users/user_1`.
3. Cross-user read on `/users/victim_uid` while signed in as `attacker_uid`.
4. Unverified email write (`email_verified: false`) on `/users/user_1`.
5. Shadow field injection (`{ ...validProfile, isAdmin: true }`) on `/users/user_1`.
6. UID spoofing (`{ ...validProfile, uid: "victim_uid" }`) on `/users/attacker_uid`.
7. Oversized `displayName` (> 120 chars) on `/users/user_1`.
8. Client-forged `createdAt` (not `request.time`) on `/users/user_1`.
9. Immutable field mutation (`uid` or `createdAt` modified) on `/users/user_1` update.
10. Orphaned lesson write on `/users/user_1/lessons/lesson_1` when `/users/user_1` does not exist.
11. Cross-user list query on `/users/victim_uid/lessons` while signed in as `attacker_uid`.
12. Malformed path ID (`lesson..id` or > 128 chars) on `/users/user_1/lessons/bad..id`.
