# FlowLens architecture

Read this after [running the demo](prototype-guide.md). This guide follows what happens when you sign in, open a project, and sync a source.

## 1. Know which layer does what

| Layer | Responsibility | Where to start |
| --- | --- | --- |
| React, TypeScript, and Vite | Render the dashboard, forms, charts, and reports | [App.tsx](../client/src/App.tsx) |
| Browser API client | Send JSON and the current Bearer token, share identical requests in progress, and clear expired sessions | [api.ts](../client/src/lib/api.ts) |
| Express and Zod | Accept requests, verify access, and validate input before writing data | [app.ts](../api/src/app.ts) and [workspace routes](../api/src/modules/workspace/workspace.routes.ts) |
| Workspace service | Read project data, stage records, sync sources, validate links, and apply meeting privacy | [workspace.service.ts](../api/src/modules/workspace/workspace.service.ts) |
| Metrics | Calculate project health, delivery and review metrics, and alert evidence | [metrics.ts](../api/src/modules/workspace/metrics.ts) |
| Prisma and PostgreSQL | Read and write relational data and enforce database constraints | [Prisma schema](../api/prisma/schema.prisma) |

Local development runs Vite and Express in separate terminals. The [EC2 setup](../deploy/ec2/README.md) serves the built React files and compiled Express API with PM2 behind Nginx. Both use PostgreSQL. The hosted setup gets its PostgreSQL database from Neon.

## 2. Follow a sign-in and a project request

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as Express API
    participant P as PostgreSQL
    B->>A: POST /api/v1/auth/login
    A->>P: Look up the normalized email
    P-->>A: User record and password hash
    A->>A: Verify bcrypt hash and sign JWT
    A-->>B: Token and user profile
    B->>B: Store token in sessionStorage
    B->>A: GET /api/v1/projects/:id/workspace with Bearer token
    A->>A: Verify token and expiry
    A->>P: Load active user and check project access
    A->>P: Read the project's records, links, and reports
    A->>A: Apply visibility rules and calculate metrics
    A-->>B: Project workspace JSON
```

The token identifies the user for 15 minutes. For a workspace request, Express loads the active user and checks current permissions in the database. A signed token alone gives no access to a project. Passwords are stored as bcrypt hashes. Sign-out removes the browser token.

The portfolio and project view can ask for the same data at the same time. The browser shares identical GET requests while they are in progress. The server also shares the underlying in-flight project reads by project ID after checking access for each request. The response still applies each viewer's permissions and meeting visibility. Completed reads and failures are cleared so a later request reads fresh data. The project view offers **Retry** when a request fails.

| Role | Project access | Write access |
| --- | --- | --- |
| Global admin | All projects | Manage organizations and their memberships, and manage projects, records, links, and settings |
| Organization admin | Projects in the organization they administer | Manage projects, project membership, and source data within that organization |
| Member, guest, or project manager without an admin flag | Projects where they are assigned and belong to the organization | Read permitted project data |

The `PROJECT_MANAGER` project role and a person's title are labels for their work. Global and organization admin flags control the administrative routes.

## 3. Understand how the records fit together

```mermaid
erDiagram
    ORGANIZATION ||--o{ ORGANIZATION_MEMBERSHIP : has
    USER ||--o{ ORGANIZATION_MEMBERSHIP : joins
    ORGANIZATION ||--o{ PROJECT : owns
    PROJECT ||--o{ PROJECT_MEMBERSHIP : has
    USER ||--o{ PROJECT_MEMBERSHIP : joins
    PROJECT ||--o{ FEATURE : contains
    FEATURE o|--o{ FEATURE : parents
    FEATURE ||--o{ MILESTONE : tracks
    USER ||--o{ FEATURE : owns
    PROJECT ||--o{ SOURCE_CONNECTION : configures
    SOURCE_CONNECTION ||--o{ SOURCE_RECORD : holds
    SOURCE_CONNECTION ||--o{ SYNC_RUN : logs
    FEATURE o|--o{ SOURCE_RECORD : groups
    USER o|--o{ SOURCE_RECORD : owns
    SOURCE_RECORD ||--o{ RECORD_LINK : source
    SOURCE_RECORD ||--o{ RECORD_LINK : target
    PROJECT ||--o{ METRIC_SNAPSHOT : saves
    PROJECT ||--o{ RISK_ALERT : raises
    PROJECT ||--o{ ACTIVITY_EVENT : records
```

Read the diagram from left to right. For example, one project can contain many features. A user can join multiple projects through separate membership rows. The same user can have a different declared allocation in each project. Feature hierarchies stay within one project and reject parent cycles.

Every source connection belongs to one project. A project can have one connection per provider. A source record has a shared set of fields such as its title, status, project, owner, and external ID. Provider-specific values, such as a PR branch or meeting time, are stored as validated JSON in the record's `details` field. Its external ID is unique within the connection and record kind.

The dashboard formats timestamps in the browser's local time zone. Calendar records also keep the event's source time zone.

```mermaid
flowchart LR
    RP["GitHub repository"] --> PR["Pull request"]
    RP --> CM["Commit"]
    PR --> RV["Review"]
    PR -->|contains| CM
    PR -->|references| Issue["Jira issue"]
    JR["Jira project"] --> Issue
    JR --> SP["Sprint"]
    SP -.->|optional issue membership| Issue
    EV["Calendar event"] --> MS["Meet session"]
    MS --> Artifact["Artifact, decision, or action"]
    Artifact -.->|action can follow up on issue| Issue
```

When you create a PR or Meet session, pick its parent record in the form. Supplemental links, such as a PR referencing an issue, record the relation and the admin's reason. Link creation validates record kinds and project scope. PR-to-commit links also require the same repository.

## 4. Manual sync

```mermaid
flowchart TD
    Edit["Admin saves or edits a source record"] --> Stage["Record is staged with its latest fields and status history"]
    Stage --> Sync["Admin selects Sync now"]
    Sync --> Copy["Copy changed records into their synced view"]
    Copy --> Log["Record the run and source freshness"]
    Copy --> Calculate["Evaluate project metrics and alerts"]
    Calculate --> Save["Save a shared metric snapshot and alert evidence"]
    Save --> UI["Refresh overview and reports"]
```

An admin can see staged changes in the workspaces. Other project viewers use the synced copy of a record. The dashboard uses synced source records for its current metrics. Repeating a sync without edits reports zero changed source records. The run is still logged and reporting can produce a new snapshot. The application runs sync on request.

When you disconnect a source, the workspace hides its current records and leaves past snapshots and activity available. Reconnect it to make the source available again and run a sync to publish pending changes. Calendar events marked private or busy show a busy interval to viewers outside the owner and attendee list. The same visibility rule applies to linked sessions and artifacts, including for global admins. Expired or unavailable artifact content is excluded from read responses. Shared snapshots exclude private meeting records.

## 5. Read the dashboard numbers

| Metric | How to read it |
| --- | --- |
| Issue completion | Done synced issues divided by all synced issues in project scope. No synced issue scope shows as unavailable |
| Throughput | Issues currently done with a recorded completion in the selected window |
| Lead and cycle time | Days from issue creation or first active transition, respectively, to completion. Missing transitions are excluded |
| Open and stale PRs | Open, non-draft PRs. A stale PR has aged past the configured threshold since its synced update |
| Sprint commitments | Done, added, and removed items compared with the saved commitments. A null baseline is unavailable and an empty baseline is a real zero |
| Health | Insufficient data without synced issues. Otherwise, late active milestones make the project delayed. Blocked or overdue issues or stale PRs make it at risk |
| Alerts | Evidence linked to a rule such as overdue work, aged blockers, stale PRs, late milestones, or assignment concentration |
| Allocation | The percentage entered for a project member. It measures declared capacity |

Current workspace metrics are calculated when the API reads the project. Saved snapshots capture calculations from a sync and include a time window and formula version. The daily completion chart uses up to 30 days of points. The report selector can use a longer window for other metrics. Many counts return evidence IDs so the UI can open supporting records. Team workload describes assignments, review requests, and declared capacity.

Continue with the [API reference](../api/README.md) for exact routes and payloads or the [EC2 runbook](../deploy/ec2/README.md) for the request path in production.
