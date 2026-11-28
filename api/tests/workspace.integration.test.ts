import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
process.env.JWT_SECRET ||= "workspace-integration-secret-minimum-32-bytes";
const { prisma } = await import("../src/lib/prisma.js");
const { saveRecord, synchronize, projectWorkspace, saveLink } =
  await import("../src/modules/workspace/workspace.service.js");
const { recordSchema } =
  await import("../src/modules/workspace/workspace.schema.js");

test("manual provider staging, sync replay, tenancy, links and calendar privacy", async () => {
  const adminId = randomUUID(),
    memberId = randomUUID(),
    projectId = randomUUID(),
    orgId = randomUUID();
  const actor = { id: adminId, isAdmin: true };
  try {
    await prisma.users.createMany({
      data: [adminId, memberId].map((id) => ({
        id,
        name: "Workspace integration",
        email: `workspace-${id}@example.test`,
        password: "test-fixture-only",
        isAdmin: id === adminId,
      })),
    });
    await prisma.organizations.create({
      data: { id: orgId, name: "Workspace integration" },
    });
    await prisma.organization_relationships.createMany({
      data: [adminId, memberId].map((id) => ({
        organization_id: orgId,
        user_id: id,
        role: "Engineering",
      })),
    });
    await prisma.projects.create({
      data: {
        id: projectId,
        organization_id: orgId,
        name: "Workspace integration",
        start_date: new Date(),
        end_date: new Date(),
      },
    });
    await prisma.project_members.createMany({
      data: [adminId, memberId].map((id) => ({
        project_id: projectId,
        user_id: id,
        project_role: "Engineer",
        role: "MEMBER",
      })),
    });
    const connections: Record<string, string> = {};
    for (const provider of ["GITHUB", "JIRA", "CALENDAR", "MEET"])
      connections[provider] = (
        await prisma.source_connections.create({
          data: { project_id: projectId, provider, name: provider },
        })
      ).id;
    const save = (
      provider: string,
      kind: string,
      externalId: string,
      status: string,
      details: any,
      userId = adminId,
      id?: string,
    ) =>
      saveRecord(
        actor,
        projectId,
        recordSchema.parse({
          connection_id: connections[provider],
          kind,
          external_id: externalId,
          title: externalId,
          status,
          details,
          user_id: userId,
        }),
        id,
      );
    const jira = await save("JIRA", "JIRA_PROJECT", "PAY", "ACTIVE", {
      key: "PAY",
    });
    const issue = await save("JIRA", "ISSUE", "PAY-142", "TODO", {
      jira_project_id: jira.id,
    });
    assert.equal(
      (await projectWorkspace(actor, projectId)).metrics.totalIssues,
      null,
    );
    const first = await synchronize(actor, projectId, connections.JIRA!);
    assert.equal(first.processed, 2);
    const repeat = await synchronize(actor, projectId, connections.JIRA!);
    assert.equal(repeat.processed, 0);
    await save(
      "JIRA",
      "ISSUE",
      "PAY-142",
      "BLOCKED",
      { jira_project_id: jira.id },
      adminId,
      issue.id,
    );
    assert.equal(
      (await projectWorkspace(actor, projectId)).metrics.blocked.length,
      0,
    );
    await synchronize(actor, projectId, connections.JIRA!);
    assert.deepEqual(
      (await projectWorkspace(actor, projectId)).metrics.blocked,
      [issue.id],
    );
    await assert.rejects(
      save("JIRA", "ISSUE", "PAY-142", "TODO", { jira_project_id: jira.id }),
      (e: any) => e.code === "P2002",
    );
    const repo = await save("GITHUB", "REPOSITORY", "api", "ACTIVE", {
      owner: "test",
    });
    const pr = await save("GITHUB", "PULL_REQUEST", "#1", "OPEN", {
      repository_id: repo.id,
      branch: "PAY-142",
    });
    const link = await saveLink(actor, projectId, {
      source_id: pr.id,
      target_id: issue.id,
      relation: "REFERENCES",
      evidence: "Manager verified PAY-142",
    });
    assert.equal(link.target_id, issue.id);
    await assert.rejects(
      saveLink(actor, projectId, {
        source_id: pr.id,
        target_id: randomUUID(),
        relation: "REFERENCES",
        evidence: "Invalid scope",
      }),
    );
    await assert.rejects(
      projectWorkspace({ id: randomUUID(), isAdmin: false }, projectId),
    );
    const event = await save(
      "CALENDAR",
      "EVENT",
      "private-event",
      "SCHEDULED",
      {
        starts_at: "2026-11-28T10:00:00Z",
        ends_at: "2026-11-28T11:00:00Z",
        visibility: "PRIVATE",
        agenda: "Confidential context",
      },
    );
    const conference = await save(
      "MEET",
      "CONFERENCE",
      "private-session",
      "ENDED",
      { calendar_event_id: event.id, starts_at: "2026-11-28T10:00:00Z" },
    );
    const artifact = await save(
      "MEET",
      "ARTIFACT",
      "private-notes",
      "AVAILABLE",
      {
        conference_id: conference.id,
        artifact_type: "NOTES",
        availability: "AVAILABLE",
        content: "Confidential notes",
      },
    );
    await synchronize(actor, projectId, connections.CALENDAR!);
    await synchronize(actor, projectId, connections.MEET!);
    const [owner, member] = await Promise.all([
      projectWorkspace(actor, projectId),
      projectWorkspace({ id: memberId, isAdmin: false }, projectId),
    ]);
    assert(owner.records.some((record: any) => record.id === artifact.id));
    assert.equal(
      member.records.find((r: any) => r.id === event.id)?.title,
      "Busy",
    );
    assert.equal(
      member.records.some((r: any) => r.id === artifact.id),
      false,
    );
    assert.equal(JSON.stringify(member).includes("Confidential"), false);
  } finally {
    try {
      await prisma.risk_alerts.deleteMany({ where: { project_id: projectId } });
      await prisma.metric_snapshots.deleteMany({
        where: { project_id: projectId },
      });
      await prisma.activity_events.deleteMany({
        where: { project_id: projectId },
      });
      await prisma.source_records.deleteMany({
        where: { project_id: projectId },
      });
      await prisma.sync_runs.deleteMany({
        where: { connection: { project_id: projectId } },
      });
      await prisma.source_connections.deleteMany({
        where: { project_id: projectId },
      });
      await prisma.project_members.deleteMany({
        where: { project_id: projectId },
      });
      await prisma.projects.deleteMany({ where: { id: projectId } });
      await prisma.organization_relationships.deleteMany({
        where: { organization_id: orgId },
      });
      await prisma.organizations.deleteMany({ where: { id: orgId } });
      await prisma.users.deleteMany({
        where: { id: { in: [adminId, memberId] } },
      });
    } finally {
      await prisma.$disconnect();
    }
  }
});
