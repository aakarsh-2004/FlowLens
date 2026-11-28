export type Field = {
  key: string;
  label: string;
  type?: string;
  options?: { value: string; label: string }[];
  required?: boolean;
  hint?: string;
};
const ref = (
  key: string,
  label: string,
  kind: string,
): Field & { kind: string } => ({
  key,
  label,
  type: "reference",
  kind,
  required: true,
});
export const definitions: Record<
  string,
  {
    provider: string;
    label: string;
    statuses: string[];
    fields: (Field & { kind?: string })[];
  }
> = {
  REPOSITORY: {
    provider: "GITHUB",
    label: "Repository",
    statuses: ["ACTIVE", "ARCHIVED"],
    fields: [
      { key: "owner", label: "Repository owner", required: true },
      { key: "default_branch", label: "Default branch" },
    ],
  },
  PULL_REQUEST: {
    provider: "GITHUB",
    label: "Pull request",
    statuses: ["OPEN", "MERGED", "CLOSED"],
    fields: [
      ref("repository_id", "Repository", "REPOSITORY"),
      { key: "branch", label: "Branch", required: true },
      { key: "draft", label: "Draft pull request", type: "checkbox" },
      { key: "reviewer_ids", label: "Requested reviewers", type: "people" },
      { key: "ready_at", label: "Ready for review", type: "datetime-local" },
      { key: "merged_at", label: "Merged at", type: "datetime-local" },
      { key: "files_changed", label: "Files changed", type: "number" },
    ],
  },
  COMMIT: {
    provider: "GITHUB",
    label: "Commit",
    statuses: ["COMMITTED"],
    fields: [
      ref("repository_id", "Repository", "REPOSITORY"),
      { key: "sha", label: "Commit SHA", required: true },
      {
        key: "committed_at",
        label: "Committed at",
        type: "datetime-local",
        required: true,
      },
    ],
  },
  REVIEW: {
    provider: "GITHUB",
    label: "Review",
    statuses: ["APPROVED", "CHANGES_REQUESTED", "COMMENTED"],
    fields: [
      ref("pull_request_id", "Pull request", "PULL_REQUEST"),
      {
        key: "submitted_at",
        label: "Submitted at",
        type: "datetime-local",
        required: true,
      },
    ],
  },
  JIRA_PROJECT: {
    provider: "JIRA",
    label: "Jira project",
    statuses: ["ACTIVE", "ARCHIVED"],
    fields: [{ key: "key", label: "Project key", required: true }],
  },
  ISSUE: {
    provider: "JIRA",
    label: "Issue",
    statuses: ["TODO", "ACTIVE", "REVIEW", "BLOCKED", "DONE"],
    fields: [
      ref("jira_project_id", "Jira project", "JIRA_PROJECT"),
      {
        key: "issue_type",
        label: "Issue type",
        type: "select",
        options: ["TASK", "BUG", "STORY", "EPIC"].map((value) => ({
          value,
          label: value,
        })),
      },
      {
        key: "priority",
        label: "Priority",
        type: "select",
        options: ["MEDIUM", "HIGH", "CRITICAL", "LOW"].map((value) => ({
          value,
          label: value,
        })),
      },
      { key: "due_at", label: "Due date", type: "datetime-local" },
      { key: "points", label: "Story points", type: "number" },
      { ...ref("sprint_id", "Sprint", "SPRINT"), required: false },
      { key: "blocked_reason", label: "Blocker context", type: "textarea" },
    ],
  },
  SPRINT: {
    provider: "JIRA",
    label: "Sprint",
    statuses: ["PLANNED", "ACTIVE", "COMPLETED"],
    fields: [
      ref("jira_project_id", "Jira project", "JIRA_PROJECT"),
      {
        key: "starts_at",
        label: "Starts",
        type: "datetime-local",
        required: true,
      },
      { key: "ends_at", label: "Ends", type: "datetime-local", required: true },
      {
        key: "committed_issue_ids",
        label: "Committed issues at sprint start",
        type: "references",
        kind: "ISSUE",
        hint: "Leave empty for an unavailable baseline.",
      },
    ],
  },
  EVENT: {
    provider: "CALENDAR",
    label: "Calendar event",
    statuses: ["SCHEDULED", "CANCELLED"],
    fields: [
      {
        key: "starts_at",
        label: "Starts",
        type: "datetime-local",
        required: true,
      },
      { key: "ends_at", label: "Ends", type: "datetime-local", required: true },
      { key: "timezone", label: "Time zone", required: true },
      {
        key: "visibility",
        label: "Visibility",
        type: "select",
        options: ["PROJECT", "PRIVATE", "BUSY"].map((value) => ({
          value,
          label: value,
        })),
      },
      { key: "attendee_ids", label: "Attendees", type: "people" },
      { key: "agenda", label: "Agenda", type: "textarea" },
    ],
  },
  CONFERENCE: {
    provider: "MEET",
    label: "Meet session",
    statuses: ["PLANNED", "LIVE", "ENDED"],
    fields: [
      ref("calendar_event_id", "Calendar event", "EVENT"),
      {
        key: "starts_at",
        label: "Actual start",
        type: "datetime-local",
        required: true,
      },
      { key: "ends_at", label: "Actual end", type: "datetime-local" },
    ],
  },
  ARTIFACT: {
    provider: "MEET",
    label: "Meeting artifact",
    statuses: ["AVAILABLE", "NOT_AVAILABLE", "EXPIRED"],
    fields: [
      ref("conference_id", "Meet session", "CONFERENCE"),
      {
        key: "artifact_type",
        label: "Artifact type",
        type: "select",
        options: ["NOTES", "TRANSCRIPT"].map((value) => ({
          value,
          label: value,
        })),
      },
      {
        key: "availability",
        label: "Availability",
        type: "select",
        options: ["AVAILABLE", "NOT_AVAILABLE", "EXPIRED"].map((value) => ({
          value,
          label: value,
        })),
      },
      { key: "content", label: "Notes or transcript", type: "textarea" },
      { key: "expires_at", label: "Expires", type: "datetime-local" },
    ],
  },
  ACTION: {
    provider: "MEET",
    label: "Action item",
    statuses: ["TODO", "DONE"],
    fields: [
      ref("conference_id", "Meet session", "CONFERENCE"),
      {
        ...ref("linked_issue_id", "Follow-up Jira issue", "ISSUE"),
        required: false,
      },
      { key: "due_at", label: "Due", type: "datetime-local" },
    ],
  },
  DECISION: {
    provider: "MEET",
    label: "Decision",
    statuses: ["CONFIRMED"],
    fields: [
      ref("conference_id", "Meet session", "CONFERENCE"),
      {
        key: "notes",
        label: "Decision and rationale",
        type: "textarea",
        required: true,
      },
    ],
  },
};
