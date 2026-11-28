import { prisma } from "../src/lib/prisma.js";
import type {
  users as User,
  features as Feature,
} from "../generated/prisma/client.js";
import { hashPassword } from "../src/lib/password.js";
import {
  saveRecord,
  synchronize,
} from "../src/modules/workspace/workspace.service.js";
import {
  recordSchema,
  providers,
} from "../src/modules/workspace/workspace.schema.js";

const password = process.env.DEMO_PASSWORD;
if (!password || password.length < 12 || Buffer.byteLength(password) > 72)
  throw new Error("Set DEMO_PASSWORD to 12–72 UTF-8 bytes before seeding");
const at = (days: number) =>
  new Date(Date.now() + days * 86400000).toISOString();
try {
  const names = [
    "Alex Morgan",
    "Priya Sharma",
    "James Chen",
    "Sofia Rossi",
    "Rahul Mehta",
  ];
  const users: User[] = [];
  for (let index = 0; index < names.length; index++) {
    const email =
      index === 0 ? "admin@flowlens.demo" : `member${index}@flowlens.demo`;
    const existing = await prisma.users.findUnique({ where: { email } });
    if (existing && !existing.name.startsWith("[Demo]"))
      throw new Error(
        "Demo email already belongs to a non-demo user; refusing to change it",
      );
    users.push(
      await prisma.users.upsert({
        where: { email },
        update: {},
        create: {
          name: `[Demo] ${names[index]}`,
          email,
          password: await hashPassword(password),
          isAdmin: index === 0,
        },
      }),
    );
  }
  let organization = await prisma.organizations.findFirst({
    where: { name: "[Demo] Meridian Engineering" },
  });
  organization ??= await prisma.organizations.create({
    data: { name: "[Demo] Meridian Engineering" },
  });
  for (const user of users)
    await prisma.organization_relationships.upsert({
      where: {
        organization_id_user_id: {
          organization_id: organization.id,
          user_id: user.id,
        },
      },
      update: {},
      create: {
        organization_id: organization.id,
        user_id: user.id,
        role: "Engineering",
        is_organization_admin: user.id === users[0]!.id,
      },
    });
  const actor = { id: users[0]!.id, isAdmin: true };
  for (const [index, title] of [
    "Payment Platform",
    "Developer Experience",
  ].entries()) {
    let project = await prisma.projects.findFirst({
      where: { organization_id: organization.id, name: `[Demo] ${title}` },
    });
    project ??= await prisma.projects.create({
      data: {
        organization_id: organization.id,
        name: `[Demo] ${title}`,
        description: index
          ? "Make the path from idea to production feel effortless."
          : "A reliable payments experience, built for the next stage of growth.",
        status: "IN_PROGRESS",
        start_date: new Date(at(-30)),
        end_date: new Date(at(21)),
      },
    });
    for (const user of users)
      await prisma.project_members.upsert({
        where: {
          project_id_user_id: { project_id: project.id, user_id: user.id },
        },
        update: {},
        create: {
          project_id: project.id,
          user_id: user.id,
          project_role: "Engineer",
          role: user.id === actor.id ? "PROJECT_MANAGER" : "MEMBER",
          allocation_pct: index ? 30 : 70,
        },
      });
    const featureNames = index
      ? ["Build pipeline", "Developer portal"]
      : ["Authentication", "Payment gateway", "Reconciliation"];
    const features: Feature[] = [];
    for (const name of featureNames) {
      let feature = await prisma.features.findFirst({
        where: { project_id: project.id, name },
      });
      feature ??= await prisma.features.create({
        data: {
          project_id: project.id,
          name,
          owner_id: users[1]!.id,
          status: "IN_PROGRESS",
          target_date: new Date(at(14)),
        },
      });
      features.push(feature);
    }
    if (!(await prisma.milestones.count({ where: { project_id: project.id } })))
      await prisma.milestones.create({
        data: {
          project_id: project.id,
          feature_id: features[0]!.id,
          name: "Internal beta",
          planned_at: new Date(at(7)),
        },
      });
    const connections: Record<string, string> = {};
    for (const provider of providers) {
      const connection = await prisma.source_connections.upsert({
        where: { project_id_provider: { project_id: project.id, provider } },
        update: {},
        create: {
          project_id: project.id,
          provider,
          name: `${title} · ${provider}`,
        },
      });
      connections[provider] = connection.id;
    }
    async function record(
      kind: string,
      externalId: string,
      title: string,
      status: string,
      details: any,
      userIndex = 1,
      featureIndex = 0,
    ) {
      const provider = [
        "REPOSITORY",
        "PULL_REQUEST",
        "COMMIT",
        "REVIEW",
      ].includes(kind)
        ? "GITHUB"
        : ["JIRA_PROJECT", "SPRINT", "ISSUE"].includes(kind)
          ? "JIRA"
          : kind === "EVENT"
            ? "CALENDAR"
            : "MEET";
      const connectionId = connections[provider]!;
      const existing = await prisma.source_records.findUnique({
        where: {
          connection_id_kind_external_id: {
            connection_id: connectionId,
            kind,
            external_id: externalId,
          },
        },
      });
      if (existing) return existing;
      return saveRecord(
        actor,
        project!.id,
        recordSchema.parse({
          connection_id: connectionId,
          kind,
          external_id: externalId,
          title,
          status,
          details,
          user_id: users[userIndex]!.id,
          feature_id: features[featureIndex % features.length]!.id,
          source_created_at: at(-20),
        }),
      );
    }
    const jira = await record(
      "JIRA_PROJECT",
      index ? "DX" : "PAY",
      title,
      "ACTIVE",
      { key: index ? "DX" : "PAY" },
    );
    const sprint = await record(
      "SPRINT",
      "sprint-01",
      "Sprint 08 · Foundations",
      "ACTIVE",
      {
        jira_project_id: jira.id,
        starts_at: at(-7),
        ends_at: at(7),
        committed_issue_ids: null,
      },
    );
    const issueTitles = [
      "Implement token refresh rotation",
      "Add payment idempotency keys",
      "Resolve gateway timeout handling",
      "Validate settlement webhooks",
      "Build account settings",
      "Configure audit trail",
      "Optimize transaction queries",
      "Add retry policy",
      "Write contract tests",
      "Update onboarding flow",
    ];
    const issues = [];
    for (let i = 0; i < 12; i++)
      issues.push(
        await record(
          "ISSUE",
          `${index ? "DX" : "PAY"}-${140 + i}`,
          issueTitles[i % issueTitles.length]!,
          ["DONE", "DONE", "ACTIVE", "BLOCKED", "REVIEW", "TODO"][i % 6]!,
          {
            jira_project_id: jira.id,
            issue_type: i % 4 ? "STORY" : "BUG",
            priority: i % 3 ? "MEDIUM" : "HIGH",
            due_at: at(i % 3 ? 7 : -2),
            points: (i % 3) + 2,
            sprint_id: sprint.id,
            blocked_reason:
              i % 6 === 3 ? "Waiting on the gateway contract" : "",
          },
          (i % 4) + 1,
          i,
        ),
      );
    const repo = await record(
      "REPOSITORY",
      "repo-api",
      index ? "developer-toolkit" : "payments-api",
      "ACTIVE",
      { owner: "meridian", default_branch: "main" },
    );
    for (let i = 0; i < 4; i++) {
      const pr = await record(
        "PULL_REQUEST",
        `#${84 + i}`,
        `${issues[i]!.external_id} · ${issueTitles[i]}`,
        i === 0 ? "MERGED" : "OPEN",
        {
          repository_id: repo.id,
          branch: `feat/${issues[i]!.external_id.toLowerCase()}`,
          draft: i === 3,
          reviewer_ids: [users[2]!.id],
          ready_at: at(-5),
          merged_at: i === 0 ? at(-1) : null,
          files_changed: i + 3,
        },
        (i % 4) + 1,
      );
      const commit = await record(
        "COMMIT",
        `a8f3b${i}c`,
        `Implement ${issueTitles[i]!.toLowerCase()}`,
        "COMMITTED",
        { repository_id: repo.id, sha: `a8f3b${i}c`, committed_at: at(-2) },
        (i % 4) + 1,
      );
      const { saveLink } =
        await import("../src/modules/workspace/workspace.service.js");
      await saveLink(actor, project.id, {
        source_id: pr.id,
        target_id: issues[i]!.id,
        relation: "REFERENCES",
        evidence: "Demo: explicit Jira reference confirmed by manager",
      });
      await saveLink(actor, project.id, {
        source_id: pr.id,
        target_id: commit.id,
        relation: "CONTAINS",
        evidence: "Demo: explicit PR commit membership",
      });
      if (!i)
        await record(
          "REVIEW",
          "review-01",
          "Approved payment contract",
          "APPROVED",
          { pull_request_id: pr.id, submitted_at: at(-2) },
          2,
        );
    }
    const event = await record(
      "EVENT",
      "design-review",
      "Gateway design review",
      "SCHEDULED",
      {
        starts_at: at(1),
        ends_at: new Date(Date.now() + 86400000 + 3600000).toISOString(),
        timezone: "Asia/Kolkata",
        visibility: "PROJECT",
        attendee_ids: users.map((u) => u.id),
        agenda:
          "Review the payment contract, discuss retries and confirm owners.",
      },
    );
    const conference = await record(
      "CONFERENCE",
      "design-review-session",
      "Gateway architecture session",
      "ENDED",
      {
        calendar_event_id: event.id,
        starts_at: at(-2),
        ends_at: new Date(Date.now() - 2 * 86400000 + 3600000).toISOString(),
      },
    );
    await record(
      "ARTIFACT",
      "meeting-notes",
      "Architecture review notes",
      "AVAILABLE",
      {
        conference_id: conference.id,
        artifact_type: "NOTES",
        availability: "AVAILABLE",
        content:
          "Decision: use idempotency keys for every payment request. Rahul will document retry semantics before the next review.",
      },
    );
    await record(
      "ACTION",
      "action-retry",
      "Document retry semantics",
      "TODO",
      {
        conference_id: conference.id,
        due_at: at(3),
        linked_issue_id: issues[2]!.id,
      },
      4,
    );
    await record(
      "DECISION",
      "decision-idempotency",
      "Use idempotency keys",
      "CONFIRMED",
      {
        conference_id: conference.id,
        notes: "All payment mutations use a client-supplied idempotency key.",
      },
    );
    for (const connectionId of Object.values(connections))
      await synchronize(actor, project.id, connectionId);
  }
  console.log(
    "Demo ready. Sign in as admin@flowlens.demo using the DEMO_PASSWORD you supplied. Existing demo passwords are never changed.",
  );
} finally {
  await prisma.$disconnect();
}
