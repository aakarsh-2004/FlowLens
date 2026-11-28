import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { calculateMetrics } from "../src/modules/workspace/metrics.js";
import { recordSchema } from "../src/modules/workspace/workspace.schema.js";
import type { MetricRecord } from "../src/modules/workspace/metrics.js";
import { shareInFlight } from "../src/lib/in-flight.js";
process.env.JWT_SECRET ||= "workspace-unit-tests-secret-at-least-32-bytes";
process.env.DATABASE_URL ||= "postgresql://test:test@localhost:5432/test";
const { privateRecord } =
  await import("../src/modules/workspace/workspace.service.js");
const now = new Date("2026-11-28T12:00:00Z");

test("overlapping reads share work by key without caching completed data", async () => {
  let calls = 0;
  let finish!: (value: string) => void;
  const read = shareInFlight(async (key: string) => {
    calls++;
    if (key === "project-a") return new Promise<string>(resolve => { finish = resolve; });
    return key;
  });
  const first = read("project-a"), duplicate = read("project-a");
  assert.equal(first, duplicate);
  assert.equal(await read("project-b"), "project-b");
  assert.equal(calls, 2);
  finish("first state");
  assert.equal(await first, "first state");
  const fresh = read("project-a");
  assert.equal(calls, 3);
  finish("edited state");
  assert.equal(await fresh, "edited state");
});

test("a failed shared read can be retried", async () => {
  let attempts = 0;
  const read = shareInFlight(async (_key: string) => {
    if (++attempts === 1) throw new Error("Temporary database failure");
    return "recovered";
  });
  const first = read("project");
  assert.equal(first, read("project"));
  await assert.rejects(first, /Temporary database failure/);
  assert.equal(await read("project"), "recovered");
});
const make = (changes: Partial<MetricRecord>): MetricRecord => ({
  id: randomUUID(),
  kind: "ISSUE",
  title: "Issue",
  status: "TODO",
  user_id: null,
  source_created_at: "2026-11-01T12:00:00Z",
  updated_at: "2026-11-26T12:00:00Z",
  details: {},
  history: [],
  ...changes,
});
test("missing Jira scope yields unavailable completion and throughput", () => {
  const result = calculateMetrics([], [], now);
  assert.equal(result.completion, null);
  assert.equal(result.throughput, null);
  assert.equal(result.leadDays, null);
  assert.equal(result.health, "INSUFFICIENT_DATA");
});
test("overdue, WIP, blocked and completion use source issues", () => {
  const rows = [
    make({
      id: "done",
      status: "DONE",
      details: { due_at: "2026-11-01T12:00:00Z" },
    }),
    make({
      id: "late",
      status: "BLOCKED",
      details: { due_at: "2026-11-27T12:00:00Z" },
    }),
    make({ id: "unknown", status: "ACTIVE" }),
  ];
  const result = calculateMetrics(rows, [], now);
  assert.equal(result.completion, 33);
  assert.deepEqual(result.overdue, ["late"]);
  assert.deepEqual(result.blocked, ["late"]);
  assert.deepEqual(result.wip, ["late", "unknown"]);
  assert.equal(result.missingDueDates, 1);
});
test("lead and cycle use history and do not invent absent transitions", () => {
  const done = make({
    status: "DONE",
    history: [
      { to: "ACTIVE", at: "2026-11-20T12:00:00Z" },
      { to: "DONE", at: "2026-11-25T12:00:00Z" },
    ],
  });
  const result = calculateMetrics([done], [], now);
  assert.equal(result.leadDays, 24);
  assert.equal(result.cycleDays, 5);
  assert.equal(result.throughput, 1);
  assert.equal(
    calculateMetrics([make({ status: "DONE" })], [], now).cycleDays,
    null,
  );
});
test("drafts and threshold boundary are excluded from stale PRs", () => {
  const rows = [
    make({
      id: "old",
      kind: "PULL_REQUEST",
      status: "OPEN",
      updated_at: "2026-11-20T12:00:00Z",
    }),
    make({
      id: "draft",
      kind: "PULL_REQUEST",
      status: "OPEN",
      details: { draft: true },
      updated_at: "2026-11-01T12:00:00Z",
    }),
    make({
      id: "boundary",
      kind: "PULL_REQUEST",
      status: "OPEN",
      updated_at: "2026-11-21T12:00:00Z",
    }),
  ];
  assert.deepEqual(calculateMetrics(rows, [], now).stalePRs, ["old"]);
});
test("sprint baseline distinguishes empty from unavailable", () => {
  const issue = make({ id: "issue", details: { sprint_id: "sprint" } });
  const sprint = make({
    id: "sprint",
    kind: "SPRINT",
    details: { committed_issue_ids: [] },
  });
  assert.equal(calculateMetrics([issue, sprint], [], now).sprints[0]!.added, 1);
  sprint.details.committed_issue_ids = null;
  assert.equal(
    calculateMetrics([issue, sprint], [], now).sprints[0]!.added,
    null,
  );
});
test("meeting load excludes private and cancelled events", () => {
  const event = make({
    kind: "EVENT",
    status: "SCHEDULED",
    details: {
      visibility: "PROJECT",
      starts_at: "2026-11-27T12:00:00Z",
      ends_at: "2026-11-27T13:00:00Z",
    },
  });
  assert.equal(
    calculateMetrics(
      [
        event,
        {
          ...event,
          id: "private",
          details: { ...event.details, visibility: "PRIVATE" },
        },
        { ...event, id: "cancelled", status: "CANCELLED" },
      ],
      [],
      now,
    ).meetingHours,
    1,
  );
});
test("private artifact privacy follows ancestors even for global admins", () => {
  const event = {
    id: "event",
    kind: "EVENT",
    user_id: "owner",
    details: { visibility: "PRIVATE", attendee_ids: ["attendee"] },
  };
  const conference = {
    id: "conference",
    kind: "CONFERENCE",
    details: { calendar_event_id: "event" },
  };
  const artifact = {
    id: "artifact",
    kind: "ARTIFACT",
    details: { conference_id: "conference" },
  };
  const all = [event, conference, artifact];
  assert.equal(
    privateRecord(artifact, all, { id: "outsider", isAdmin: true }),
    true,
  );
  assert.equal(
    privateRecord(artifact, all, { id: "attendee", isAdmin: false }),
    false,
  );
  assert.equal(
    privateRecord(artifact, [], { id: "outsider", isAdmin: true }),
    true,
  );
});
test("record schemas reject reversed calendar times and invalid states", () => {
  const base = {
    connection_id: randomUUID(),
    kind: "EVENT",
    external_id: "event",
    title: "Design",
    status: "SCHEDULED",
    details: {
      starts_at: "2026-11-28T12:00:00Z",
      ends_at: "2026-11-28T11:00:00Z",
    },
  };
  assert.equal(recordSchema.safeParse(base).success, false);
  assert.equal(
    recordSchema.safeParse({ ...base, status: "INVALID" }).success,
    false,
  );
});

test("blocked-age and assignment thresholds affect warning evidence", () => {
  const rows = [
    make({
      id: "blocked",
      user_id: "user",
      status: "BLOCKED",
      history: [{ to: "BLOCKED", at: "2026-11-24T12:00:00Z" }],
    }),
    make({ id: "active", user_id: "user", status: "ACTIVE" }),
  ];
  const warn = calculateMetrics(rows, [], now, 30, 7, 3, 1);
  assert.deepEqual(warn.agedBlocked, ["blocked"]);
  assert.deepEqual(warn.concentratedAssignments, ["blocked", "active"]);
  const quiet = calculateMetrics(rows, [], now, 30, 7, 5, 2);
  assert.deepEqual(quiet.agedBlocked, []);
  assert.deepEqual(quiet.concentratedAssignments, []);
});
