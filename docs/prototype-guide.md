# Running the FlowLens prototype

The UI is a React application in `client/`; Express and Prisma remain in `api/`.
All source records are fictional records created inside FlowLens. No provider
credentials, official APIs, webhooks, background workers or scheduled jobs are used.

## Start

1. Start PostgreSQL with your existing setup. Alternatively, set
   `POSTGRES_PASSWORD` and run `docker compose up -d` from the repository root.
2. Configure `api/.env` from `api/.env.example`. For Compose, use
   `postgresql://flowlens:<your-password>@localhost:5432/flowlens` as `DATABASE_URL`.
   Generate `JWT_SECRET` with Node's `crypto.randomBytes(32).toString('hex')`.
3. In `api/`, run `pnpm install`, `pnpm exec prisma migrate deploy`, then
   `pnpm exec prisma generate`.
4. Optional demo: set `DEMO_PASSWORD` to a chosen password of 12–72 UTF-8 bytes,
   then run `pnpm demo:seed`. It creates two clearly marked demo projects and five
   demo users. Sign in as `admin@flowlens.demo` with your chosen password.
   Re-running the script preserves existing records and passwords; it never wipes
   a database. Demo emails belonging to non-demo users are rejected.
5. Run `pnpm dev` in `api/`. Run `npm install` and `npm run dev` in `client/`.
   On PowerShell with script execution disabled, use `npm.cmd`.
6. Open the Vite URL. The API defaults to port 3000. Override it with
   `client/.env` using the documented `VITE_API_URL`.

## Demonstration

- Portfolio → select Payment Platform → inspect project delivery and warnings.
- Jira → add a Jira project, then issues and a sprint. Assignees are explicitly
  selected from internal project members. No username guessing occurs.
- Development → create a repository, then a PR, commits and reviews. Open a PR
  and choose **Link related work** to reference an issue or contain a commit.
  Every link requires a reason; unlinking records leaves an activity event.
- Meetings → create a Calendar event, actual Meet session, notes/transcript
  artifact, decisions and action items. An action can explicitly reference a Jira
  issue. A missing transcript remains unavailable; the app invents no summary.
- Settings → create the four source connections. Manual **Sync now** copies
  staged records into the reporting view, records run state/count, computes
  deterministic metrics, captures a snapshot and evaluates risk alerts.
- Edit a synced issue to Blocked. Before sync the staged state is visible to
  admins, but report calculations retain the synced version. Sync Jira and see
  the changed metric, timeline and warning. Repeating the same sync processes
  zero unchanged records and does not duplicate source objects.
- Team → select a person to inspect assignments and requested reviews.
- Reports → select 7/30/90 days, inspect metric definitions, sprint baselines,
  immutable saved snapshots, and download a CSV.
- Features → edit features/milestones and associate work explicitly. Project
  administration retains the previously agreed global/scoped admin permissions.

## Privacy and data semantics

Project members can read only assigned projects; organization admins can read
their organization's projects. Provider mutations require global or scoped
organization-admin access. Public signup cannot grant privileges.
Private/Busy calendar events show only busy intervals to people outside their
organizer/attendee list. This rule follows linked conferences and artifacts,
including for global admins. Expired/unavailable artifact text is removed from
read responses. Shared snapshots exclude private meeting records.

Each connection is explicitly scoped to one project. JSONB provider details use
kind-specific Zod schemas; relational columns store project, connection, feature,
actor, stable external ID, timestamps and history. Reference validation rejects
cross-project links. Records are unique by connection, kind and external ID.

Dates are stored in UTC and rendered locally. Calendar records also retain the
source time zone. Metrics use distinct synced records, not activity counts.
No scope/history/baseline means unavailable, not fabricated zero. Descriptive
workload indicators do not rank employees or estimate personal productivity.

Disconnect is reversible: it hides current source records from workspace reads
and future calculations while retaining historical snapshots and audit entries.
No provider secrets or real private meeting data are involved. A production
retention/deletion policy is outside this prototype.

## API additions

All routes use `/api/v1` and existing JWT Bearer authentication.

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/workspace` | Authorized organizations, projects, and safe member identities |
| GET | `/projects/:id/workspace?days=30` | Scoped dashboard, records, metrics, history and settings |
| GET | `/projects/:id/records` | Search/paginate by page, limit, q, kind, status, user_id, feature_id |
| POST | `/projects/:id/connections` | Create one simulated provider connection |
| PATCH | `/projects/:id/connections/:connectionId` | Disconnect/reconnect |
| POST | `/projects/:id/connections/:connectionId/sync` | Manually process staged records |
| POST | `/projects/:id/records` | Create a validated staged source record |
| PUT | `/projects/:id/records/:recordId` | Replace editable source fields; preserve identity/history |
| POST | `/projects/:id/links` | Create/correct an explicit typed relationship with evidence |
| DELETE | `/projects/:id/links/:linkId` | Remove relationship with an audit event |
| GET | `/projects/:id/suggestions` | Preview validated Jira references in PR titles/branches |
| PATCH | `/projects/:id/settings` | Change project warning thresholds |
| PATCH | `/projects/:id/members/:userId/allocation` | Change declared allocation percentage |
| POST | `/projects/:id/alerts/:alertId/acknowledge` | Acknowledge a risk signal |

Record creation payloads include `connection_id`, `external_id`, `kind`, `title`,
`status`, optional `user_id`, optional `feature_id` and kind-specific `details`.
See `api/src/modules/workspace/workspace.schema.ts` for the exact field contract;
the dashboard forms expose these fields without asking users to write JSON.

## Verification and boundaries

Backend: `pnpm test`, `pnpm build`, and (with migrated PostgreSQL)
`pnpm test:integration`. Frontend: `npm run build`; `npx playwright test` uses
installed Chrome. Browser contract tests mock backend responses explicitly and
are not a substitute for PostgreSQL integration tests.

Prototype adaptations: one project per source connection; provider-specific
details live in validated JSONB instead of many provider tables; no automatic
source imports; no real OAuth/webhook/queue/retry infrastructure; no LLM or
predictive delivery promises. Saved metrics are formula-versioned. CSV export is
provided; PDF export and a production deployment are deferred. Workspace
aggregates load the bounded prototype dataset; the record-list endpoint is
paginated, while server-side pagination of all aggregate panels remains future
scaling work.

Implementation-session checks: Prisma schema validation, backend and demo-script
type checking, both production builds, 23 auth/metric/privacy tests, and two Chrome
browser contract tests passed. The latter check mobile sign-in, navigation, and a
repository form submission against explicit test fixtures. After the database URL
was updated, all three migrations were applied successfully and all 20 PostgreSQL
integration tests passed, including the manual-provider workflow, unchanged sync
replay, authorization, partial edits, and inherited private-meeting visibility.
Browser fixtures remain separate from these database checks.

The demo was subsequently seeded and checked against the configured database:
two demo projects, five shared demo users, 29 synced source records per project,
and all four provider connections ready. The demo login was also verified.
The generated demo password is stored as `DEMO_PASSWORD` in the ignored
`api/.env`; it is not printed by the scripts. Run `pnpm demo:verify` in `api/`
to repeat these read-only login and dashboard checks.
