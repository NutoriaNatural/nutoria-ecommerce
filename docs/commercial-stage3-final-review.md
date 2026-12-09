# Final visual review - Stage 3 (Preview only)

- PDF/print logo now has a compact rounded dark-green background. Letter portrait
  size, 12 mm margins and the remaining document layout are preserved.
- Remission actions have compact PDF/print icons and no empty status spacer.
- Sales show five primary indicators, secondary gross/cancellation information,
  closed calculation help and a compact message when there are no active sales.
- Client contacts use bold labels; help is collapsible, singular/plural is fixed,
  and mobile history uses cards while desktop retains its table.

## Actual authenticated Neon Preview checks

Executed using the existing browser session on Preview fb0a949. No credentials
were downloaded, changed or extracted. The database and API logic are unchanged
by the subsequent visual adjustments.

- Identity verified: neondb, br-withered-mud-aw0qbr2i.
- Explicit fictional fixture: Prueba Sandbox Tarea 26, approved payment.
- Eight concurrent authenticated PDF requests: all HTTP 200, all PDF signatures.
- Before/after print metadata: number 000001, issued 08/12/2026, unchanged.
- Full order JSON unchanged; notification count remained 3 before and after.
- This exercises concurrent reissuance of an existing remission. A race on the
  first issuance of a brand-new remission was not executed on Neon.
- Downloaded a filtered Excel of four identified fictional orders. Both sheets,
  references, quantities, unit prices, subtotals and order totals reconciled.

## Local checks / scope limits

- Revised UI tested at 360/390/1280 with intercepted fictional responses.
- 26 fictional paid orders reconcile to COP 520,000 products + 416,000 shipping
  = 936,000 total; 36,000 average. Empty-period UI checked separately.
- Saved 65-order example proves output beyond the 20-row default UI page.
  Identifiers are strings, money numeric, dates native, no formula cells.
  The previously approved malicious-customer-string test remains applicable:
  the export generator is unchanged.
- Do not query unfiltered orders to validate a fictional test. An attempted
  unfiltered read was rejected and discarded; export stayed filtered to Prueba.
- Aggregate comparison against Neon sales was not executed because the date-only
  report could include non-fictional Preview data. Metrics were contrasted locally.
- No existing orders, payment integrations, notification services or credentials
  were modified. Main/Production are outside this change.
