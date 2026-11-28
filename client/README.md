# FlowLens frontend

The frontend is a React and TypeScript app built with Vite. It renders the project portfolio, overview, provider workspaces, team view, reports, activity, and settings.

## Run locally

```sh
cd client
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173). Start the API separately using the [local setup guide](../docs/prototype-guide.md). The default API URL is `http://localhost:3000/api/v1`. Copy `.env.example` to `.env` if you need to override it. In PowerShell, use `npm.cmd` if the npm script shim is blocked.

## Make a change

- `src/App.tsx` contains navigation, workspace views, forms, and sign-in.
- `src/lib/forms.ts` maps record kinds to fields in the provider editors. Keep it aligned with [the backend record schema](../api/src/modules/workspace/workspace.schema.ts).
- `src/lib/api.ts` sends API requests with the current Bearer token and shares duplicate reads while they are in progress.
- `src/App.css` styles the dashboard and sign-in screens.

```sh
npm run build
npx playwright test
```

The build writes `dist/`. The browser suite uses installed Chrome and mocks API responses. Use the API integration suite to verify PostgreSQL behavior.

For EC2, [the production environment file](.env.production) points the browser to `https://api.flowlens.aakarshh.xyz/api/v1`. This value is built into the bundle. Rebuild whenever it changes. PM2 serves the built files behind Nginx. Follow the [EC2 deployment runbook](../deploy/ec2/README.md).
