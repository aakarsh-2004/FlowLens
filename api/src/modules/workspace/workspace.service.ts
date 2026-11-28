import { prisma } from "../../lib/prisma.js";
import { HttpError } from "../../lib/http-error.js";
import { requireOrganizationManager } from "../../lib/access.js";
import type { Actor } from "../../lib/access.js";
import { calculateMetrics } from "./metrics.js";
import type { MetricRecord } from "./metrics.js";
import { kindProvider } from "./workspace.schema.js";
import type { RecordInput } from "./workspace.schema.js";
import { shareInFlight } from "../../lib/in-flight.js";

const json = (value: unknown) => JSON.parse(JSON.stringify(value));
export async function projectAccess(actor: Actor, id: string, write = false) {
  const project = await prisma.projects.findUnique({ where: { id } });
  if (!project) throw new HttpError(404, "Project not found");
  if (write) await requireOrganizationManager(actor, project.organization_id);
  else if (!actor.isAdmin) {
    const [organization, membership] = await Promise.all([
      prisma.organization_relationships.findUnique({
        where: {
          organization_id_user_id: {
            organization_id: project.organization_id,
            user_id: actor.id,
          },
        },
      }),
      prisma.project_members.findUnique({
        where: { project_id_user_id: { project_id: id, user_id: actor.id } },
      }),
    ]);
    if (!organization || (!organization.is_organization_admin && !membership))
      throw new HttpError(403, "Project access denied");
  }
  return project;
}

export function privateRecord(
  record: any,
  records: any[],
  actor: Actor,
  visited = new Set<string>(),
): boolean {
  if (visited.has(record.id)) return true;
  visited.add(record.id);
  const d = record.details;
  if (record.kind === "EVENT")
    return (
      d.visibility !== "PROJECT" &&
      record.user_id !== actor.id &&
      !d.attendee_ids?.includes(actor.id)
    );
  const parent = d.conference_id ?? d.calendar_event_id;
  if (!parent) return false;
  const related = records.find((r) => r.id === parent);
  return !related || privateRecord(related, records, actor, visited);
}

export async function workspace(actor: Actor) {
  const organizations = await prisma.organizations.findMany({
    where: actor.isAdmin
      ? {}
      : { organization_relationships: { some: { user_id: actor.id } } },
    include: {
      organization_relationships: {
        include: {
          user: {
            select: { id: true, name: true, email: true, isActive: true },
          },
        },
      },
    },
  });
  const projects = await prisma.projects.findMany({
    where: actor.isAdmin
      ? {}
      : {
          OR: [
            {
              organization: {
                organization_relationships: {
                  some: { user_id: actor.id, is_organization_admin: true },
                },
              },
            },
            { projectMembers: { some: { user_id: actor.id } } },
          ],
        },
    include: {
      organization: { select: { name: true } },
      _count: { select: { projectMembers: true, features: true } },
    },
    orderBy: { created_at: "asc" },
  });
  const permitted = [];
  for (const project of projects) {
    try {
      await projectAccess(actor, project.id);
      permitted.push(project);
    } catch (error) {
      if (!(error instanceof HttpError && error.status === 403)) throw error;
    }
  }
  const users = actor.isAdmin
    ? await prisma.users.findMany({
        select: { id: true, name: true, email: true, isActive: true },
        take: 500,
      })
    : [];
  return { organizations, projects: permitted, users };
}

const loadProjectData = shareInFlight((id: string) => Promise.all([
    prisma.project_members.findMany({
      where: { project_id: id },
      include: {
        user: { select: { id: true, name: true, email: true, isActive: true } },
      },
    }),
    prisma.features.findMany({
      where: { project_id: id },
      orderBy: { created_at: "asc" },
    }),
    prisma.milestones.findMany({ where: { project_id: id } }),
    prisma.source_connections.findMany({
      where: { project_id: id },
      include: { runs: { orderBy: { started_at: "desc" }, take: 10 } },
    }),
    prisma.source_records.findMany({
      where: { project_id: id, connection: { state: { not: "DISCONNECTED" } } },
      orderBy: { updated_at: "desc" },
    }),
    prisma.record_links.findMany({ where: { source: { project_id: id } } }),
    prisma.activity_events.findMany({
      where: { project_id: id },
      orderBy: { occurred_at: "desc" },
      take: 200,
    }),
    prisma.metric_snapshots.findMany({
      where: { project_id: id },
      orderBy: { calculated_at: "desc" },
      take: 30,
    }),
    prisma.risk_alerts.findMany({
      where: { project_id: id },
      orderBy: { updated_at: "desc" },
    }),
  ]));

export async function projectWorkspace(
  actor: Actor,
  id: string,
  windowDays = 30,
) {
  // Authorize each caller independently before sharing the raw project query.
  const project = await projectAccess(actor, id);
  const [members, features, milestones, connections, rawRecords, links, activity, snapshots, alerts] = await loadProjectData(id);
  let canManage = true;
  try {
    await requireOrganizationManager(actor, project.organization_id);
  } catch {
    canManage = false;
  }
  const records = rawRecords
    .map((r) =>
      canManage
        ? json(r)
        : r.synced_details
          ? { ...json(r), ...(r.synced_details as any) }
          : null,
    )
    .filter(Boolean);
  const hidden = new Set(
    records.filter((r) => privateRecord(r, records, actor)).map((r) => r.id),
  );
  const safeRecords = records
    .filter((r) => !hidden.has(r.id) || r.kind === "EVENT")
    .map((r) =>
      hidden.has(r.id)
        ? {
            id: r.id,
            project_id: id,
            connection_id: r.connection_id,
            kind: "EVENT",
            title: "Busy",
            status: "PRIVATE",
            external_id: "Private event",
            user_id: null,
            feature_id: null,
            details: {
              starts_at: r.details.starts_at,
              ends_at: r.details.ends_at,
              visibility: "BUSY",
            },
            history: [],
            synced_at: r.synced_at,
            updated_at: r.updated_at,
            source_created_at: r.source_created_at,
            private: true,
          }
        : {
            ...r,
            synced_details: undefined,
            details:
              r.kind === "ARTIFACT" &&
              (r.details.availability !== "AVAILABLE" ||
                (r.details.expires_at &&
                  Date.parse(r.details.expires_at) < Date.now()))
                ? { ...r.details, content: "" }
                : r.details,
          },
    );
  const synced = rawRecords
    .filter((r) => r.synced_details && !hidden.has(r.id))
    .map((r) => ({
      id: r.id,
      kind: r.kind,
      ...(r.synced_details as any),
    })) as MetricRecord[];
  const settings = {
    stale_pr_days: 7,
    blocked_days: 3,
    assignment_limit: 5,
    ...(project.settings as any),
  };
  const metrics = calculateMetrics(
    synced,
    milestones,
    new Date(),
    windowDays,
    settings.stale_pr_days,
    settings.blocked_days,
    settings.assignment_limit,
  );
  return {
    project,
    canManage,
    members,
    features,
    milestones,
    connections,
    records: safeRecords,
    links: links.filter(
      (l) =>
        safeRecords.some((r) => r.id === l.source_id && !r.private) &&
        safeRecords.some((r) => r.id === l.target_id && !r.private) &&
        !hidden.has(l.source_id) &&
        !hidden.has(l.target_id) &&
        !l.relation.startsWith("IGNORE"),
    ),
    activity: activity.filter((a) => !a.record_id || !hidden.has(a.record_id)),
    snapshots,
    alerts: alerts.filter(
      (a) => !(a.evidence as string[]).some((e) => hidden.has(e)),
    ),
    metrics,
    settings,
  };
}

async function audit(
  tx: any,
  projectId: string,
  actor: Actor,
  type: string,
  message: string,
  recordId?: string,
) {
  await tx.activity_events.create({
    data: {
      project_id: projectId,
      actor_id: actor.id,
      event_type: type,
      message,
      ...(recordId && { record_id: recordId }),
    },
  });
}

export async function saveRecord(
  actor: Actor,
  projectId: string,
  input: RecordInput,
  id?: string,
) {
  const project = await projectAccess(actor, projectId, true);
  if (!project.isActive) throw new HttpError(409, "Project is inactive");
  const connection = await prisma.source_connections.findFirst({
    where: {
      id: input.connection_id,
      project_id: projectId,
      state: { not: "DISCONNECTED" },
    },
  });
  if (!connection || connection.provider !== kindProvider[input.kind])
    throw new HttpError(400, "Select the matching connected provider");
  const existing = id
    ? await prisma.source_records.findFirst({
        where: { id, project_id: projectId },
      })
    : null;
  if (id && !existing) throw new HttpError(404, "Record not found");
  if (
    existing &&
    (existing.kind !== input.kind ||
      existing.connection_id !== input.connection_id)
  )
    throw new HttpError(400, "Record kind and connection cannot change");
  const all = await prisma.source_records.findMany({
    where: { project_id: projectId },
  });
  if (existing && privateRecord(json(existing), all.map(json), actor))
    throw new HttpError(403, "Private record access denied");
  if (
    existing?.kind === "SPRINT" &&
    (existing.details as any).committed_issue_ids !== null &&
    JSON.stringify((existing.details as any).committed_issue_ids) !==
      JSON.stringify(input.details.committed_issue_ids)
  ) {
    throw new HttpError(
      400,
      "A captured sprint commitment baseline cannot be rewritten",
    );
  }
  const expected: Record<string, string> = {
    repository_id: "REPOSITORY",
    pull_request_id: "PULL_REQUEST",
    jira_project_id: "JIRA_PROJECT",
    sprint_id: "SPRINT",
    calendar_event_id: "EVENT",
    conference_id: "CONFERENCE",
    linked_issue_id: "ISSUE",
  };
  for (const [field, kind] of Object.entries(expected)) {
    const reference = input.details[field];
    if (reference && !all.some((r) => r.id === reference && r.kind === kind))
      throw new HttpError(
        400,
        `${field} must reference a ${kind} in this project`,
      );
    const related = reference && all.find((r) => r.id === reference);
    if (related && privateRecord(json(related), all.map(json), actor))
      throw new HttpError(403, "Private record access denied");
  }
  const userIds = [
    input.user_id,
    ...(input.details.reviewer_ids ?? []),
    ...(input.details.attendee_ids ?? []),
  ].filter(Boolean);
  const memberCount = await prisma.project_members.count({
    where: {
      project_id: projectId,
      user_id: { in: [...new Set(userIds)] },
      user: { isActive: true },
    },
  });
  if (memberCount !== new Set(userIds).size)
    throw new HttpError(400, "People must be active project members");
  if (
    input.feature_id &&
    !(await prisma.features.findFirst({
      where: { id: input.feature_id, project_id: projectId },
    }))
  )
    throw new HttpError(400, "Feature belongs to another project");
  if (
    input.details.committed_issue_ids?.some(
      (issueId: string) =>
        !all.some((r) => r.id === issueId && r.kind === "ISSUE"),
    )
  )
    throw new HttpError(
      400,
      "Sprint commitments must reference project issues",
    );
  const history = existing ? json(existing.history) : [];
  if (!existing || existing.status !== input.status)
    history.push({
      from: existing?.status ?? null,
      to: input.status,
      at: new Date().toISOString(),
    });
  const data = {
    external_id: input.external_id,
    kind: input.kind,
    title: input.title,
    status: input.status,
    user_id: input.user_id ?? null,
    feature_id: input.feature_id ?? null,
    details: json(input.details),
    history,
    ...(input.source_created_at && {
      source_created_at: new Date(input.source_created_at),
    }),
  };
  return prisma.$transaction(async (tx) => {
    const record = existing
      ? await tx.source_records.update({ where: { id: existing.id }, data })
      : await tx.source_records.create({
          data: {
            ...data,
            connection_id: input.connection_id,
            project_id: projectId,
          },
        });
    await audit(
      tx,
      projectId,
      actor,
      existing ? "RECORD_UPDATED" : "RECORD_CREATED",
      `${input.kind.toLowerCase().replaceAll("_", " ")} ${existing ? "updated" : "created"}`,
      record.id,
    );
    return record;
  });
}

export async function synchronize(
  actor: Actor,
  projectId: string,
  connectionId: string,
) {
  await projectAccess(actor, projectId, true);
  const connection = await prisma.source_connections.findFirst({
    where: {
      id: connectionId,
      project_id: projectId,
      state: { not: "DISCONNECTED" },
    },
  });
  if (!connection) throw new HttpError(404, "Connection not found");
  const run = await prisma.sync_runs.create({
    data: { connection_id: connectionId, state: "RUNNING" },
  });
  try {
    await prisma.$transaction(async (tx) => {
      const records = await tx.source_records.findMany({
        where: { connection_id: connectionId },
      });
      let processed = 0;
      for (const record of records) {
        if (record.synced_at && record.updated_at <= record.synced_at) continue;
        const payload = json({
          title: record.title,
          status: record.status,
          user_id: record.user_id,
          feature_id: record.feature_id,
          details: record.details,
          history: record.history,
          source_created_at: record.source_created_at,
          updated_at: record.updated_at,
        });
        const now = new Date();
        await tx.source_records.update({
          where: { id: record.id },
          data: { synced_details: payload, synced_at: now, updated_at: now },
        });
        processed++;
      }
      await tx.source_connections.update({
        where: { id: connectionId },
        data: { state: "OK", last_synced_at: new Date() },
      });
      await tx.sync_runs.update({
        where: { id: run.id },
        data: { state: "SUCCEEDED", processed, finished_at: new Date() },
      });
      if (processed)
        await audit(
          tx,
          projectId,
          actor,
          "SYNC",
          `${connection.provider}: synchronized ${processed} records`,
        );
    });
    const state = await projectWorkspace(actor, projectId);
    // Store shared metrics only: private meeting contents never enter project reports.
    const sharedRecords = await prisma.source_records.findMany({
      where: {
        project_id: projectId,
        synced_at: { not: null },
        connection: { state: { not: "DISCONNECTED" } },
      },
    });
    const shared = sharedRecords.map(json);
    const publicMetrics = calculateMetrics(
      sharedRecords
        .filter(
          (r) => !privateRecord(json(r), shared, { id: "", isAdmin: false }),
        )
        .map((r) => ({
          id: r.id,
          kind: r.kind,
          ...(r.synced_details as any),
        })) as MetricRecord[],
      state.milestones,
      new Date(),
      30,
      state.settings.stale_pr_days,
      state.settings.blocked_days,
      state.settings.assignment_limit,
    );
    await prisma.metric_snapshots.create({
      data: {
        project_id: projectId,
        window_start: new Date(publicMetrics.windowStart),
        window_end: new Date(publicMetrics.asOf),
        values: json(publicMetrics),
      },
    });
    const conditions = [
      {
        key: "overdue",
        title: "Unfinished issues are overdue",
        severity: "HIGH",
        evidence: state.metrics.overdue,
      },
      {
        key: "blocked",
        title: "Blocked work needs attention",
        severity: "HIGH",
        evidence: state.metrics.agedBlocked,
      },
      {
        key: "stale",
        title: "Pull requests are waiting",
        severity: "MEDIUM",
        evidence: state.metrics.stalePRs,
      },
      {
        key: "concentration",
        title: "Active assignments exceed the configured planning threshold",
        severity: "MEDIUM",
        evidence: state.metrics.concentratedAssignments,
      },
      {
        key: "milestones",
        title: "Committed milestones are overdue",
        severity: "HIGH",
        evidence: state.metrics.overdueMilestones,
      },
    ];
    for (const condition of conditions) {
      const current = await prisma.risk_alerts.findUnique({
        where: {
          project_id_key: { project_id: projectId, key: condition.key },
        },
      });
      const data = {
        title: condition.title,
        severity: condition.severity,
        evidence: condition.evidence,
        state: condition.evidence.length
          ? current?.state === "ACKNOWLEDGED"
            ? "ACKNOWLEDGED"
            : "OPEN"
          : "RESOLVED",
      };
      await prisma.risk_alerts.upsert({
        where: {
          project_id_key: { project_id: projectId, key: condition.key },
        },
        create: { ...data, project_id: projectId, key: condition.key },
        update: data,
      });
    }
    return prisma.sync_runs.findUniqueOrThrow({ where: { id: run.id } });
  } catch (error) {
    await prisma.sync_runs.update({
      where: { id: run.id },
      data: {
        state: "FAILED",
        error:
          "Manual sync failed; previous snapshot retained. Retry after correcting source data.",
        finished_at: new Date(),
      },
    });
    await prisma.source_connections.update({
      where: { id: connectionId },
      data: { state: "FAILED" },
    });
    throw error;
  }
}

export async function saveLink(
  actor: Actor,
  projectId: string,
  input: {
    source_id: string;
    target_id: string;
    relation: string;
    evidence: string;
  },
) {
  await projectAccess(actor, projectId, true);
  if (input.source_id === input.target_id)
    throw new HttpError(400, "Cannot link a record to itself");
  const records = await prisma.source_records.findMany({
    where: { project_id: projectId },
  });
  const source = records.find((r) => r.id === input.source_id),
    target = records.find((r) => r.id === input.target_id);
  if (!source || !target)
    throw new HttpError(400, "Both records must belong to this project");
  if (
    [source, target].some((r) =>
      privateRecord(json(r), records.map(json), actor),
    )
  )
    throw new HttpError(403, "Private record access denied");
  const pairs: Record<string, string[]> = {
    REFERENCES: ["PULL_REQUEST:ISSUE", "COMMIT:ISSUE"],
    CONTAINS: ["PULL_REQUEST:COMMIT"],
    FOLLOWS_UP: ["ACTION:ISSUE", "EVENT:ISSUE", "DECISION:ISSUE"],
  };
  if (!pairs[input.relation]?.includes(`${source.kind}:${target.kind}`))
    throw new HttpError(400, "Invalid relationship for these record types");
  if (
    input.relation === "CONTAINS" &&
    (source.details as any).repository_id !==
      (target.details as any).repository_id
  )
    throw new HttpError(
      400,
      "A pull request and its commits must belong to the same repository",
    );
  return prisma.$transaction(async (tx) => {
    const link = await tx.record_links.upsert({
      where: {
        source_id_target_id_relation: {
          source_id: source.id,
          target_id: target.id,
          relation: input.relation,
        },
      },
      create: { ...input, project_id: projectId, actor_id: actor.id },
      update: { evidence: input.evidence, actor_id: actor.id },
    });
    await audit(
      tx,
      projectId,
      actor,
      "LINK_CORRECTED",
      "Manual relationship confirmed",
      source.id,
    );
    return link;
  });
}
