# MapKAI deployment policy

The active Git repository is `/Users/leoyang/Documents/mapkai`, remote `git@github.com:leoispanda/mapkai.git`, production branch `main`. The archived iCloud path and `atlas-redesign` are compatibility links to this project.

Cloudflare serves the checked-in `public/` snapshot and compiles `functions/`. Its current build command is `exit 0`, with output directory `public`. Restore or generate all dependent public files before pushing a website change. Keep root editable files and public mirrors synchronized. `npm run build` now builds Finance, Speaking Studio, Toolbox and the common UI; the framework story inputs are under `content/framework-stories/` and do not depend on private review directories.

The UI build copies the 3D map sources to `public/` and verifies them after the version update. Run `node scripts/check-map-mirrors.mjs`, `node scripts/build-field-fable-assets.mjs --check` and `node scripts/build-question-banks.mjs --check` to check the map, story and question assets without rebuilding them.

The public Gemini endpoints require the production `MAPKAI_DB` binding. The first valid call initializes the usage table. PDC JSON repair uses a second reservation. The daily limits reset at UTC midnight.

| Gemini operation | Per network address in 10 minutes | Per network address concurrent | Site concurrent | Daily calls |
|---|---:|---:|---:|---:|
| PDC generation | 40 | 2 | 8 | 300 |
| Speaking token issuance | 10 | 4 | 24 | 120 |
| Speaking summary | 10 | 2 | 8 | 180 |

The three operations share a daily site limit of 500 calls. The Speaking token occupies its slot for 31 minutes on successful issuance because the browser talks directly to Gemini. The site meters API calls and token issuance. Monitor Gemini usage separately for billing.

The two Founder sign-in routes share five attempts per network address in 15 minutes. Limits use a digest of the Cloudflare client address. Missing address headers share a fallback bucket, and unavailable storage prevents new sign-ins and new paid AI work.

Before publishing, compare the current production version and core asset hashes with the Git snapshot. If production came from a newer direct upload, synchronize that approved release into Git first. A clean Git working tree alone does not establish that Git is newer than production.

Cloudflare build-watch exclusions are `docs/*`, `review/*`, `question-banks/*`, `README.md`, `MAPKAI_MEMORY.md` and `MAPKAI_QUESTION_BANK_FOR_GPT.txt`. A push containing only these files skips the website build. Other source paths keep their existing deployment behavior. Changing candidate question files does not activate them in the site.

For the 2026-10-03 incident, commit `1a57f54` changed only question-bank material, but automatic Git deployment used the older v0.1.225 public snapshot and replaced the newer directly uploaded v0.1.291 site. Production was restored to the verified successful deployment `2d8054fa-aa85-4006-adce-7154abba9d7f`. The v0.1.291 website, approved stories, API sources and editable build inputs are synchronized into Git in the recovery commit.

The restoration evidence and complete public hash inventory are in [the recovery manifest](releases/mapkai-restoration-2026-10-04.json). Keep unrelated pending work outside a recovery commit. Preserve production snapshot bytes during restoration; asset-version generation can be verified in an isolated directory.

## Founder sign-in and preview isolation

Keep production on main. Automatic previews are limited to `codex/preview-*` and `preview/*`. Use the separate preview D1 databases and R2 bucket from `env.preview`. Initialize only the empty preview budget database with `tools/cloudflare-cost-guard/shared/schema.sql`. Preview has no production secrets or AI binding. Check actual bindings on a successful preview before releasing configuration changes. Keep the owner-only Access policy on `*.mapkai.pages.dev` in place because historical deployments retain their original bindings.

The two Founder sign-in forms on www.mapkai.com start a five-minute check. Only the exact `/api/founder/confirm` path uses the Founder Access application. Keep its owner-only email policy and independent MFA enabled. Enroll a backup authenticator in Cloudflare Access. If enrollment takes longer than five minutes, return to the sign-in form and start again. On recovery, use Cloudflare's administrator MFA reset for the affected identity and keep verification enabled.

The Access team issuer (HTTPS URL without trailing slash), application audience and verified email must match the three production secrets described in the README. A change to these settings or to the Founder code invalidates existing sessions on deployment. Sign out on all devices from Music Studio or Video Review to revoke MapKAI sessions immediately. Cloudflare Access has its own identity session.

Verify that public pages load anonymously, both retired email routes return 410, and a signed-out request for the Founder confirmation page goes to Access. Test complete logins with synthetic identities using `node --test scripts/founder-*.test.mjs scripts/phase1-api-guards.test.mjs`. An actual owner must complete enrollment on their own device. Avoid rolling back to a build that accepts legacy Founder cookies.
