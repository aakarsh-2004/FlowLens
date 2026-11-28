# FlowLens

FlowLens is a project delivery dashboard. It puts Jira issues, GitHub pull requests and reviews, calendar events, and meeting decisions in the same project view so you can see what shipped and what needs attention.

The current app is a working prototype with simulated Jira, GitHub, Google Calendar, and Google Meet workspaces. You create and edit records in FlowLens and click **Sync now** to publish changes to project reporting. The four sources run on the app’s own database.

```mermaid
flowchart LR
    User["Team member or admin"] --> UI["React dashboard"]
    UI -->|"JSON over HTTP + Bearer token"| API["Express API"]
    API -->|"Prisma queries"| DB[("PostgreSQL / Neon")]
    API -->|"Approved project data and metrics"| UI
```

## What you can do today

| Area | What works |
| --- | --- |
| Accounts and access | Sign up, sign in, and see only the projects your role allows |
| Organizations and projects | Create and edit organizations and projects, assign members, declare allocations, and manage features and milestones |
| Source workspaces | Create Jira projects, issues, and sprints, GitHub repositories, PRs, commits, and reviews, Calendar events, and Meet records |
| Related work | Link issues to features, PRs to issues and commits, and meeting follow-ups to issues |
| Delivery reporting | See issue completion, blockers, overdue work, review queues, sprint commitments, and saved snapshots. Export a CSV |
| Operations | Run manual syncs, check recent activity, set risk thresholds, and acknowledge alerts |

## Run it locally

1. Install Node.js 24, npm, and pnpm 10.33.0. Use an existing PostgreSQL database, a Neon development database, or the included Docker Compose service.
2. Copy `api/.env.example` to `api/.env`. Set `DATABASE_URL` and generate a fresh `JWT_SECRET`. The [local setup guide](docs/prototype-guide.md) shows exactly what to put in the file.
3. Start the API from the repository root.

   ```sh
   cd api
   pnpm install --frozen-lockfile --ignore-scripts
   pnpm exec prisma migrate deploy
   pnpm exec prisma generate
   pnpm dev
   ```

4. Open a second terminal at the repository root and start the frontend.

   ```sh
   cd client
   npm ci
   npm run dev
   ```

5. Open [the local dashboard](http://localhost:5173). The API health check is at [localhost:3000/health](http://localhost:3000/health). For a populated workspace and an admin account, follow the [demo setup](docs/prototype-guide.md#3-load-the-demo-workspace).

If PowerShell blocks the npm script shim, use `npm.cmd` for the frontend commands.

## Find what you need

| I want to… | Start here |
| --- | --- |
| Set up a database, load the demo, and try a full workflow | [Local setup and walkthrough](docs/prototype-guide.md) |
| Understand how the frontend, API, database, and manual sync fit together | [Architecture and data flow](docs/architecture.md) |
| Call the API or change a route | [API reference](api/README.md) |
| Work on the React app or run browser tests | [Frontend guide](client/README.md) |
| Deploy or update the EC2 instance | [EC2 deployment runbook](deploy/ec2/README.md) |

`client/` contains the Vite and React app. `api/` contains Express, validation, authentication, permissions, metrics, tests, and the Prisma schema and migrations. `deploy/ec2/` contains the PM2 and Nginx configuration used by the Ubuntu deployment.

The prototype uses manual records and manual sync. Live provider APIs, OAuth, webhooks, background sync, and an AI assistant are future work.
