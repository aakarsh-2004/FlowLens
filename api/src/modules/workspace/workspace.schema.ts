import { z } from "zod";

export const providers = ["GITHUB", "JIRA", "CALENDAR", "MEET"] as const;
export const kinds = [
  "REPOSITORY",
  "PULL_REQUEST",
  "COMMIT",
  "REVIEW",
  "JIRA_PROJECT",
  "ISSUE",
  "SPRINT",
  "EVENT",
  "CONFERENCE",
  "ARTIFACT",
  "ACTION",
  "DECISION",
] as const;
const text = z.string().trim().min(1).max(500);
const instant = z.iso.datetime();
const uuid = z.uuid();
const optionalId = uuid.nullable().optional();
const details = {
  REPOSITORY: z.object({ owner: text, default_branch: text.default("main") }),
  PULL_REQUEST: z.object({
    repository_id: uuid,
    branch: text,
    draft: z.boolean().default(false),
    reviewer_ids: z.array(uuid).default([]),
    merged_at: instant.nullable().optional(),
    ready_at: instant.nullable().optional(),
    files_changed: z.number().int().min(0).default(0),
  }),
  COMMIT: z.object({ repository_id: uuid, sha: text, committed_at: instant }),
  REVIEW: z.object({ pull_request_id: uuid, submitted_at: instant }),
  JIRA_PROJECT: z.object({ key: z.string().trim().min(1).max(20) }),
  ISSUE: z.object({
    jira_project_id: uuid,
    issue_type: z.enum(["TASK", "BUG", "STORY", "EPIC"]).default("TASK"),
    priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("MEDIUM"),
    due_at: instant.nullable().optional(),
    points: z.number().min(0).nullable().optional(),
    sprint_id: optionalId,
    blocked_reason: z.string().max(2000).default(""),
  }),
  SPRINT: z.object({
    jira_project_id: uuid,
    starts_at: instant,
    ends_at: instant,
    committed_issue_ids: z.array(uuid).nullable().default(null),
  }),
  EVENT: z.object({
    starts_at: instant,
    ends_at: instant,
    timezone: text.default("Asia/Kolkata"),
    visibility: z.enum(["PROJECT", "PRIVATE", "BUSY"]).default("PROJECT"),
    attendee_ids: z.array(uuid).default([]),
    agenda: z.string().max(10000).default(""),
  }),
  CONFERENCE: z.object({
    calendar_event_id: uuid,
    starts_at: instant,
    ends_at: instant.nullable().optional(),
  }),
  ARTIFACT: z.object({
    conference_id: uuid,
    artifact_type: z.enum(["NOTES", "TRANSCRIPT"]),
    availability: z.enum(["AVAILABLE", "NOT_AVAILABLE", "EXPIRED"]),
    content: z.string().max(10000).default(""),
    expires_at: instant.nullable().optional(),
  }),
  ACTION: z.object({
    conference_id: uuid,
    linked_issue_id: optionalId,
    due_at: instant.nullable().optional(),
  }),
  DECISION: z.object({ conference_id: uuid, notes: z.string().max(10000) }),
};
export const kindProvider: Record<
  (typeof kinds)[number],
  (typeof providers)[number]
> = {
  REPOSITORY: "GITHUB",
  PULL_REQUEST: "GITHUB",
  COMMIT: "GITHUB",
  REVIEW: "GITHUB",
  JIRA_PROJECT: "JIRA",
  ISSUE: "JIRA",
  SPRINT: "JIRA",
  EVENT: "CALENDAR",
  CONFERENCE: "MEET",
  ARTIFACT: "MEET",
  ACTION: "MEET",
  DECISION: "MEET",
};
const statuses: Record<(typeof kinds)[number], string[]> = {
  REPOSITORY: ["ACTIVE", "ARCHIVED"],
  PULL_REQUEST: ["OPEN", "MERGED", "CLOSED"],
  COMMIT: ["COMMITTED"],
  REVIEW: ["APPROVED", "CHANGES_REQUESTED", "COMMENTED"],
  JIRA_PROJECT: ["ACTIVE", "ARCHIVED"],
  ISSUE: ["TODO", "ACTIVE", "REVIEW", "BLOCKED", "DONE"],
  SPRINT: ["PLANNED", "ACTIVE", "COMPLETED"],
  EVENT: ["SCHEDULED", "CANCELLED"],
  CONFERENCE: ["PLANNED", "LIVE", "ENDED"],
  ARTIFACT: ["AVAILABLE", "NOT_AVAILABLE", "EXPIRED"],
  ACTION: ["TODO", "DONE"],
  DECISION: ["CONFIRMED"],
};
export const connectionSchema = z.object({
  provider: z.enum(providers),
  name: text,
});
export const recordSchema = z
  .object({
    connection_id: uuid,
    external_id: text,
    kind: z.enum(kinds),
    title: text,
    status: text,
    user_id: optionalId,
    feature_id: optionalId,
    source_created_at: instant.optional(),
    details: z.record(z.string(), z.unknown()),
  })
  .transform((input, ctx) => {
    const parsed = details[input.kind].safeParse(input.details);
    if (!parsed.success) {
      for (const issue of parsed.error.issues)
        ctx.addIssue({
          code: "custom",
          path: ["details", ...issue.path],
          message: issue.message,
        });
      return z.NEVER;
    }
    if (!statuses[input.kind].includes(input.status))
      ctx.addIssue({
        code: "custom",
        path: ["status"],
        message: `Invalid ${input.kind} status`,
      });
    const d = parsed.data as Record<string, any>;
    if (d.starts_at && d.ends_at && d.ends_at <= d.starts_at)
      ctx.addIssue({ code: "custom", message: "End must follow start" });
    return { ...input, details: d };
  });
export const linkSchema = z.object({
  source_id: uuid,
  target_id: uuid,
  relation: z.enum(["REFERENCES", "CONTAINS", "FOLLOWS_UP"]),
  evidence: z.string().trim().min(1).max(2000),
});
export const settingsSchema = z.object({
  stale_pr_days: z.number().int().min(1).max(365),
  blocked_days: z.number().int().min(1).max(365),
  assignment_limit: z.number().int().min(1).max(100),
});
export type RecordInput = z.infer<typeof recordSchema>;
