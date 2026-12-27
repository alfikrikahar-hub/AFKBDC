# MotoVault Firestore Security Specification

## 1. Data Invariants
1. **Strict Admin Gate**: Every collection containing customer PII (`customers`), vehicle chassis/plate info (`motorcycles`, `motorcycle_photos`), allocations (`storage_bays`), subscriptions (`subscriptions`), payments (`payments`, `payment_receipts`), and facility config (`settings`) is readable and writable ONLY by verified administrators (`isAdmin()`).
2. **Verified Identity**: `isAdmin()` verifies `request.auth != null && request.auth.token.email_verified == true` AND either matches the bootstrapped owner email (`alfikri.kahar@gmail.com`) or exists in `/admins/{request.auth.uid}`.
3. **No Duplicate Plates**: `/motorcycles/{plateKey}` uses the normalized uppercase alphanumeric plate string (`^[A-Z0-9]+$`) as the document ID, enforced by `isValidPlateKey(plateKey) && incoming().plateKey == plateKey`.
4. **Immutable Audit Fields**: `createdBy`, `createdAt`, `customerId`, `plateKey`, `subId`, and `paymentId` cannot be mutated after creation. `payments` ledger entries are strictly immutable (create and read only for admins; no update/delete) to guarantee complete transaction history.
5. **Strict Key & Size Enforcement**: Every `create` checks `hasAll` and `hasOnly` with zero shadow fields. Every string validates `.size() <= maxLength`. Document IDs validate `isValidId(id)`.
6. **Temporal Integrity**: `createdAt` and `updatedAt` are strictly validated against `request.time`.
7. **Relational Integrity**: On `motorcycles` creation, `customerId` must exist in `/customers/{customerId}`. On `subscriptions` creation, `customerId` and `plateKey` must exist. On `payments` creation, `subscriptionId` must exist.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated read of `/customers`**: `{ auth: null, op: 'list', path: '/customers' }` -> `PERMISSION_DENIED`
2. **Unverified email spoofing bootstrapped admin**: `{ auth: { email: 'alfikri.kahar@gmail.com', email_verified: false }, op: 'list', path: '/customers' }` -> `PERMISSION_DENIED`
3. **Non-admin signed-in user reading PII**: `{ auth: { uid: 'stranger', email: 'other@example.com', email_verified: true }, op: 'get', path: '/customers/CUS-0001' }` -> `PERMISSION_DENIED`
4. **Self-assigned admin escalation**: `{ auth: { uid: 'stranger', email: 'other@example.com', email_verified: true }, op: 'create', path: '/admins/stranger', data: { role: 'super_admin' } }` -> `PERMISSION_DENIED`
5. **Shadow field injection on customer creation**: `{ auth: 'admin', op: 'create', path: '/customers/CUS-0099', data: { ...validCustomer, isVip: true } }` -> `PERMISSION_DENIED`
6. **Duplicate / poisoned plate ID**: `{ auth: 'admin', op: 'create', path: '/motorcycles/vab 1234', data: { plateKey: 'OTHER' } }` -> `PERMISSION_DENIED`
7. **Orphan motorcycle creation (missing customer)**: `{ auth: 'admin', op: 'create', path: '/motorcycles/WXY9999', data: { ...validMoto, customerId: 'CUS-9999' } }` -> `PERMISSION_DENIED`
8. **Forged client timestamp**: `{ auth: 'admin', op: 'create', path: '/customers/CUS-0002', data: { ...validCustomer, createdAt: '2020-01-01T00:00:00Z' } }` -> `PERMISSION_DENIED`
9. **Payment history tampering**: `{ auth: 'admin', op: 'update', path: '/payments/PAY-0001', data: { amountPaid: 0 } }` -> `PERMISSION_DENIED`
10. **Payment deletion attempt**: `{ auth: 'admin', op: 'delete', path: '/payments/PAY-0001' }` -> `PERMISSION_DENIED`
11. **Value poisoning on storage bay status**: `{ auth: 'admin', op: 'update', path: '/storage_bays/A-01', data: { status: 'hacked', updatedAt: 'request.time' } }` -> `PERMISSION_DENIED`
12. **Resource exhaustion via oversized note**: `{ auth: 'admin', op: 'create', path: '/motorcycles/ABC111', data: { ...validMoto, conditionNotes: 'A'.repeat(2000) } }` -> `PERMISSION_DENIED`
