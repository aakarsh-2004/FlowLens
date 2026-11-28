export interface MetricRecord {
  id: string;
  kind: string;
  title: string;
  status: string;
  user_id: string | null;
  source_created_at: string;
  updated_at: string;
  details: Record<string, any>;
  history: any[];
}
const day = 86400000;
const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
export function calculateMetrics(
  records: MetricRecord[],
  milestones: any[],
  now = new Date(),
  windowDays = 30,
  staleDays = 7,
  blockedDays = 3,
  assignmentLimit = 5,
) {
  const end = now.getTime(),
    start = end - windowDays * day;
  const issues = records.filter((r) => r.kind === "ISSUE");
  const active = issues.filter((r) => r.status !== "DONE");
  const done = issues.filter((r) => r.status === "DONE");
  const completedAt = (r: MetricRecord) =>
    [...r.history].reverse().find((h) => h.to === "DONE")?.at;
  const completed = done.filter((r) => {
    const at = Date.parse(completedAt(r));
    return at >= start && at <= end;
  });
  const overdue = active.filter(
    (r) => r.details.due_at && Date.parse(r.details.due_at) < end,
  );
  const blocked = active.filter((r) => r.status === "BLOCKED");
  const agedBlocked = blocked.filter((r) => {
    const transition = [...r.history].reverse().find((h) => h.to === "BLOCKED");
    return transition && end - Date.parse(transition.at) > blockedDays * day;
  });
  const overloaded = active.filter(
    (r) =>
      r.user_id &&
      active.filter((i) => i.user_id === r.user_id).length > assignmentLimit,
  );
  const prs = records.filter((r) => r.kind === "PULL_REQUEST");
  const open = prs.filter((r) => r.status === "OPEN" && !r.details.draft);
  const stale = open.filter(
    (r) => end - Date.parse(r.updated_at) > staleDays * day,
  );
  const lateMilestones = milestones.filter(
    (m) =>
      m.isActive && !m.completed_at && new Date(m.planned_at).getTime() < end,
  );
  const evidence = (items: { id: string }[]) => items.map((r) => r.id);
  const lead = completed
    .map(
      (r) =>
        (Date.parse(completedAt(r)) - Date.parse(r.source_created_at)) / day,
    )
    .filter((n) => n >= 0);
  const cycle = completed
    .flatMap((r) => {
      const first = r.history.find((h) => h.to === "ACTIVE");
      return first
        ? [(Date.parse(completedAt(r)) - Date.parse(first.at)) / day]
        : [];
    })
    .filter((n) => n >= 0);
  const days = Array.from({ length: Math.min(windowDays, 30) }, (_, index) => {
    const date = new Date(end - (Math.min(windowDays, 30) - index - 1) * day)
      .toISOString()
      .slice(0, 10);
    return {
      date,
      completed: completed.filter((r) => completedAt(r)?.slice(0, 10) === date)
        .length,
    };
  });
  const reviews = records.filter((r) => r.kind === "REVIEW");
  const sprints = records
    .filter((r) => r.kind === "SPRINT")
    .map((r) => {
      const baseline: string[] | null = r.details.committed_issue_ids;
      const current = issues.filter((i) => i.details.sprint_id === r.id);
      const committed = baseline
        ? issues.filter((i) => baseline.includes(i.id))
        : [];
      return {
        id: r.id,
        title: r.title,
        committed: baseline?.length ?? null,
        completed: baseline
          ? committed.filter((i) => i.status === "DONE").length
          : null,
        added: baseline
          ? current.filter((i) => !baseline.includes(i.id)).length
          : null,
        removed: baseline
          ? baseline.filter((id) => !current.some((i) => i.id === id)).length
          : null,
      };
    });
  return {
    asOf: now.toISOString(),
    windowStart: new Date(start).toISOString(),
    version: 1,
    health: !issues.length
      ? "INSUFFICIENT_DATA"
      : lateMilestones.length
        ? "DELAYED"
        : blocked.length || overdue.length || stale.length
          ? "AT_RISK"
          : "ON_TRACK",
    completion: issues.length
      ? Math.round((done.length / issues.length) * 100)
      : null,
    totalIssues: issues.length || null,
    overdue: evidence(overdue),
    blocked: evidence(blocked),
    agedBlocked: evidence(agedBlocked),
    concentratedAssignments: evidence(overloaded),
    wip: evidence(
      active.filter((r) => ["ACTIVE", "REVIEW", "BLOCKED"].includes(r.status)),
    ),
    throughput: issues.length ? completed.length : null,
    leadDays: mean(lead),
    cycleDays: mean(cycle),
    openPRs: evidence(open),
    stalePRs: evidence(stale),
    overdueMilestones: evidence(lateMilestones),
    mergeDays: mean(
      prs
        .filter((r) => r.status === "MERGED" && r.details.merged_at)
        .map(
          (r) =>
            (Date.parse(r.details.merged_at) -
              Date.parse(r.source_created_at)) /
            day,
        )
        .filter((v) => v >= 0),
    ),
    reviewWaitDays: mean(
      open
        .flatMap((r) => {
          const first = reviews
            .filter((review) => review.details.pull_request_id === r.id)
            .sort((a, b) =>
              a.details.submitted_at.localeCompare(b.details.submitted_at),
            )[0];
          const ready = r.details.ready_at ?? r.source_created_at;
          return first
            ? [
                (Date.parse(first.details.submitted_at) - Date.parse(ready)) /
                  day,
              ]
            : [];
        })
        .filter((v) => v >= 0),
    ),
    missingDueDates: active.filter((r) => !r.details.due_at).length,
    actions: evidence(
      records.filter((r) => r.kind === "ACTION" && r.status !== "DONE"),
    ),
    meetingHours: records
      .filter(
        (r) =>
          r.kind === "EVENT" &&
          r.status !== "CANCELLED" &&
          r.details.visibility === "PROJECT" &&
          Date.parse(r.details.starts_at) >= start &&
          Date.parse(r.details.starts_at) <= end,
      )
      .reduce(
        (sum, r) =>
          sum +
          (Date.parse(r.details.ends_at) - Date.parse(r.details.starts_at)) /
            3600000,
        0,
      ),
    trend: days,
    sprints,
    definitions: {
      completion:
        "Done synced Jira issues / all synced Jira issues × 100. No scope = unavailable.",
      throughput:
        "Distinct issues currently Done whose latest Done transition is in the selected window.",
      cycleDays:
        "First recorded Active transition to latest Done transition; missing history is excluded.",
      leadDays: "Source issue creation to latest Done transition.",
      stalePRs: `Open non-draft PRs without a meaningful update for ${staleDays} days.`,
      meetingHours:
        "Shared project event hours in the reporting window; excludes busy/private and cancelled events.",
    },
  };
}
