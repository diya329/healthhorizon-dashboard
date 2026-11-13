# HEALTHSHIELD Security Specification (Phase 0)

## 1. Data Invariants
1. **Identity Integrity**: Every surveillance record (`neighbourhoods`, `community_reports`, `environmental_observations`, `alerts`, `prevention_actions`) must bind `ownerUid` to `request.auth.uid` on creation and never allow `ownerUid` or `createdAt` to be altered on update.
2. **Role Escalation Prevention**: A user creating their own `/users/{userId}` document may only assign `role: "health_officer"` or `role: "viewer"`; self-assigning `"administrator"` is strictly rejected unless the caller is already a verified administrator.
3. **PII Isolation**: User email addresses are never stored in `/users/{userId}` or `/community_reports/{reportId}`; emails are isolated in `/users/{userId}/private/info`, readable only by the owner or verified admin.
4. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time`.
5. **Terminal State Locking**: Once an alert transitions to `Resolved` or `Dismissed`, non-admin officers cannot overwrite its status or outcome.
6. **Strict Schema & Size Bounds**: Every string and list field enforces explicit `.size()` boundaries and `keys().hasOnly(...)` to block shadow fields and resource exhaustion.
7. **Query Enforcement**: Every `allow list` rule evaluates `resource.data.ownerUid == request.auth.uid` (or O(1) bootstrapped admin token check) with zero `get()` or `exists()` lookups.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Write**: Creating a `community_reports` document with `request.auth == null`.
2. **Unverified Email**: Authenticated user with `email_verified: false` attempting to create an alert.
3. **Self-Assigned Admin**: User creating `/users/{uid}` with `role: "administrator"`.
4. **Shadow Field Injection**: Creating a `community_reports` document with an extra undocumented field `isVerifiedOutbreak: true`.
5. **Identity Spoofing**: User A creating an alert with `ownerUid: "userB_uid"`.
6. **Owner Mutation**: Updating a `neighbourhoods` document to change `ownerUid` to another UID.
7. **Timestamp Forgery**: Creating a `community_reports` document with client-backdated `createdAt`.
8. **ID Poisoning**: Creating a document at `/alerts/` with a 500-character ID containing invalid symbols (`../admin`).
9. **Oversized Description (Denial of Wallet)**: Submitting a `community_reports` document with a 5,000-character `description`.
10. **PII Snooping**: User A attempting to `get` `/users/userB/private/info`.
11. **Terminal Alert Reopen**: Non-admin attempting to update an alert whose existing status is `"Resolved"`.
12. **Blanket Collection Scrape**: User A calling `list` on `alerts` without filtering `where("ownerUid", "==", userA.uid)`.
