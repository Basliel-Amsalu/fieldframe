# Fieldframe

**Ask with intention.** A full-stack form studio for composing questions, publishing a link, and reviewing answers with their original context. The interface is React and TypeScript; a Cloudflare Worker owns the API and D1 stores forms and responses. The design uses paper, ink, ultramarine and vermilion so it has its own identity in the portfolio.

## What works

- Create up to 20 forms in a browser-bound seven-day demo workspace.
- Add short, long and single-choice questions; mark them required; show a later question only when an earlier choice matches an option.
- Preview the respondent view while editing. Save drafts with revision checks so another tab cannot silently overwrite them.
- Publish a fixed snapshot to a public link, edit a private draft, publish a new revision, unpublish, archive and restore.
- Accept anonymous responses only for the current published revision. Validate answers and conditional visibility on the server. A submission key acknowledges safe retries without creating duplicate responses.
- Review responses beside the exact question revision that collected them. Export revision-aware long-form CSV with spreadsheet formula escaping.
- Keep the demo bounded to 20 responses per form per UTC day and 100 responses per form total.

No account, payment card, AI credential or email integration is required. This is a portfolio demonstration, not a production identity system. The studio session is an opaque HttpOnly cookie for this browser only, with no password or recovery. Do not use the public form to collect personal or sensitive information. A workspace and its published links become inaccessible after seven days; expired rows are deleted in bounded batches as new workspaces open, so deletion timing is not guaranteed when the site is idle. Export needed answers before expiry.

## Local development

Requires Node.js 22.13 or newer. The local adapter uses Node's experimental SQLite interface and the same SQL as D1.

```sh
npm ci --no-audit --no-fund
npm test
npm run build
npm run dev
```

Open `http://127.0.0.1:4188`. The local server stores data in ignored `.data/fieldframe.sqlite`. Browser tests should use fictional forms and answers. `npm test` uses isolated in-memory databases and makes no provider calls. The local server serves the production build; rerun `npm run build` after changing the interface.

## Free deployment

`wrangler.jsonc` is configured for one Cloudflare Worker, static SPA assets and a D1 database. Set its `database_id` to a dedicated D1 Free database, then run:

```sh
npx wrangler d1 migrations apply fieldframe --remote
npm run build
npx wrangler deploy
```

The Worker serves the React app and same-origin API from one free deployment. A Cloudflare account with Workers and D1 access is required; no paid resource is needed. Check the account's current Free quotas before live use. A deploy does not seed real users, publish a form, or submit a response. The owner must create any demo form through the UI. Use the local author configured in Git for every commit.

## Storage and trust boundaries

`workspaces` and hashed `sessions` scope owner APIs. Published form links carry an unguessable random token; only the published question snapshot is public. Owner requests require the browser's same-origin `Origin` on writes. All SQL is parameterized. Responses, exports and draft editing require the workspace cookie; a public token never grants owner access. The database owns form and response caps, and a conditional SQL insert prevents a concurrent over-cap response. The browser never stores a bearer token in localStorage.

Publishing stores a snapshot in `form_versions`. Each `responses` row references that revision, so changing a question later cannot rewrite the meaning of a historical answer. Anonymous respondents cannot edit or delete a submitted response in this demo. The owner can unpublish or archive but cannot erase individual responses in the current UI. Do not advertise this as compliant with a real organization's retention or deletion policy.

See [DESIGN.md](DESIGN.md) for the visual direction.
