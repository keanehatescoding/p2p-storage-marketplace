# Peer-to-peer storage marketplace

- **Concept:** An asset-light marketplace matching people with spare space (a garage, a spare room, unused warehouse corners) to people needing short- or medium-term storage — distinct from operating a storage facility yourself.
- **Origin:** Neighbor.com (US), a VC-backed peer-to-peer storage marketplace.
- **Kenya landscape:** Kenya's existing self-storage players — Storage Central (raised a $20M+ expansion round, opened its first facility on Mombasa Road in 2020) and Crown Relo — are capital-heavy facility operators who build and own warehouses. A 2017 industry account confirmed that before Storage Central, "there were no self-storage operators in Kenya" at all, only moving/security companies. The asset-light marketplace variant — matching existing spare space rather than building new facilities — has not been tried.
- **Opportunity:** A genuinely low-capital alternative to the facility-building model already being pursued by well-funded operators.
- **Target customers:** Urban apartment dwellers downsizing or moving, SMEs needing overflow inventory space (hosts = anyone with spare garage/room space to rent out).
- **Revenue model:** Commission/take-rate on each booking, with an optional insurance upsell for stored goods.
- **Difficulty:** Low–Medium — primarily a trust-and-safety/marketplace product (listings, verification, payments); no facility capex required.
- **Scalability:** Medium — works best in dense urban markets with genuine space scarcity (Nairobi, Mombasa).
- **Risks:** Trust is the core challenge on both sides (hosts worried about goods causing problems, seekers worried about security); needs a strong verification and insurance layer to feel safe.
- **MVP:** A simple two-sided listing site for one Nairobi neighborhood, monthly bookings, with M-Pesa payment coordinated manually at first.

---

Source: `PROJECTS.md` (Online Business Models: Proven Abroad, Underdeveloped in Kenya).


---

## Stack & dev

Scaffolded as a Next.js 16 + Drizzle (Postgres) app, matching the stack used in `odpc-compliance-saas`. The schema in `src/db/schema.ts` is the current source of truth for the data model; UI, auth and payment integrations are not yet wired up.

```
npm install
# point .env at a Postgres instance, see .env.example
npm run db:generate   # drizzle-kit: emit SQL migrations from the schema
npm run db:migrate    # apply migrations from ./drizzle
npm run dev           # Next.js dev server on :3000
```

Migration `0001_reviews_rating_range` first archives any pre-existing reviews
whose rating is outside 1..5 into `reviews_invalid_rating_archive` (including
the original body and creation time), then removes them from `reviews` in the
same statement, then adds the CHECK constraint as `NOT VALID`. Migration
`0002_validate_reviews_rating_range` validates it in a separate transaction so
the exclusive lock is not held during the validating scan. Valid ratings are
untouched and no invalid value is silently rewritten; audit the rows with
`SELECT id, rating FROM reviews WHERE rating NOT BETWEEN 1 AND 5;` before
applying it to a database with existing data.

Migration `0009_bookings_no_overlap` installs the `btree_gist` extension and an
exclusion constraint so no two `accepted`/`active` bookings of one listing can
overlap in date range (an open-ended booking blocks every later one). It
cannot be added `NOT VALID`, and overlapping committed bookings are a real
conflict between two renters, so the migration fails rather than guessing
which to cancel. Run the audit query in that migration and resolve any rows by
hand before deploying it to a database with existing bookings.

What is here:
- `src/db/schema.ts` — Drizzle Postgres schema specific to this domain
- `src/db/index.ts` — pooled `pg` + Drizzle client
- `src/app/layout.tsx`, `src/app/page.tsx` — root layout and a homepage that lists published listings
- `drizzle.config.ts`, `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `postcss.config.mjs`
- `src/app/globals.css`, `.gitignore`, `.env.example`

What is still a stub:
- App routes/UI — only the homepage exists; listing detail, host dashboard, booking and auth routes are still to come (see the `odpc-compliance-saas` sibling for a working reference).
- Auth (sessions, password reset, email verify) — copy and adapt the `lib/session.ts`, `lib/password.ts`, `lib/email-verification.ts` set from `odpc-compliance-saas`.
- Payments (M-Pesa Daraja / Paystack / card) — stack-specific, add per project.
- Seed data in `scripts/seed.ts` — placeholder only.

## Deploying

Railway deploys this service from `master`. `.railway/railway.ts` is the source
of truth for the environment: apply it with `railway config apply`. It builds
with Railpack, runs `npm run db:migrate` before each deploy, and checks
`/api/health` (which queries Postgres, not just the app process) before
routing traffic to the new version.

Set secrets on Railway itself, never in the repository:

```
railway variables --service p2p-storage-marketplace --set APP_URL=https://<your-public-host>
```

`DATABASE_URL` is injected from the Postgres service declared in `railway.ts`.

To run the same shape locally: `docker compose up --wait db`, then put
`DATABASE_URL=postgres://app:app@localhost:5432/app` in `.env`, run
`npm run db:migrate` and `npm run dev`. `docker compose down` keeps the data
volume; add `-v` to remove it.

For a self-hosted container deployment, `docker build -t p2p-storage-marketplace .` produces a
production image that applies migrations and then starts the app. Its
`HEALTHCHECK` uses the same `/api/health` endpoint.
