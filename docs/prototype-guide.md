# Run and explore FlowLens

Use this guide to get a local copy running, load example data, and see how an issue makes its way from entry to the dashboard. The [EC2 runbook](../deploy/ec2/README.md) covers the hosted setup.

## 1. Choose a database

Install Node.js 24 and pnpm 10.33.0. npm comes with Node.js.

```sh
node --version
npm install -g pnpm@10.33.0
pnpm --version
```

Choose one PostgreSQL database for development. A Neon connection string is enough if you already have a development database. Keep the SSL options in the URL from Neon.

To run PostgreSQL locally with Docker Compose, set `POSTGRES_PASSWORD` in your terminal and start the database from the repository root. On Windows PowerShell, use `$env:POSTGRES_PASSWORD = 'choose-a-local-password'` to set the variable.

```sh
export POSTGRES_PASSWORD='choose-a-local-password'
docker compose up -d postgres
docker compose ps
```

The Compose service creates a database named `flowlens` with a user named `flowlens`. It uses port `5432` and stores data in a named volume. For the example above, the URL would be `postgresql://flowlens:choose-a-local-password@localhost:5432/flowlens`. Percent-encode reserved URL characters if your password contains them.

## 2. Configure and start the API

Copy [the API environment example](../api/.env.example) to `api/.env`. Generate a new signing secret with this command and paste it into your local file.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

| Key | What to put in it |
| --- | --- |
| `DATABASE_URL` | Your PostgreSQL connection string |
| `JWT_SECRET` | Your generated secret, at least 32 bytes |
| `PORT` | `3000` for the local setup |
| `CLIENT_ORIGIN` | `http://localhost:5173` for the local frontend |
| `DEMO_PASSWORD` | Optional password for newly created demo accounts |

Use a different database URL for experiments if your hosted deployment already uses Neon. Both processes share the same data when they use the same URL. Git ignores `.env` files. Keep secrets in the API environment and use frontend `VITE_` settings only for values safe to ship to the browser.

In a terminal from the repository root:

```sh
cd api
pnpm install --frozen-lockfile --ignore-scripts
pnpm exec prisma migrate deploy
pnpm exec prisma generate
pnpm dev
```

A **migration** creates or updates database tables. `migrate deploy` applies pending files from `api/prisma/migrations/`. **Prisma Client** is the generated TypeScript interface used to query those tables. `prisma generate` writes it to `api/generated/prisma/`.

Open [the API health endpoint](http://localhost:3000/health) and expect `{"status":"ok"}`. This confirms Express started. Signing in and opening a project also checks database access.

## 3. Load the demo workspace

In `api/.env`, set `DEMO_PASSWORD` to a password with at least 12 characters and at most 72 UTF-8 bytes. From `api/`, run:

```sh
pnpm demo:seed
pnpm demo:verify
```

The seed creates two tagged projects, **Payment Platform** and **Developer Experience**, with five shared demo accounts and data from all four simulated sources. It syncs the records so reports are populated when you first sign in. Re-running the seed keeps existing demo records and passwords. The verifier signs in and reads the prepared projects without printing credentials.

If you reuse a seeded database, set `DEMO_PASSWORD` to the password originally used for the demo accounts so the verifier can sign in.

## 4. Open the React dashboard

In a second terminal from the repository root:

```sh
cd client
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173). Vite rebuilds the app as you edit the frontend. The local API defaults to `http://localhost:3000/api/v1`. If you change either address, update the corresponding `VITE_API_URL` in the frontend and `CLIENT_ORIGIN` in the API. For example, `localhost` and `127.0.0.1` are different browser origins.

For the demo, sign in as `admin@flowlens.demo` with the password used when the account was created. For a blank database, sign up first. To provision the first global admin, open Prisma Studio from `api/` with `pnpm exec prisma studio` and set the intended user's `isAdmin` flag in the database. Sign in and use **Create new** to add an organization, its members, and a project.

## 5. Walk through a project

1. **Portfolio** shows the projects you can access. Open **Payment Platform** to find completion, blockers, open PRs, and unresolved actions.
2. **Features** shows features and milestones. An admin can pick an active project member as a feature owner, add a child feature, and attach a milestone to one of the project's features.
3. **Settings** shows connections and sync history. If you are using a blank project, connect each simulated source you want to use here first.
4. **Jira** lets you create a Jira project, add issues, and organize them into a sprint. Edit a synced issue and set the status to **Blocked**. The change is staged. Return to **Settings** and run **Sync now** for Jira. Open **Overview** and check the blocked work count. A blocked-age alert uses the configured age threshold, so a newly blocked issue may appear in the count before it generates an alert.
5. **Development** lets you add a repository, PR, commit, and review. Open a PR and choose **Link related work** to reference a Jira issue or attach a commit from the same repository. Add a reason for the link. In **Settings**, select **Review Jira reference suggestions** to find matches for issue keys in PR titles and branches.
6. **Meetings** lets you add a Calendar event, link a Meet session, and record a note, transcript, decision, or action item. An action item can follow up on a Jira issue. A private event may appear as a busy interval to other project viewers.
7. **Team** shows project members, their assignments, review requests, and declared allocation. Pick a member to see their work. An authorized admin can edit that member's allocation.
8. **Reports** shows selectable 7-, 30-, and 90-day windows, sprint commitments, metric definitions, saved snapshots, and CSV export. **Activity** shows recorded changes such as syncs, record edits, and links.

For a deeper explanation of the staged and synced views, follow the [manual sync diagram](architecture.md#4-manual-sync). For field names and endpoints, use the [API reference](../api/README.md).

## 6. Check your changes

| From | Command | What it checks |
| --- | --- | --- |
| `api/` | `pnpm typecheck` | Backend and script types |
| `api/` | `pnpm test` | Authentication, metrics, privacy rules, and duplicate read handling |
| `api/` | `pnpm test:integration` | Authentication, permissions, and workspace behavior against PostgreSQL |
| `api/` | `pnpm build` | Prisma generation and backend compilation |
| `client/` | `npm run build` | Frontend TypeScript and production bundle |
| `client/` | `npx playwright test` | Chrome workflows with mocked API responses, including mobile sign-in and project loading |

Run database integration tests against a migrated development or test database. They create temporary fixtures. The browser suite uses installed Chrome and starts Vite when needed. Its mocked API calls let it check the UI independently of PostgreSQL.
