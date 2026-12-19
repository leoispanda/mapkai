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

### Founder PDC trial

Sign in at `/factory-review` on www.mapkai.com and use the Astra link in the private library. The server verifies the Founder session for both generation and billing. The trial uses the production `openai_free_credit_key` secret with GPT-6.3 Astra. Public PDC remains on Gemini.

All Astra meetings share a $10 budget in `MAPKAI_DB`. Before each model call, including repairs, the server reserves a conservative estimate. It then uses reported tokens and [standard pricing](https://developers.openai.com/api/docs/models/gpt-6.3-astra) to estimate the charge. If the next call cannot fit, generation stops. A missing usage receipt leaves the reservation in place for reconciliation against OpenAI usage. The trial balance is independent of account credits. Do not clear the ledger during a deployment.

The EMBA Club application form can still send notifications through Resend after a successful save. Configure `RESEND_API_KEY` and `EMAIL_FROM` for those notifications. An optional `ADMIN_EMAIL` receives a copy.

Build settings in Cloudflare Pages:

- Framework preset: None
- Build command: leave empty
- Build output directory: `public`

## Publishing without regressions

The current production website and its editable sources are synchronized to the approved v0.1.291 release. Follow the [deployment policy](docs/mapkai-deployment-policy.md) before publishing; a newer direct-upload production release must be synchronized into Git before a website push.

Question-bank candidates and documentation-only pushes now skip the Cloudflare website build. The canonical bilingual framework story inputs are in `content/framework-stories/`; `npm run build` works without raw review directories. See the [restoration evidence](docs/releases/mapkai-restoration-2026-10-04.json).
