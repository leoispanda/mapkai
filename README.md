# MapKAI

MapKAI maps knowledge with AI into a living knowledge atlas.

Question-bank authoring and revisions follow [MapKAI Question Bank Principles](docs/mapkai-question-bank-principles.zh.md).
For GPT generation, provide those principles together with the [existing Map question reference](MAPKAI_QUESTION_BANK_FOR_GPT.txt); its old items are deduplication material, not approved writing examples. Explore's 20 preference questions use the separate rules in the principles document.
The [complete bilingual v2 candidate bank](question-banks/v2-2026-10-03/README.zh.md) contains the revised Explore 20 and Map 132, with blueprints and review records. It is editorially reviewed and awaiting user trials and website integration. Include it when deduplicating future candidates.


## Local Development

```bash
node server.js
```

Open:

```text
http://127.0.0.1:3000
```

Email sign-in has been retired. The local server and Cloudflare Pages return HTTP 410 for `/api/auth/start` and `/api/auth/verify`. Neither route sends mail or issues a session.

## Cloudflare Deployment

MapKAI is set up for Cloudflare Pages:

- Static site output: `public`
- Pages Functions: `functions/`
- Config: `wrangler.toml`

Configure Founder access and PDC sessions in Cloudflare Pages. PDC uses `AUTH_SECRET` as a fallback if `MAPKAI_PDC_SESSION_SECRET` is unset.

```bash
AUTH_SECRET=generate_a_long_random_secret
MAPKAI_FOUNDER_ACCESS_CODE=generate_a_private_founder_code
MAPKAI_PDC_SESSION_SECRET=generate_a_long_random_secret
MAPKAI_FOUNDER_ACCESS_AUD=access_application_audience
MAPKAI_FOUNDER_ACCESS_ISSUER=https://your-team.cloudflareaccess.com
MAPKAI_FOUNDER_ACCESS_EMAIL=verified_owner_email
```

Keep these values in production secrets. See [Founder sign-in and preview isolation](docs/mapkai-deployment-policy.md#founder-sign-in-and-preview-isolation) before changing an Access application.

### Public Astra PDC

The advanced council is the default. Astra simulates nine personal or company perspectives. Members present positions in A, then challenge and defend specific arguments before casting contribution and concern votes in B. A tie for the most concern votes can trigger a debate and revote (PK) when more than three members remain. The visitor chooses each next phase, the recap and a separate optional decision review. Each of these steps uses the shared budget.

Continuations, recaps and reviews include the full prior dialogue, vote reasons, phase summaries and active conditions. The page keeps the transcript in memory and offers a local TXT export. Questions allow 8,000 characters and each follow-up allows 4,000. The client warns as the session approaches the 192 KiB request limit. Oversized requests fail explicitly, preserving the transcript for export.

Anyone can open [PDC with GPT-6.3 Astra](https://www.mapkai.com/toolbox/pdc/session) without an account. All live meetings use `/api/pdc/astra` and the server-side `openai_free_credit_key` secret. The former `/api/pdc/start` endpoint returns HTTP 410. If Astra is unavailable, the meeting stops without switching models or credentials. The prepared demo makes no model calls. The browser keeps a random receipt key and meeting ID in tab storage to restore the most recent receipt. Requests without these identifiers receive only site-wide totals.

All Astra meetings share $10 per UTC day. D1 reserves a conservative estimate before each model call, including repairs. If there is too little left to cover the next request, generation stops and the page displays the daily limit notice. Reported tokens and [standard pricing](https://developers.openai.com/api/docs/models/gpt-6.3-astra) determine the estimated charge. A missing receipt holds its reservation against the original day. The allowance resets at 00:00 UTC without deleting records. Meeting totals include calls made across midnight. The daily budget is independent of OpenAI account credits.

The EMBA Club application form can still send notifications through Resend after a successful save. Configure `RESEND_API_KEY` and `EMAIL_FROM` for those notifications. An optional `ADMIN_EMAIL` receives a copy.

Build settings in Cloudflare Pages:

- Framework preset: None
- Build command: leave empty
- Build output directory: `public`

## Publishing without regressions

The current production website and its editable sources are synchronized to the approved v0.1.291 release. Follow the [deployment policy](docs/mapkai-deployment-policy.md) before publishing; a newer direct-upload production release must be synchronized into Git before a website push.

Question-bank candidates and documentation-only pushes now skip the Cloudflare website build. The canonical bilingual framework story inputs are in `content/framework-stories/`; `npm run build` works without raw review directories. See the [restoration evidence](docs/releases/mapkai-restoration-2026-10-04.json).
