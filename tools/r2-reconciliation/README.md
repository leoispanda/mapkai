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
- A decrease first enters `observing`. Two complete matching inventories at
  least an hour apart with the same cycle, uploaded bytes and reservation
  establish a new settled baseline. The normal interval is six hours.
- Only a net decrease since the last settled baseline of the five production
  buckets is eligible. Preview contributes to the minimum reservation only.
  The reservation stays at or above the shared guard minimum and cannot be
  reduced below the observed six-bucket total plus the original safety buffer.
  The gap between the ledger and the inventory alone gives no credit. Uploads
  between observations can offset deletions. Frequent changes can delay credit.
- The [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch)
  compares the audit sequence and current guard values, records a receipt and
  applies any storage reduction together. Overlapping scans cannot redeem the
  same decrease twice. Monthly PUT/LIST, GET/HEAD and uploaded bytes are never
  refunded. No file is written or deleted in R2.

## Deployment and recovery

1. Compare account bucket names against `BUCKETS` and the Wrangler bindings.
   The scheduled Worker cannot discover new account buckets. Pause the trigger
   and review coverage and the baseline before adding buckets or unmetered
   writers. All production uploads must reserve their bytes before writing.
2. Run `node --test tools/r2-reconciliation/*.test.mjs` with Node 24 and Python
   3.11+ and `wrangler deploy --dry-run --config tools/r2-reconciliation/wrangler.toml`.
3. On initial setup only, apply `SCHEMA` from `ledger.mjs` in the shared D1.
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
       before_bytes, after_bytes, before_bytes - after_bytes AS released
FROM r2_reconciliation ORDER BY seq DESC LIMIT 8;
```

If a run fails, keep the reservations and receipts. Check the Worker logs and
the bindings, then let the next full scan retry. To pause, remove only this
Worker's cron trigger. The website and its cost guard operate independently.
Investigate discrepancies before changing any ledger value. Restoring an old
shared database could discard later legitimate reservations.
