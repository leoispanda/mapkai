# R2 storage reconciliation

`mapkai-r2-reconciliation` runs at 01:36, 07:36, 13:36 and 19:36 UTC.
It has only a scheduled handler. It uses the existing shared cost D1 and private
bucket bindings. Deploy it independently of Pages and the media gateway.

## What changes

- Every R2 LIST is charged to Class A before the call, including failed attempts.
  An audit uses at most 16 pages and leaves at least 1,000 Class A operations
  for the application. The audit cannot initialize a missing guard or roll a cycle.
- A full scan records per-bucket object counts and total bytes only. All six
  bindings must be available. A missing page, invalid size, unsupported storage
  class or unexpectedly empty production bucket stops the run.
- MapKAI's guarded PUT path writes one optional D1 outcome for a positive-size
  upload with an exact size response or a confirmed conditional rejection.
  The cycle and end position in the upload counter identify each reservation.
  No object name or payload enters the receipt. An exception, lost response,
  missing table or unsupported adapter provides no proof of completion.
- A decrease first enters `observing`. Two complete matching inventories at
  least an hour apart must have the same cycle, uploaded bytes, confirmed
  bytes and reservation. The normal interval is six hours. Frequent changes
  can delay a credit.
- Only outcomes between the last settled upload position and the pre-scan
  counter are eligible. The Worker subtracts current production bytes from
  the last settled production size plus confirmed reservations. This covers
  replacement, deletion alongside uploads and rejected conditional PUTs.
  Advancing the settled position prevents reuse. Other clients and older CLI
  adapters without receipts still benefit from verified net reductions.
  For mixed legacy batches, LIST timestamps allow the Worker to compare
  surviving new bytes with net growth. Evidence of replacement can prevent
  an additional provisional hold. It never authorizes a credit by itself.
  Timestamps are discarded after the check.
  Late outcomes from a closed interval and past cycles cannot fund a credit.
- A shortfall raises the reservation on the first complete scan, up to 9.5 GiB.
  Previously unconfirmed holds and partial growth receive conservative
  protection. A temporary top-up in the same billing cycle can be reversed
  after confirmation. The floor includes all six buckets, the existing
  metadata reserve, protected holds and the 3 GiB guard minimum. Preview
  cannot independently create credit. Above the ceiling, positive PUTs stop
  while reads remain subject to normal request limits.
- A settled surplus or uncovered amount produces a warning in the Worker log.
  Check pending uploads, independent writers, skipped intervals, receipt
  delivery and coverage if a warning persists. No amount is released solely
  because it is old. The buffer is carried forward from the last audit, not
  measured from object bodies. Do not retry an uncertain PUT for bookkeeping.
- The [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch)
  compares the audit sequence and current guard values, records a receipt and
  applies any storage change together. Overlapping scans cannot redeem the
  same decrease twice. Monthly PUT/LIST, GET/HEAD and uploaded bytes are never
  refunded. No file is written or deleted in R2.

## Deployment and recovery

1. Compare account bucket names against `BUCKETS` and the Wrangler bindings.
   The scheduled Worker cannot discover new account buckets. Pause the trigger
   and review coverage and the baseline before adding buckets or unmetered
   writers. All production uploads must reserve their bytes before writing.
2. Run `node --test tools/r2-reconciliation/*.test.mjs` with Node 24 and Python
   3.11+ and `wrangler deploy --dry-run --config tools/r2-reconciliation/wrangler.toml`.
3. For an existing v1 audit, verify the current sequence and make a private
   backup. Apply `UPGRADE` from `ledger.mjs` once as a single D1 batch. It
   retains `r2_reconciliation_v1`, copies the audit and creates the outcome
   table. Compare every old receipt and the unchanged guard row before deploy.
   The first scan with no prior outcome evidence cannot lower the balance.
   Skip initialization when upgrading.

   For a new installation only, apply `R2_OUTCOMES_SCHEMA_SQL` from
   `../cloudflare-cost-guard/shared/cost-guard.mjs` and `SCHEMA` from `ledger.mjs`.
   Compare two complete inventories against independent deletion receipts and
   verify the guard counters remained stable. Use `bootstrap` with the verified
   inventory, guard row, timestamp and confirmed released bytes (zero without
   evidence). Execute its `commitStatements` in one batch and verify sequence 1
   and the shared guard. Never reinitialize an existing audit. Keep operational
   records, object names and backups out of the public repository.
4. Deploy with `wrangler deploy --config tools/r2-reconciliation/wrangler.toml`.
   Confirm the six R2 bindings, the existing D1 ID, the schedule, disabled
   development URLs and a successful receipt. Check the latest receipts with

```sql
SELECT seq, datetime(observed_at / 1000, 'unixepoch') AS utc, status,
       before_bytes, after_bytes, confirmed_bytes, protected_bytes,
       after_bytes - before_bytes AS reservation_change
FROM r2_reconciliation ORDER BY seq DESC LIMIT 8;
```

If a run fails, keep the reservations and receipts. Check the Worker logs and
the bindings, then let the next full scan retry. To pause, remove only this
Worker's cron trigger. The website and its cost guard operate independently.
Investigate discrepancies before changing any ledger value. Restoring an old
shared database could discard later legitimate reservations.
