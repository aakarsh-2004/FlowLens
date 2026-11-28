import { test, expect } from "@playwright/test";
const user = {
  id: "user-1",
  name: "Alex Morgan",
  email: "alex@example.test",
  isAdmin: true,
  isActive: true,
};
const project = {
  id: "project-1",
  organization_id: "org-1",
  name: "Payment Platform",
  description:
    "A reliable payments experience, built for the next stage of growth.",
  start_date: "2026-11-01",
  end_date: "2026-12-20",
  isActive: true,
  _count: { projectMembers: 1, features: 0 },
};
const metrics = {
  health: "INSUFFICIENT_DATA",
  completion: null,
  totalIssues: null,
  blocked: [],
  overdue: [],
  wip: [],
  openPRs: [],
  stalePRs: [],
  actions: [],
  throughput: null,
  leadDays: null,
  cycleDays: null,
  mergeDays: null,
  asOf: "2026-11-28T12:00:00Z",
  version: 1,
  trend: [],
  sprints: [],
  definitions: {},
  missingDueDates: 0,
};
const state = {
  project,
  canManage: true,
  members: [
    {
      id: "member-1",
      user_id: user.id,
      user,
      project_role: "Engineer",
      allocation_pct: 100,
    },
  ],
  features: [],
  milestones: [],
  connections: [
    { id: "connection-1", provider: "GITHUB", state: "NEVER_SYNCED", runs: [] },
  ],
  records: [],
  links: [],
  activity: [],
  snapshots: [],
  alerts: [],
  metrics,
  settings: { stale_pr_days: 7, blocked_days: 3, assignment_limit: 5 },
};
test("sign-in screen is usable on a narrow viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Pick up where you left off." }),
  ).toBeVisible();
  await expect(page.getByLabel("Email address")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
});
test("portfolio, navigation and provider creation submit to the API", async ({
  page,
}) => {
  // Browser-only contract fixtures; the product never uses fallback demo responses.
  await page.addInitScript(() =>
    sessionStorage.setItem("flowlens-token", "test-token"),
  );
  let submitted: any;
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    let body: any = {};
    if (url.pathname.endsWith("/me")) body = { user };
    else if (url.pathname === "/api/v1/workspace")
      body = {
        projects: [project],
        organizations: [
          {
            id: "org-1",
            name: "Meridian Engineering",
            organization_relationships: [{ user_id: user.id, user }],
          },
        ],
        users: [user],
      };
    else if (url.pathname.endsWith("/workspace")) body = state;
    else if (url.pathname.endsWith("/records")) {
      submitted = route.request().postDataJSON();
      body = { id: "repository-1", ...submitted };
    }
    await route.fulfill({ json: body });
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "The bigger picture." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Payment Platform" }).click();
  await expect(
    page.getByRole("heading", { name: "Project overview" }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/overview-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Development", exact: true }).click();
  await page.getByLabel("Create source record").selectOption("REPOSITORY");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Stable external ID / issue key").fill("repo-1");
  await dialog.getByLabel("Title", { exact: true }).fill("payments-api");
  await dialog.getByLabel("Repository owner").fill("meridian");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog).not.toBeVisible();
  expect(submitted.kind).toBe("REPOSITORY");
  expect(submitted.details.owner).toBe("meridian");
  for (const label of [
    "Features",
    "Meetings",
    "Team",
    "Reports",
    "Activity",
    "Settings",
  ]) {
    await page
      .locator("nav")
      .getByRole("button", { name: label, exact: true })
      .click();
    await expect(page.locator("main h1")).toBeVisible();
  }
});

test("overlapping project loads are deduplicated and a successful retry clears the error", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("flowlens-token", "test-token"));
  let projectReads = 0;
  let failedWindow = false;
  await page.route("**/api/v1/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/me")) return route.fulfill({ json: { user } });
    if (url.pathname === "/api/v1/workspace") return route.fulfill({ json: { projects: [project], organizations: [], users: [] } });
    if (url.pathname.endsWith("/workspace")) {
      projectReads++;
      await new Promise(resolve => setTimeout(resolve, 250));
      if (url.searchParams.get("days") === "7" && !failedWindow) {
        failedWindow = true;
        return route.fulfill({ status: 500, json: { error: "Temporary database failure" } });
      }
      return route.fulfill({ json: state });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Payment Platform" }).click();
  await expect(page.getByText("0 of 1 sources synced")).toBeVisible();
  expect(projectReads).toBe(1);
  await page.locator("nav").getByRole("button", { name: "Reports", exact: true }).click();
  await page.getByLabel("Reporting window").selectOption("7");
  await expect(page.getByRole("alert")).toHaveText(/Temporary database failure/);
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByText("0 of 1 sources synced")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByLabel("Reporting window")).toHaveValue("7");
  expect(projectReads).toBe(3);
});
