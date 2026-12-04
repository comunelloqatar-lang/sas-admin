# Firestore Security Specification (Comunello Qatar Workspace)

## 1. Data Invariants
1. **Identity Integrity**: Every site, analytics snapshot, Search Console indexing check, site audit, quote, invoice, and audit log document must set `ownerId == request.auth.uid` on creation, and `ownerId` is strictly immutable thereafter.
2. **Verified Email Gate**: All Firestore writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Master Gate Relational Isolation**: Subcollections under `/sites/{siteId}/...` (`analyticsSnapshots`, `indexingChecks`, `siteAudits`, `quotes`, `invoices`, `auditLogs`) verify via `get(/databases/$(database)/documents/sites/$(siteId))` that the parent site exists and belongs to `request.auth.uid` (or verified workspace admin `comunelloqa@gmail.com`).
4. **Non-Transferable Site Policy Invariant**: `sites/{siteId}` documents strictly require `nonTransferable == true` and `policyTransferAllowed == false` on both creation and update.
5. **Temporal Integrity**: `createdAt == request.time` on creation and `updatedAt == request.time` on update (no spoofed client timestamps).
6. **PII Split Collection**: User PII (`email`, `boundSiteId`) is isolated inside `/users/{userId}/private/info`, readable and writable only by `userId == request.auth.uid` or verified admin.
7. **Zero-Trust Query Enforcement**: `allow list` rules explicitly evaluate `resource.data.ownerId == request.auth.uid || isAdminEmail()` without calling `get()` or `exists()`.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Shadow Field Injection on Site Create**: `{ siteId: "org_alpha", ownerId: "<uid>", ..., isVerifiedAdmin: true }` -> Blocked by `keys().hasOnly(...)`.
2. **Identity Spoofing on Snapshot Create**: `{ snapshotId: "s1", siteId: "org_alpha", ownerId: "other_user_uid", ... }` -> Blocked by `data.ownerId == request.auth.uid`.
3. **Unverified Email Spoof**: Request where `token.email == "comunelloqa@gmail.com"` and `token.email_verified == false` -> Blocked by `isVerifiedUser()`.
4. **Transfer Policy Tampering**: Update `/sites/org_alpha` setting `{ policyTransferAllowed: true, nonTransferable: false }` -> Blocked by `isValidSite()`.
5. **Orphaned Site Audit Create**: Create `/sites/nonexistent_site/siteAudits/aud_1` -> Blocked by Master Gate `get(...)` parent existence check.
6. **ID Poisoning Attack**: Write `/sites/../../../../etc/passwd` or 300-char ID -> Blocked by `isValidId()`.
7. **Cross-Tenant PII Read**: Authenticated user A reads `/users/user_b/private/info` -> Blocked by `isOwner(userId) || isAdmin()`.
8. **Privilege Escalation in User Public Profile**: Create `/users/<uid>` with `{ role: "admin" }` -> Blocked by `keys().hasOnly(['uid', 'displayName', 'roleLabel', 'updatedAt'])`.
9. **Spoofed Past Timestamp**: Create `/sites/org_alpha/siteAudits/aud_2` with `createdAt: "2020-01-01T00:00:00Z"` -> Blocked by `data.createdAt == request.time`.
10. **Terminal Audit Log Mutation**: Attempt to `update` or `delete` an immutable `/sites/{siteId}/auditLogs/{logId}` -> Blocked by explicit `allow update, delete: if false`.
11. **Value Poisoning on Update**: Update `/sites/org_alpha` setting `domain` to a 2,000-character string -> Blocked by `isValidSite(incoming())` wrapping `allow update`.
12. **Unfiltered Collection Scrape**: `list` query on `/sites` without matching `where('ownerId', '==', uid)` by non-admin user -> Blocked by `allow list: if isSignedIn() && (existing().ownerId == request.auth.uid || isAdminEmail())`.
