# Security Specification — Beyân Arapça Öğrenme Stüdyosu

## 1. Data Invariants
1. A `UserProfile` document at `/users/{userId}` can only be read, created, or updated by the authenticated, email-verified user whose `request.auth.uid == userId`.
2. A `VocabularyItem`, `LearningProgress`, `CustomStory`, `CustomExercise`, or `CustomDialogue` document under `/users/{userId}/...` cannot exist without a valid parent `/users/{userId}` document belonging to `request.auth.uid`.
3. `uid`, `ownerId`, `id`, and `createdAt` are immutable once created.
4. `createdAt` and `updatedAt` must always equal `request.time` on creation and update respectively.
5. No shadow/ghost fields are permitted (`hasOnly` enforced on create and `affectedKeys().hasOnly` on update).
6. All string lengths, numeric ranges, enum values, and document IDs (`^[a-zA-Z0-9_\-]+$`, max 128 chars) are strictly bounded.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Write**: Create `/users/u1` with `request.auth == null`.
2. **Unverified Email Write**: Create `/users/u1` with `email_verified: false`.
3. **Cross-User Read (PII/User Isolation)**: User `u2` attempts `get` on `/users/u1`.
4. **Cross-User Subcollection List**: User `u2` attempts `list` on `/users/u1/vocabulary`.
5. **Identity Spoofing on Create**: User `u1` creates `/users/u1/vocabulary/w1` with `ownerId: "u2"`.
6. **Shadow/Ghost Field Injection**: User `u1` creates `/users/u1` with extra field `isAdmin: true`.
7. **ID Poisoning**: User `u1` creates `/users/u1/vocabulary/invalid$id!withSpacesAndLongLength...` failing regex or length `> 128`.
8. **Value Poisoning (Oversized String)**: User `u1` sets `meaningTr` to a 10KB string (`> 240` chars).
9. **Client Timestamp Forgery**: User `u1` creates `/users/u1` with `createdAt` set to a client timestamp instead of `request.time`.
10. **Immutable Field Mutation**: User `u1` updates `/users/u1/vocabulary/w1` attempting to alter `createdAt` or `ownerId`.
11. **Orphaned Subcollection Write**: User `u1` creates `/users/u1/vocabulary/w1` when parent `/users/u1` does not exist yet.
12. **Invalid Enum Value**: User `u1` creates `/users/u1/vocabulary/w1` with `pos: "unknown_type"`.
