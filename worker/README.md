# Suggestions and reviews

A Cloudflare Worker that serves the built site and stores public suggestions in D1.

## Run it locally
```
(cd ../site && bun install && bun run build)
bun install && cp .dev.vars.example .dev.vars && bun run types
bunx wrangler d1 migrations apply gh-const --local
bunx wrangler d1 execute gh-const --local --command \
  "INSERT INTO reviewers (email, is_legal, is_admin) VALUES ('reviewer@example.test', 1, 1)"
bun run dev
```
Checks: `bun run check`, `bun run lint`, `bun run test` (build the site first; tests read its `targets.json`).

## Rules it enforces
- Legal suggestions need a source and two different legal reviewers. Community ones need one reviewer.
- One rejection closes a suggestion and needs a public reason.
- Pending and rejected text is never public.
- Approval does not edit the site. Update `data/`, rebuild, then an administrator marks it as published.

## Before going live
1. `wrangler d1 create gh-const`, put its id in `wrangler.jsonc`, apply migrations with `--remote`.
2. Create a Turnstile widget. Set `TURNSTILE_SITE_KEY` when building the site and
   `wrangler secret put TURNSTILE_SECRET_KEY` for the Worker.
3. Create a Cloudflare Access application covering `/review/*` and `/api/review/*`, then set
   `ACCESS_TEAM_DOMAIN` (`https://<team>.cloudflareaccess.com`) and `ACCESS_AUD`. Reviews stay closed until both are set.
4. Add each reviewer's email to the `reviewers` table.
