# Etapa 3 - Control comercial (Preview)

Base: `63969fe50b5ad8a0598a19077c873d46daeb3d4e`. No changes to payment,
notification, environment-isolation or existing order-write services.

## Reporting rules

- Sales use `paid_at`, falling back to `created_at`, in America/Bogota.
- Active sales exclude cancelled orders, even when payment is approved.
- Approved gross receipts include approved cancelled orders, shown separately.
  A cancellation is not evidence of a refund. Refund reconciliation, profit and
  bank settlements are unavailable and are not inferred.
- Payment and fulfillment counts use creation date and are labelled accordingly.
- Clients prioritize document; ambiguous contact matches stay separate. Historical
  orders are never rewritten. Client totals follow the active paid-sale rule.
- Excel exports all matching orders from a consistent read-only snapshot, ignoring
  UI pagination. Dates and COP values are native values, identifiers are strings.

## Remissions

Migration 007 only adds order_remissions. The Preview-only guarded SQL is in
007_order_remissions_preview.sql. User confirmed executing it on branch
br-withered-mud-aw0qbr2i. No Production migration is authorized.

An authenticated POST creates or reuses one immutable number/issue-date per paid
order. UNIQUE constraints arbitrate concurrent requests; sequence gaps are normal.
GET print only reads an already-issued remission. Current shipping data and
historical order-item prices are used. No notification job is created.

## Focused verification

- tests/commercial-stage3.test.mjs: metrics, identity conflicts, authentication,
  complete typed Excel export, PDFs and migration/persistence in isolated PGlite.
  PGlite transaction leases are serialized: not a Neon concurrency/load test.
- tests/commercial-stage3.browser.mjs: 360/390/1280 px with intercepted fictional
  APIs, calendars, reports, history links and download/print controls.
- tests/verify-stage3-pdfs.py: saved XLSX identifiers/formula safety and Letter PDF
  geometry, selectable text, margins, headers and multi-page output.
- Actual authenticated Neon verification must be distinguished from these local
  checks. Do not claim a live issuance/concurrency test without executing it.

## Safe rollback

Redeploy the previous Preview commit to remove the new views/API. Leave the
additive table in place: do not delete remissions or reset the identity sequence.
No rollback touches orders, payments, histories, roles or environment variables.
