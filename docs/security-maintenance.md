# MapKAI maintenance and recovery

## Deployment

The `mapkai-security-maintenance` Worker runs independently of Pages. It has a scheduled handler only. Keep routes empty, workers.dev and preview URLs disabled. Deploy from a clean production checkout as the verified Cloudflare account owner using an authenticated Wrangler 4 CLI. The owner must be the same verified destination used for billing notices. The deployment script creates a private temporary configuration under the ignored `.wrangler/` directory and removes it when finished.

- Run `node --test scripts/maintenance.test.mjs scripts/security-usage.test.mjs scripts/retention.test.mjs scripts/admin-audit.test.mjs` and `node tools/security-maintenance/deploy.mjs --dry-run` first. The dry run uses a placeholder and sends nothing.
- Run `node tools/security-maintenance/deploy.mjs --pause` to deploy without a schedule or to pause maintenance. Verify the two D1 bindings against Pages production and the single restricted `OWNER_ALERT` destination against the verified owner in Cloudflare. Do not copy the destination into source control.
- Run `node tools/security-maintenance/deploy.mjs --enable` to enable the schedule. Verify that only the scheduled trigger exists, then check its execution history and structured logs. A change to a [Cron Trigger](https://developers.cloudflare.com/workers/configuration/cron-triggers/) can take up to 15 minutes. A Pages push alone does not deploy this Worker.
- To roll back, pause the schedule first and redeploy the last verified Worker revision. Recheck the bindings and trigger. This does not roll back Pages, alter the shared ledger or restore expired sessions.

## Routine checks

Every ten minutes, the Worker checks usage and administrator events, then removes up to 100 eligible rows per table. Eligibility is checked in each delete statement. Expired rate limits, expired Founder sessions, past UTC days' AI admissions outside the ten-minute window with no active lease, and Founder events at least 30 days old are eligible. The AI and Founder request handlers also enforce their own expiry rules. A backlog can take several runs. Use `runRetention(db, Date.now(), {dryRun: true, batchSize: 100})` to count the next eligible batch without deleting anything.

Music events and sessions are used for deduplication. No scheduled deletion applies to those records, votes, visitor history, feedback, PDC passes, contact messages, applications, media, or the shared cost ledger. The owner should review requests to remove personal records separately.

The audit trail contains only fixed categories and timestamps. Authentication events count separately. The same kind of administrative write failure is recorded at most once per minute. Five failed or denied sign-ins or two recorded administrative write failures in the preceding 15 minutes can trigger an alert. Inspect the event categories and access history before revoking sessions. Audit failures do not block normal operations.

The Worker samples PDC and Speaking Studio request counts and the shared R2 ledger. It reports the highest observed level at 80%, 95% and 100% of each allowance, or a ten-minute AI request burst reaching 20% of a daily allowance. AI limits use UTC days. The historical table name `gemini_usage` covers both Astra for PDC and Gemini for Speaking Studio. The shared media cycle starts on day 7 UTC. Storage reservations persist across cycles. The first observation over a threshold can trigger a real notice. These values are usage estimates. Check actual provider bills separately, including AI usage outside the MapKAI admission path. The Worker never changes limits.

Check `security_notice_state` for the most recent level and delivery status per metric. A pending notification becomes eligible for retry after 30 minutes. Successful delivery here means the email binding accepted the message. Mailbox receipt requires separate confirmation. A database outage can prevent both recording and notification, so also monitor failed executions in Workers Logs. The Cloudflare billing alerts operate independently.

## Recovery drill

Use [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) for short-term point-in-time recovery. Workers Free provides a seven-day window. Check both the application database and shared ledger with `wrangler d1 time-travel info`. Never publish bookmarks or use production databases for drills. Wrangler bulk export can interrupt queries.

1. Create a disposable, unbound D1 database and verify its unique ID differs from every production and preview binding. Seed synthetic expired and active records and a numbered control table. Record a bookmark.
2. Run the retention statements on the disposable database. Confirm only expired records disappear. Change a control value and verify the change.
3. Restore only that disposable ID to the saved bookmark. Confirm the original row counts, control sum and `PRAGMA quick_check`. Remove only the disposable database after confirming its name, ID and contents.
4. Verify a small published media object separately by comparing the byte length and SHA-256 digest before archiving and after restoring in isolation. Keep private media out of this check. D1 recovery does not cover R2.

For an actual incident, pause maintenance, coordinate writes, preserve the current recovery point and choose a known-good time. A restore replaces subsequent writes. Obtain explicit owner approval for the target, cutoff and impact before restoring production. Invalidate restored authentication sessions, reconcile later transactions and check for reintroduced personal records. Do not roll back the shared ledger with an application restore. Coordinate any separate ledger recovery across all affected projects and reconcile current reservations before reopening writes.

## Exercise on 2026-12-19

Both production databases returned current and prior-day bookmarks. A disposable Cloudflare D1 database recovered all four pairs of test records and the control sum went from 1100 back to 203. The database integrity check returned `ok`. The disposable database was removed. A public MP3 round trip preserved all 2,737,884 bytes and its digest. The exercise covered an isolated D1 restore and one public media file. No production restore or complete media backup was performed.
