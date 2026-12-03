# CashTon API Examples & Reference TypeScript Models (`API_EXAMPLES.md`)

> **PRE-INTEGRATION PREPARATION ONLY — DO NOT CONNECT TO LIVE BACKEND YET**  
> All TypeScript types and synthetic JSON examples below are verified directly against current backend route handlers and Zod schemas (`cashton/app/api/**`, `cashton/src/lib/validations/**`) to help frontend developers prepare state shapes, UI types, and mocks. **Do not begin live frontend-backend integration or automated E2E UI testing until explicitly approved.** All IDs, emails (`@cashton-example.test`), mobile numbers, bank details, and UPI IDs are 100% synthetic.

---

## 1. Reference TypeScript Fetch & Error Envelope Pattern

Use this reference shape when designing offline mocks or future client wrappers (`credentials: "include"` will be required for Supabase SSR HttpOnly cookies once integration opens):

```typescript
export interface ApiErrorPayload {
  success: false;
  message: string;
  code?: string;
  errors?: Record<string, string[] | undefined>;
}

export class CashTonApiError extends Error {
  status: number;
  code?: string;
  fieldErrors?: Record<string, string[] | undefined>;

  constructor(
    message: string,
    status: number,
    code?: string,
    fieldErrors?: Record<string, string[] | undefined>
  ) {
    super(message);
    this.name = "CashTonApiError";
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: "include",
  });

  const payload = await res.json().catch(() => null);

  if (!res.ok) {
    const errPayload = (payload ?? {}) as Partial<ApiErrorPayload>;
    throw new CashTonApiError(
      errPayload.message || `Request failed with status ${res.status}`,
      res.status,
      errPayload.code,
      errPayload.errors
    );
  }

  return payload as T;
}
```

### Shared Domain Enums & Formatting Note

```typescript
export type UserRole = "USER" | "ADMIN" | "FINANCE" | "SUPER_ADMIN";
export type PayoutMethod = "BANK" | "UPI"; // UPI deprecated & blocked by default (ENABLE_LEGACY_UPI_PAYOUTS="false")
export type PayoutStatus =
  | "PENDING_VERIFICATION"
  | "UNDER_VERIFICATION"
  | "VERIFIED"
  | "APPROVED"
  | "CONFIRMED"
  | "FAILED"
  | "REJECTED"
  | "PENDING"
  | "PROCESSING"
  | "PAID";
export type PayoutRejectionReason =
  | "INVALID_IFSC"
  | "NAME_MISMATCH"
  | "ACCOUNT_NOT_FOUND"
  | "PAN_INVALID"
  | "PAN_NAME_MISMATCH"
  | "DUPLICATE_ACCOUNT"
  | "SUSPICIOUS_ACTIVITY"
  | "BANK_TRANSFER_REJECTED"
  | "COOLDOWN_ACTIVE"
  | "OTHER";
export type PayoutVerificationStatus = "PENDING" | "VERIFIED" | "REJECTED";
export type WalletTransactionType = "CREDIT" | "DEBIT" | "REVERSAL" | "ADJUSTMENT";
export type WalletTransactionCategory =
  | "CASHBACK"
  | "PAYOUT"
  | "ADMIN_ADJUSTMENT"
  | "BONUS"
  | "CASHBACK_HELD"
  | "HOLD_RELEASED"
  | "REVERSAL_FROM_HELD"
  | "REVERSAL_FROM_AVAILABLE"
  | "DEBT_CREATED"
  | "DEBT_RECOVERED"
  | "DEBT_WRITTEN_OFF"
  | "PAYOUT_REFUND";

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}
```

---

## 2. Authentication Examples

### 2.1 `POST /api/auth/register` — `IMPLEMENTED`, `TESTED` *(local Phase 9.1 welcome await `IN DEVELOPMENT`)*

**Request:**
```json
{
  "name": "Aarav Mehta",
  "email": "aarav.mehta@cashton-example.test",
  "mobileNumber": "9876543210",
  "password": "ExamplePass#2026"
}
```

**Response (`201 Created`):**
```json
{
  "success": true,
  "status": 201,
  "message": "Registration successful. Please check your email to verify your account.",
  "requiresEmailVerification": true,
  "user": {
    "id": "11111111-1111-4111-8111-111111111111",
    "authUserId": "22222222-2222-4222-8222-222222222222",
    "email": "aarav.mehta@cashton-example.test",
    "name": "Aarav Mehta",
    "mobileNumber": "+919876543210",
    "role": "USER"
  }
}
```

### 2.2 `POST /api/auth/login` — `IMPLEMENTED`, `TESTED`

**Request:**
```json
{
  "email": "aarav.mehta@cashton-example.test",
  "password": "ExamplePass#2026"
}
```

**Response (`200 OK`):**
```json
{
  "success": true,
  "status": 200,
  "message": "Login successful",
  "user": {
    "id": "11111111-1111-4111-8111-111111111111",
    "authUserId": "22222222-2222-4222-8222-222222222222",
    "email": "aarav.mehta@cashton-example.test",
    "name": "Aarav Mehta",
    "mobileNumber": "+919876543210",
    "role": "USER"
  }
}
```

### 2.3 `GET /api/auth/me` — `IMPLEMENTED`, `TESTED`

**Response (`200 OK`):**
```json
{
  "success": true,
  "user": {
    "id": "11111111-1111-4111-8111-111111111111",
    "authUserId": "22222222-2222-4222-8222-222222222222",
    "email": "aarav.mehta@cashton-example.test",
    "name": "Aarav Mehta",
    "role": "USER",
    "emailConfirmedAt": "2026-11-30T10:15:00.000Z"
  }
}
```

---

## 3. Public Catalog & Affiliate Click Flow

### 3.1 `GET /api/deals?page=1&limit=10&merchant=flipkart&sortBy=dealPrice&sortOrder=asc` — `IMPLEMENTED`, `TESTED`

**Response (`200 OK`):**
```json
{
  "success": true,
  "deals": [
    {
      "id": "33333333-3333-4333-8333-333333333333",
      "merchantId": "44444444-4444-4444-8444-444444444444",
      "title": "Wireless Noise Cancelling Headphones",
      "slug": "wireless-noise-cancelling-headphones",
      "description": "Limited-time festive discount",
      "imageUrl": "https://cdn.example-merchant.test/img/headphones.png",
      "originalPrice": "7999.00",
      "dealPrice": "4999.00",
      "affiliateUrl": "https://merchant.example.test/product?affExtParam2={tid}",
      "startDate": "2026-11-01T00:00:00.000Z",
      "endDate": "2026-12-31T23:59:59.000Z",
      "isActive": true,
      "createdAt": "2026-11-01T08:00:00.000Z",
      "updatedAt": "2026-11-15T12:00:00.000Z",
      "merchant": {
        "id": "44444444-4444-4444-8444-444444444444",
        "name": "Example Kart",
        "slug": "flipkart",
        "logoUrl": "https://cdn.example-merchant.test/logo.png",
        "websiteUrl": "https://merchant.example.test",
        "isActive": true
      }
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

### 3.2 `POST /api/deals/[slug]/click` — `IMPLEMENTED`, `TESTED`

**Request:** `{ "source": "deal_card" }`

**Response (`201 Created`):**
```json
{
  "success": true,
  "clickId": "clk_9f8e7d6c5b4a3210fedcba9876543210abcdef0123456789",
  "redirectUrl": "/api/go/clk_9f8e7d6c5b4a3210fedcba9876543210abcdef0123456789"
}
```

---

## 4. User Profile, Payout Settings & Wallet

### 4.1 `PATCH /api/users/profile` — `IMPLEMENTED`, `TESTED`

**Request:** `{ "name": "Aarav S. Mehta", "mobileNumber": "+91 98765 43211" }`

**Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Profile updated successfully",
  "profile": {
    "id": "11111111-1111-4111-8111-111111111111",
    "email": "aarav.mehta@cashton-example.test",
    "name": "Aarav S. Mehta",
    "mobileNumber": "+919876543211",
    "role": "USER",
    "createdAt": "2026-11-20T09:00:00.000Z",
    "updatedAt": "2026-11-30T10:20:00.000Z"
  }
}
```

### 4.2 `POST /api/users/payout-details` — `IN DEVELOPMENT`, `PARTIALLY TESTED` *(Bank-transfer + mandatory individual PAN)*

**Request (`payoutMethod: "UPI"` returns `400 LEGACY_UPI_DISABLED` by default):**
```json
{
  "payoutMethod": "BANK",
  "accountHolderName": "Aarav Mehta",
  "accountNumber": "12345678901234",
  "ifscCode": "HDFC0001234",
  "bankName": "HDFC Bank",
  "pan": "ABCPE1234F"
}
```

**Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Payout details saved successfully",
  "payoutDetails": {
    "id": "55555555-5555-4555-8555-555555555555",
    "userId": "11111111-1111-4111-8111-111111111111",
    "payoutMethod": "BANK",
    "accountHolderName": "Aarav Mehta",
    "accountNumberMasked": "••••••••••1234",
    "accountNumberLast4": "1234",
    "ifscCode": "HDFC0001234",
    "bankName": "HDFC Bank",
    "panMasked": "••••••234F",
    "panLast4": "234F",
    "upiId": null,
    "upiIdMasked": null,
    "status": "PENDING",
    "rejectionReasonCode": null,
    "rejectionReasonDetails": null,
    "verifiedByAdminId": null,
    "verifiedAt": null,
    "bankDetailsUpdatedAt": "2026-12-02T10:25:00.000Z",
    "createdAt": "2026-11-30T10:25:00.000Z",
    "updatedAt": "2026-12-02T10:25:00.000Z"
  }
}
```

### 4.3 `GET /api/wallet/summary` — `IMPLEMENTED`, `TESTED`

**Response (`200 OK`):**
```json
{
  "success": true,
  "summary": {
    "totalTracked": "2400.00",
    "pendingCashback": "300.00",
    "approvedCashback": "500.00",
    "confirmedCashback": "1600.00",
    "availableBalance": "750.00",
    "heldBalance": "350.00",
    "debtBalance": "0.00",
    "totalPaidOut": "500.00",
    "currency": "INR",
    "recentTransactions": [
      {
        "id": "66666666-6666-4666-8666-666666666666",
        "amount": "350.00",
        "type": "CREDIT",
        "category": "HOLD_RELEASED",
        "description": "Cashback hold-back period completed and released to available balance",
        "createdAt": "2026-11-30T02:00:05.000Z"
      }
    ]
  }
}
```

### 4.4 `POST /api/wallet/withdrawals` — `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service & concurrency verified in `8-withdrawal-payout` & `test-payout-redesign`; HTTP wrapper unisolated)*

**Request:**
```json
{
  "amount": 500,
  "payoutMethod": "BANK",
  "idempotencyKey": "wd_77777777-7777-4777-8777-777777777777"
}
```

**Response (`201 Created`, or `200 OK` if duplicate `idempotencyKey`):**
```json
{
  "success": true,
  "message": "Withdrawal request created successfully",
  "data": {
    "id": "88888888-8888-4888-8888-888888888888",
    "userId": "11111111-1111-4111-8111-111111111111",
    "walletId": "99999999-9999-4999-8999-999999999999",
    "amount": "500",
    "status": "PENDING_VERIFICATION",
    "payoutMethod": "BANK",
    "destinationMasked": "HDFC Bank ****1234",
    "panLast4": "234F",
    "provider": "MANUAL",
    "providerReference": null,
    "utr": null,
    "idempotencyKey": "wd_77777777-7777-4777-8777-777777777777",
    "failureReason": null,
    "rejectionReasonCode": null,
    "processedByAdminId": null,
    "processedAt": null,
    "verifiedByAdminId": null,
    "verifiedAt": null,
    "approvedByAdminId": null,
    "approvedAt": null,
    "confirmedByAdminId": null,
    "confirmedAt": null,
    "exportedAt": null,
    "exportedByAdminId": null,
    "exportBatchId": null,
    "exportCount": 0,
    "createdAt": "2026-12-02T11:00:00.000Z",
    "updatedAt": "2026-12-02T11:00:00.000Z",
    "transactions": []
  }
}
```

### 4.5 `POST /api/wallet/debts/[id]/dispute` — `IMPLEMENTED`, `NOT VERIFIED` *(HTTP route not tested)*

**Request:** `{ "reason": "Merchant order was exchanged, not cancelled." }`

**Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Debt aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa marked as DISPUTED and frozen from recovery",
  "data": {
    "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "status": "DISPUTED",
    "remainingAmount": "150.00",
    "reason": "Merchant order was exchanged, not cancelled."
  }
}
```

---

## 5. Key Admin Examples

### 5.1 `POST /api/admin/campaigns` — `IMPLEMENTED`, `TESTED`
```json
{
  "name": "Example Kart Electronics 5% Bonus",
  "merchantId": "44444444-4444-4444-8444-444444444444",
  "shareType": "PERCENTAGE",
  "userShareValue": 5,
  "maxCashbackPerOrder": 500,
  "maxCashbackPerUser": 2000,
  "minOrderAmount": 1000,
  "startDate": "2026-11-01T00:00:00.000Z",
  "endDate": "2026-12-31T23:59:59.000Z",
  "priority": 10,
  "isActive": true
}
```

### 5.2 `POST /api/admin/conversions/[id]/reconcile` — `IMPLEMENTED`, `TESTED`
```json
{
  "clickId": "clk_9f8e7d6c5b4a3210fedcba9876543210abcdef0123456789",
  "status": "CONFIRMED",
  "notes": "Verified manual postback attribution from network report"
}
```

### 5.3 Admin KYC Verification & 2-Actor Maker-Checker Payout Flow (`IN DEVELOPMENT`, `PARTIALLY TESTED`)
1. **User Bank + PAN KYC (`requireAdmin`):**
   - `GET /api/admin/payout-details?status=PENDING&page=1&limit=20`
   - `POST /api/admin/payout-details/<detailsId>/verify` (`PENDING -> VERIFIED`) OR `/reject` with `{ "reasonCode": "PAN_NAME_MISMATCH", "reasonDetails": "Name differs from PAN" }`.
2. **Payout Verification & Maker Approval (`requireAdmin` — single admin may verify and approve):**
   - `POST /api/admin/payouts/<id>/start-verification` (`PENDING_VERIFICATION -> UNDER_VERIFICATION`)
   - `POST /api/admin/payouts/<id>/verify` (`UNDER_VERIFICATION -> VERIFIED`)
   - `POST /api/admin/payouts/<id>/approve` with `{}` (`VERIFIED -> APPROVED`; enforces elapsed 24h cooldown)
3. **Audited CSV Export (`requirePayoutOps` — `ADMIN | FINANCE | SUPER_ADMIN`):**
   - `POST /api/admin/payouts/export` with `{ "onlyUnexported": true, "notes": "NEFT batch 1" }` -> `200 text/csv` attachment + `X-Export-Batch-Id`, `X-Export-Checksum`, `X-Export-Log-Id` headers (`409 REEXPORT_CONFIRMATION_REQUIRED` if already exported unless `"force": true`).
4. **Finance Checker Settlement (`requireFinanceChecker` — `FINANCE | SUPER_ADMIN`, strictly distinct `actorId !== approvedByAdminId`):**
   - `POST /api/admin/payouts/<id>/confirm` with `{ "utr": "HDFCN261202123456" }` (`APPROVED -> CONFIRMED`).
   - OR `POST /api/admin/payouts/<id>/fail` with `{ "reason": "Beneficiary account closed", "reasonCode": "BANK_TRANSFER_REJECTED" }` (`APPROVED -> FAILED` + atomic `PAYOUT_REFUND`).
5. **Pre-Settlement Admin Rejection (`requireAdmin` only — `FINANCE` forbidden `403`):**
   - `POST /api/admin/payouts/<id>/reject` with `{ "reason": "Suspicious pattern", "reasonCode": "SUSPICIOUS_ACTIVITY" }` (`-> REJECTED` + atomic `PAYOUT_REFUND`).

### 5.4 `POST /api/admin/debts/[id]/resolve` — `IMPLEMENTED`, `PARTIALLY TESTED`
```json
{
  "action": "WRITE_OFF",
  "notes": "Approved goodwill credit after merchant dispute confirmation"
}
```
```json
{
  "success": true,
  "message": "Debt aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa resolved successfully with action WRITE_OFF",
  "data": {
    "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "status": "WRITTEN_OFF",
    "remainingAmount": "0.00",
    "writtenOffAmount": "150.00",
    "resolvedByAdminId": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    "resolvedAt": "2026-11-30T11:30:00.000Z"
  }
}
```
