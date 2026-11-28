import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { api } from "./lib/api";
import { definitions } from "./lib/forms";
import type { Field } from "./lib/forms";

type Row = Record<string, any>;
type Dialog = {
  title: string;
  fields: Field[];
  initial?: Row;
  submit: (values: Row) => Promise<unknown>;
};
const label = (s: string) =>
  s?.replaceAll("_", " ").toLowerCase() || "Not available";
const name = (s: string) => s?.replace("[Demo] ", "") || "Unassigned";
const date = (s: string) =>
  s
    ? new Date(s).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
      })
    : "—";
const initials = (s: string) =>
  name(s)
    .split(" ")
    .map((v) => v[0])
    .slice(0, 2)
    .join("");
const nav = [
  "Portfolio",
  "Overview",
  "Features",
  "Jira",
  "Development",
  "Meetings",
  "Team",
  "Reports",
  "Activity",
  "Settings",
];
function Badge({ value }: { value: string }) {
  return (
    <span
      className={`badge ${["DONE", "MERGED", "OK", "ON_TRACK", "SUCCEEDED", "APPROVED"].includes(value) ? "green" : ["BLOCKED", "FAILED", "DELAYED", "CRITICAL"].includes(value) ? "red" : ""}`}
    >
      {label(value)}
    </span>
  );
}
function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty">
      <div className="empty-icon">◇</div>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
function Editor({
  dialog,
  close,
  refresh,
}: {
  dialog: Dialog;
  close: () => void;
  refresh: () => Promise<void>;
}) {
  const [values, setValues] = useState<Row>(() =>
    Object.fromEntries(
      dialog.fields.map((f) => [
        f.key,
        dialog.initial?.[f.key] ??
          (f.type === "checkbox"
            ? false
            : f.type === "multi"
              ? []
              : f.required
                ? (f.options?.[0]?.value ?? "")
                : ""),
      ]),
    ),
  );
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, [close]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await dialog.submit(values);
      await refresh();
      close();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-title"
      >
        <header>
          <div>
            <small className="eyebrow">WORKSPACE</small>
            <h2 id="edit-title">{dialog.title}</h2>
          </div>
          <button className="icon" onClick={close} aria-label="Close">
            ×
          </button>
        </header>
        <form onSubmit={submit}>
          <div className="fields">
            {dialog.fields.map((f, index) => (
              <label
                key={f.key}
                className={
                  f.type === "textarea" || f.type === "multi" ? "wide" : ""
                }
              >
                {f.label}
                {f.required && <span aria-hidden="true"> *</span>}
                {f.options ? (
                  <select
                    aria-label={f.label}
                    multiple={f.type === "multi"}
                    value={values[f.key]}
                    required={f.required}
                    onChange={(e) =>
                      setValues({
                        ...values,
                        [f.key]:
                          f.type === "multi"
                            ? [...e.target.selectedOptions].map((o) => o.value)
                            : e.target.value,
                      })
                    }
                  >
                    {!f.required && f.type !== "multi" && (
                      <option value="">Not set</option>
                    )}
                    {f.options.map((o) => (
                      <option value={o.value} key={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : f.type === "textarea" ? (
                  <textarea
                    aria-label={f.label}
                    rows={4}
                    value={values[f.key]}
                    required={f.required}
                    onChange={(e) =>
                      setValues({ ...values, [f.key]: e.target.value })
                    }
                  />
                ) : (
                  <input
                    aria-label={f.label}
                    autoFocus={!index}
                    type={f.type || "text"}
                    value={f.type === "checkbox" ? undefined : values[f.key]}
                    checked={f.type === "checkbox" ? values[f.key] : undefined}
                    required={f.required}
                    onChange={(e) =>
                      setValues({
                        ...values,
                        [f.key]:
                          f.type === "checkbox"
                            ? e.target.checked
                            : e.target.value,
                      })
                    }
                  />
                )}
                <small>{f.hint}</small>
              </label>
            ))}
          </div>
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          <footer>
            <button type="button" className="secondary" onClick={close}>
              Cancel
            </button>
            <button disabled={busy}>
              {busy ? "Saving…" : "Save changes"}{" "}
              <span aria-hidden="true">↗</span>
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}
function Login({ done }: { done: (user: Row) => void }) {
  const [signup, setSignup] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api(
        `/auth/${signup ? "signup" : "login"}`,
        "POST",
        Object.fromEntries(new FormData(e.currentTarget)),
      );
      sessionStorage.setItem("flowlens-token", r.token);
      done(r.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login">
      <section className="login-story">
        <a className="brand">
          <b>⌁</b>flowlens<span>.</span>
        </a>
        <div>
          <small className="eyebrow">A CLEARER VIEW OF DELIVERY</small>
          <h1>
            Less chasing updates.
            <br />
            More moving forward.
          </h1>
          <p>
            Bring your projects, engineering work, and conversations into one
            considered workspace.
          </p>
          <div className="login-card">
            <small>PAYMENT PLATFORM</small>
            <h3>Good work, coming together.</h3>
            <div className="illustration-line" />
            <div className="tag-row">
              <span>Jira</span>
              <span>GitHub</span>
              <span>Calendar</span>
              <span>Meet</span>
            </div>
          </div>
        </div>
        <small>Project intelligence. Human context.</small>
      </section>
      <section className="login-form">
        <div>
          <small className="eyebrow">WELCOME TO FLOWLENS</small>
          <h2>
            {signup ? "Create your account." : "Pick up where you left off."}
          </h2>
          <p>
            {signup
              ? "Your admin will give you project access."
              : "Sign in to see the work that matters."}
          </p>
          <form onSubmit={submit}>
            {signup && (
              <label>
                Your name
                <input name="name" autoComplete="name" required />
              </label>
            )}
            <label>
              Email address
              <input
                type="email"
                name="email"
                autoComplete="email"
                placeholder="you@company.com"
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                name="password"
                autoComplete={signup ? "new-password" : "current-password"}
                required
              />
            </label>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <button disabled={busy}>
              {busy ? "Please wait…" : signup ? "Create account" : "Sign in"}
              <span aria-hidden="true">→</span>
            </button>
          </form>
          <p className="auth-switch">
            {signup ? "Already have an account?" : "New here?"}{" "}
            <button className="text-button" onClick={() => setSignup(!signup)}>
              {signup ? "Sign in" : "Create an account"}
            </button>
          </p>
          <aside className="info">
            Prototype workspace · All four sources are managed locally. No
            external accounts required.
          </aside>
        </div>
      </section>
    </main>
  );
}
export default function App() {
  const [user, setUser] = useState<Row | null>(null),
    [boot, setBoot] = useState(!!sessionStorage.getItem("flowlens-token"));
  const projectLoadVersion = useRef(0);
  const [root, setRoot] = useState<Row>({
      projects: [],
      organizations: [],
      users: [],
    }),
    [projectId, setProjectId] = useState(""),
    [state, setState] = useState<Row | null>(null),
    [portfolio, setPortfolio] = useState<Row>({});
  const [page, setPage] = useState("Portfolio"),
    [query, setQuery] = useState(""),
    [kind, setKind] = useState("ALL"),
    [status, setStatus] = useState("ALL"),
    [person, setPerson] = useState(""),
    [days, setDays] = useState("30"),
    [pageNumber, setPageNumber] = useState(1);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [dialog, setDialog] = useState<Dialog | null>(null),
    [detailId, setDetailId] = useState(""),
    [menu, setMenu] = useState(false);
  useEffect(() => {
    const expired = () => setUser(null);
    window.addEventListener("auth-expired", expired);
    if (sessionStorage.getItem("flowlens-token"))
      api("/me")
        .then((r) => setUser(r.user))
        .catch(() => sessionStorage.removeItem("flowlens-token"))
        .finally(() => setBoot(false));
    return () => window.removeEventListener("auth-expired", expired);
  }, []);
  useEffect(() => {
    if (user) void refresh();
  }, [user]);
  useEffect(() => {
    if (user && projectId) void loadProject();
  }, [projectId, days]);
  useEffect(() => {
    setQuery("");
    setKind("ALL");
    setStatus("ALL");
    setPerson("");
    setDetailId("");
    setPageNumber(1);
  }, [page, projectId]);
  useEffect(() => setPageNumber(1), [query, kind, status, person]);
  async function refresh() {
    setBusy(true);
    setError("");
    try {
      const r = await api("/workspace");
      setRoot(r);
      const id = projectId || r.projects[0]?.id || "";
      setProjectId(id);
      const entries = await Promise.all(
        r.projects.map(async (p: Row) => [
          p.id,
          await api(`/projects/${p.id}/workspace?days=${days}`),
        ]),
      );
      const summaries = Object.fromEntries(entries);
      setPortfolio(summaries);
      setState(summaries[id] || null);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function loadProject() {
    const version = ++projectLoadVersion.current;
    setBusy(true);
    setError("");
    try {
      const result = await api(`/projects/${projectId}/workspace?days=${days}`);
      if (version !== projectLoadVersion.current) return;
      setState(result);
      setError("");
    } catch (e) {
      if (version !== projectLoadVersion.current) return;
      setError((e as Error).message);
      setState(null);
    } finally {
      if (version === projectLoadVersion.current) setBusy(false);
    }
  }
  async function act(work: () => Promise<unknown>, message = "Changes saved") {
    setBusy(true);
    setError("");
    try {
      await work();
      await refresh();
      setNotice(message);
      window.setTimeout(() => setNotice(""), 4000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const endpoint = `/projects/${projectId}`,
    p = state?.project,
    m = state?.metrics,
    canManage = !!state?.canManage;
  const records: Row[] = state?.records || [],
    members: Row[] = state?.members || [],
    features: Row[] = state?.features || [];
  const detail = records.find((r) => r.id === detailId);
  const options = (rows: Row[]) =>
    rows.map((r) => ({ value: r.id, label: name(r.name) }));
  const people = members.map((r) => ({
    value: r.user_id,
    label: name(r.user.name),
  }));
  const personName = (id: string) =>
    name(members.find((r) => r.user_id === id)?.user.name);
  function entityForm(type: string, row?: Row) {
    setMenu(false);
    const orgId = p?.organization_id || root.organizations[0]?.id;
    const fields: Record<string, Field[]> = {
      organization: [
        { key: "name", label: "Organization name", required: true },
      ],
      project: [
        { key: "name", label: "Project name", required: true },
        ...(!row
          ? [
              {
                key: "organization_id",
                label: "Organization",
                options: options(root.organizations),
                required: true,
              },
            ]
          : []),
        { key: "description", label: "Description", type: "textarea" },
        { key: "status", label: "Status" },
        { key: "start_date", label: "Start", type: "date", required: true },
        { key: "end_date", label: "Target", type: "date", required: true },
        ...(row
          ? [{ key: "isActive", label: "Active project", type: "checkbox" }]
          : []),
      ],
      feature: [
        { key: "name", label: "Feature name", required: true },
        { key: "owner_id", label: "Owner", options: people, required: true },
        {
          key: "parent_feature_id",
          label: "Parent feature",
          options: options(features.filter((f) => f.id !== row?.id)),
        },
        { key: "description", label: "Description", type: "textarea" },
        { key: "status", label: "Status" },
        {
          key: "target_date",
          label: "Target date",
          type: "date",
          required: true,
        },
        ...(row
          ? [{ key: "isActive", label: "Active feature", type: "checkbox" }]
          : []),
      ],
      milestone: [
        { key: "name", label: "Milestone", required: true },
        {
          key: "feature_id",
          label: "Feature",
          options: options(features),
          required: true,
        },
        {
          key: "planned_at",
          label: "Planned date",
          type: "date",
          required: true,
        },
        { key: "completed_at", label: "Completed date", type: "date" },
        { key: "status", label: "Status" },
      ],
      member: [
        {
          key: "user_id",
          label: "Organization member",
          options: (
            root.organizations.find((o: Row) => o.id === orgId)
              ?.organization_relationships || []
          ).map((r: Row) => ({ value: r.user_id, label: name(r.user.name) })),
          required: true,
        },
        { key: "project_role", label: "Project role", required: true },
        {
          key: "allocation_pct",
          label: "Declared allocation (%)",
          type: "number",
          required: true,
        },
        {
          key: "role",
          label: "Access role",
          options: ["MEMBER", "PROJECT_MANAGER", "GUEST"].map((value) => ({
            value,
            label: label(value),
          })),
          required: true,
        },
      ],
      organizationMember: [
        {
          key: "organization_id",
          label: "Organization",
          options: options(root.organizations),
          required: true,
        },
        {
          key: "user_id",
          label: "User",
          options: options(root.users),
          required: true,
        },
        { key: "role", label: "Role", required: true },
        {
          key: "is_organization_admin",
          label: "Organization administrator",
          type: "checkbox",
        },
      ],
    };
    const initial: Row = {
      organization_id: orgId,
      allocation_pct: 100,
      ...row,
    };
    for (const key of [
      "start_date",
      "end_date",
      "target_date",
      "planned_at",
      "completed_at",
    ])
      if (initial[key]) initial[key] = initial[key].slice(0, 10);
    setDialog({
      title: `${row ? "Edit" : "New"} ${type === "organizationMember" ? "organization member" : type}`,
      fields: fields[type]!,
      initial,
      submit: async (values) => {
        const body: Row = {
          ...values,
          ...(type === "feature" && {
            parent_feature_id: values.parent_feature_id || null,
          }),
        };
        const organization = body.organization_id;
        delete body.organization_id;
        if (type === "member")
          body.allocation_pct = Number(body.allocation_pct);
        if (type === "milestone" && !body.completed_at)
          body.completed_at = null;
        const path =
          type === "organization"
            ? `/organizations${row ? `/${row.id}` : ""}`
            : type === "organizationMember"
              ? `/organizations/${organization}/members`
              : type === "project"
                ? row
                  ? `/projects/${row.id}`
                  : `/organizations/${organization}/projects`
                : `${endpoint}/${type === "member" ? "members" : `${type}s`}${row ? `/${row.id}` : ""}`;
        return api(path, row ? "PATCH" : "POST", body);
      },
    });
  }
  function recordForm(type: string, record?: Row) {
    const def = definitions[type]!,
      connection = state?.connections.find(
        (c: Row) => c.provider === def.provider && c.state !== "DISCONNECTED",
      );
    if (!connection) {
      setPage("Settings");
      setError(`Create a ${def.provider} source first.`);
      return;
    }
    const fields: Field[] = [
      {
        key: "external_id",
        label: "Stable external ID / issue key",
        required: true,
      },
      { key: "title", label: "Title", required: true },
      {
        key: "status",
        label: "Status",
        options: def.statuses.map((value) => ({ value, label: label(value) })),
        required: true,
      },
      { key: "user_id", label: "Owner / author", options: people },
      {
        key: "feature_id",
        label: "Internal feature",
        options: options(features),
      },
      ...def.fields.map((f) => ({
        ...f,
        ...(f.type === "reference" || f.type === "references"
          ? {
              type: f.type === "references" ? "multi" : "select",
              options: records
                .filter((r) => r.kind === f.kind && !r.private)
                .map((r) => ({
                  value: r.id,
                  label: `${r.external_id} · ${r.title}`,
                })),
            }
          : f.type === "people"
            ? { type: "multi", options: people }
            : {}),
      })),
    ];
    const initial: Row = {
      default_branch: "main",
      timezone: "Asia/Kolkata",
      issue_type: "TASK",
      priority: "MEDIUM",
      visibility: "PROJECT",
      artifact_type: "NOTES",
      availability: "AVAILABLE",
      ...record,
      ...record?.details,
    };
    for (const f of fields)
      if (f.type === "datetime-local" && initial[f.key]) {
        const d = new Date(initial[f.key]);
        initial[f.key] = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 16);
      }
    setDialog({
      title: `${record ? "Edit" : "New"} ${def.label.toLowerCase()}`,
      fields,
      initial,
      submit: async (values) => {
        const details: Row = {};
        for (const f of def.fields) {
          let v = values[f.key];
          if (f.type === "datetime-local")
            v = v ? new Date(v).toISOString() : null;
          if (f.type === "number")
            v = v === "" ? (f.key === "files_changed" ? 0 : null) : Number(v);
          if (f.type === "references" && !v?.length) v = null;
          if (f.type === "reference" && !v) v = null;
          details[f.key] = v;
        }
        return api(
          `${endpoint}/records${record ? `/${record.id}` : ""}`,
          record ? "PUT" : "POST",
          {
            connection_id: connection.id,
            kind: type,
            external_id: values.external_id,
            title: values.title,
            status: values.status,
            user_id: values.user_id || null,
            feature_id: values.feature_id || null,
            details,
          },
        );
      },
    });
  }
  function linkForm(record: Row) {
    setDialog({
      title: "Link related work",
      fields: [
        {
          key: "target_id",
          label: "Related record",
          options: records
            .filter((r) => r.id !== record.id && !r.private)
            .map((r) => ({
              value: r.id,
              label: `${r.external_id} · ${r.title}`,
            })),
          required: true,
        },
        {
          key: "relation",
          label: "Relationship",
          options: ["REFERENCES", "CONTAINS", "FOLLOWS_UP"].map((value) => ({
            value,
            label: label(value),
          })),
        },
        {
          key: "evidence",
          label: "Reason for this link",
          type: "textarea",
          required: true,
        },
      ],
      submit: (values) =>
        api(`${endpoint}/links`, "POST", { ...values, source_id: record.id }),
    });
  }
  const allowedKinds =
    page === "Jira"
      ? ["JIRA_PROJECT", "ISSUE", "SPRINT"]
      : page === "Development"
        ? ["REPOSITORY", "PULL_REQUEST", "COMMIT", "REVIEW"]
        : ["EVENT", "CONFERENCE", "ARTIFACT", "ACTION", "DECISION"];
  const visible = records.filter(
    (r) =>
      allowedKinds.includes(r.kind) &&
      (kind === "ALL" || r.kind === kind) &&
      (status === "ALL" || r.status === status) &&
      (!person ||
        r.user_id === person ||
        r.details.reviewer_ids?.includes(person) ||
        r.details.attendee_ids?.includes(person)) &&
      `${r.title} ${r.external_id}`.toLowerCase().includes(query.toLowerCase()),
  );
  function table(rows: Row[]) {
    return rows.length ? (
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Work item</th>
              <th>Status</th>
              <th>Owner</th>
              <th>Feature</th>
              <th>Updated</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <button
                    className="record-button"
                    disabled={r.private}
                    onClick={() => setDetailId(r.id)}
                  >
                    <span
                      className={`source-icon ${definitions[r.kind]?.provider.toLowerCase()}`}
                    >
                      {definitions[r.kind]?.provider === "GITHUB" ? "⌘" : "◇"}
                    </span>
                    <span>
                      <small>
                        {r.external_id} <em>{definitions[r.kind]?.label}</em>
                      </small>
                      <strong>{r.title}</strong>
                    </span>
                  </button>
                </td>
                <td>
                  <Badge value={r.status} />
                </td>
                <td>
                  <span className="person">
                    <b className="avatar small">
                      {initials(personName(r.user_id))}
                    </b>
                    {personName(r.user_id).split(" ")[0]}
                  </span>
                </td>
                <td className="muted">
                  {features.find((f) => f.id === r.feature_id)?.name || "—"}
                </td>
                <td className="muted">
                  {date(r.updated_at)}
                  {(!r.synced_at || r.updated_at > r.synced_at) && (
                    <small className="staged">Staged</small>
                  )}
                </td>
                <td>
                  {!r.private && (
                    <button
                      className="icon"
                      aria-label={`Open ${r.title}`}
                      onClick={() => setDetailId(r.id)}
                    >
                      ↗
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ) : (
      <Empty
        title="No work here yet"
        text="Create a record, or adjust the filters to see your team's work."
      />
    );
  }
  function metric(
    title: string,
    value: any,
    note: string,
    onClick?: () => void,
  ) {
    return (
      <button className="metric" onClick={onClick} disabled={!onClick}>
        <span>
          {title}
          <i>↗</i>
        </span>
        <strong>{value ?? "—"}</strong>
        <small>{note}</small>
      </button>
    );
  }
  function exportCSV() {
    const rows = [
      ["Metric", "Value", "As of"],
      ...Object.entries(m)
        .filter(([, v]) => typeof v === "number" || v === null)
        .map(([k, v]) => [k, v ?? "Unavailable", m.asOf]),
    ];
    const csv = rows
      .map((row) =>
        row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(","),
      )
      .join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "flowlens-report.csv";
    a.click();
    URL.revokeObjectURL(url);
  }
  if (boot) return <div className="boot">Opening your workspace…</div>;
  if (!user) return <Login done={setUser} />;
  return (
    <div className="shell">
      <aside className="sidebar">
        <a className="brand" onClick={() => setPage("Portfolio")}>
          <b>⌁</b>flowlens<span>.</span>
        </a>
        <div className="workspace-name">
          <span className="org-avatar">
            {initials(root.organizations[0]?.name || "Your workspace")}
          </span>
          <div>
            <strong>
              {name(root.organizations[0]?.name || "Your workspace")}
            </strong>
            <small>Prototype workspace</small>
          </div>
        </div>
        <small className="nav-label">WORKSPACE</small>
        <nav>
          {nav.map((item, i) => (
            <button
              key={item}
              className={`${page === item ? "selected" : ""} ${i === 3 ? "divider" : ""}`}
              onClick={() => setPage(item)}
            >
              <span aria-hidden="true">
                {["▦", "◴", "◇", "▱", "⌘", "▣", "♧", "▥", "⌁", "⚙"][i]}
              </span>
              {item}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="prototype">
            <i />
            Locally connected<p>Four sources. One shared picture.</p>
          </div>
          <button
            className="user-button"
            onClick={() => {
              sessionStorage.removeItem("flowlens-token");
              setUser(null);
              setState(null);
              setProjectId("");
              setRoot({ projects: [], organizations: [], users: [] });
            }}
          >
            <b className="avatar">{initials(user.name)}</b>
            <span>
              <strong>{name(user.name)}</strong>
              <small>
                {user.isAdmin ? "Workspace admin" : "Member"} · Sign out
              </small>
            </span>
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div>
            Workspace <span>/</span>
            <strong>{page}</strong>
          </div>
          <div>
            <small className="demo-label">PROTOTYPE</small>
            <button
              className="icon"
              aria-label="View alerts"
              onClick={() => setPage("Overview")}
            >
              ♧
            </button>
            <b className="avatar small">{initials(user.name)}</b>
          </div>
        </header>
        <main>
          <div className="page-heading">
            <div>
              <small className="eyebrow">
                {page === "Portfolio"
                  ? "YOUR DELIVERY, IN FOCUS"
                  : name(p?.name)}
              </small>
              <h1>
                {page === "Portfolio"
                  ? "The bigger picture."
                  : page === "Overview"
                    ? "Project overview"
                    : page === "Meetings"
                      ? "Meetings & calendar"
                      : page === "Reports"
                        ? "Analytics & reports"
                        : page === "Settings"
                          ? "Sources & settings"
                          : page}
              </h1>
              <p>
                {page === "Portfolio"
                  ? "A little clarity on everything moving forward."
                  : "The work, the context, and the next steps."}
              </p>
            </div>
            <div className="heading-actions">
              {!!root.projects.length && (
                <select
                  aria-label="Selected project"
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                >
                  {root.projects.map((r: Row) => (
                    <option key={r.id} value={r.id}>
                      {name(r.name)}
                    </option>
                  ))}
                </select>
              )}
              {(user.isAdmin || canManage) && (
                <div className="create-menu">
                  <button onClick={() => setMenu(!menu)}>＋ Create new</button>
                  {menu && (
                    <div className="dropdown">
                      {(user.isAdmin
                        ? [
                            "organization",
                            "organizationMember",
                            "project",
                            "member",
                            "feature",
                            "milestone",
                          ]
                        : ["project", "member", "feature", "milestone"]
                      ).map((type) => (
                        <button key={type} onClick={() => entityForm(type)}>
                          {type === "organizationMember"
                            ? "Organization member"
                            : type}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          {error && (
            <div className="error" role="alert">
              {error}
              <button className="text-button" disabled={busy} onClick={() => page === "Portfolio" ? void refresh() : void loadProject()}>Retry</button>
              <button className="icon" onClick={() => setError("")}>
                ×
              </button>
            </div>
          )}
          {notice && (
            <div className="notice" role="status">
              ✓ {notice}
            </div>
          )}
          {busy && <div className="loading-bar" />}
          {page === "Portfolio" ? (
            <>
              <div className="portfolio-heading">
                <h2>
                  {root.projects.filter((r: Row) => r.isActive).length}{" "}
                  projects. <span>One direction.</span>
                </h2>
                <small>
                  {new Date().toLocaleDateString(undefined, {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                  })}
                </small>
              </div>
              <div className="project-grid">
                {root.projects.map((project: Row, i: number) => {
                  const s = portfolio[project.id];
                  return (
                    <article className="project-card" key={project.id}>
                      <div className="project-top">
                        <span className={`project-symbol tone-${i % 3}`}>
                          {i % 2 ? "⌘" : "◇"}
                        </span>
                        <Badge
                          value={s?.metrics.health || "INSUFFICIENT_DATA"}
                        />
                      </div>
                      <button
                        className="project-title"
                        onClick={() => {
                          setProjectId(project.id);
                          setPage("Overview");
                        }}
                      >
                        {name(project.name)}
                        <span aria-hidden="true">↗</span>
                      </button>
                      <p>
                        {project.description ||
                          "A new project, ready for its next chapter."}
                      </p>
                      <div className="completion">
                        <span>Issue completion</span>
                        <strong>
                          {s?.metrics.completion == null
                            ? "No synced scope"
                            : `${s.metrics.completion}%`}
                        </strong>
                      </div>
                      <div className="progress">
                        <i
                          style={{ width: `${s?.metrics.completion || 0}%` }}
                        />
                      </div>
                      <footer>
                        <div className="avatar-stack">
                          {s?.members.slice(0, 4).map((member: Row) => (
                            <b
                              key={member.id}
                              className="avatar small"
                              title={name(member.user.name)}
                            >
                              {initials(member.user.name)}
                            </b>
                          ))}
                          <small>{project._count.projectMembers} members</small>
                        </div>
                        <small>▣ {date(project.end_date)}</small>
                      </footer>
                    </article>
                  );
                })}
                {!root.projects.length && (
                  <Empty
                    title="Your first project starts here"
                    text="Create an organization, add your team, and bring your first project into focus."
                  />
                )}
              </div>
              <div className="portfolio-note">
                <strong>◇ Built on connected context</strong>
                <p>
                  Metrics reflect synced records. Missing data stays visible,
                  never disguised as progress.
                </p>
              </div>
            </>
          ) : !state ? (
            <Empty
              title={busy ? "Opening project…" : "Choose a project to begin"}
              text="Projects assigned to you will appear here."
            />
          ) : (
            <>
              <div className="context">
                <span>
                  <i />
                  {
                    state.connections.filter((c: Row) => c.state === "OK")
                      .length
                  }{" "}
                  of {state.connections.length} sources synced{" "}
                  <em>· Manual prototype data</em>
                </span>
                <button
                  className="text-button"
                  disabled={!canManage || busy}
                  onClick={() =>
                    act(async () => {
                      for (const c of state.connections)
                        if (c.state !== "DISCONNECTED")
                          await api(
                            `${endpoint}/connections/${c.id}/sync`,
                            "POST",
                          );
                    }, "Sources synced. Metrics refreshed.")
                  }
                >
                  ↻ {busy ? "Working…" : "Sync now"}
                </button>
              </div>
              {page === "Overview" && (
                <>
                  <div className="metrics">
                    {metric(
                      "Issue completion",
                      m.completion === null ? "—" : `${m.completion}%`,
                      `${m.totalIssues ?? "No"} synced issues in scope`,
                      () => {
                        setPage("Jira");
                        setTimeout(() => setKind("ISSUE"), 0);
                      },
                    )}
                    {metric(
                      "Blocked work",
                      m.totalIssues === null ? "—" : m.blocked.length,
                      "Issues needing a path forward",
                      () => {
                        setPage("Jira");
                        setTimeout(() => setStatus("BLOCKED"), 0);
                      },
                    )}
                    {metric(
                      "Open pull requests",
                      state.connections.some(
                        (c: Row) => c.provider === "GITHUB" && c.last_synced_at,
                      )
                        ? m.openPRs.length
                        : "—",
                      "Non-draft review and merge queue",
                      () => {
                        setPage("Development");
                        setTimeout(() => {
                          setKind("PULL_REQUEST");
                          setStatus("OPEN");
                        }, 0);
                      },
                    )}
                    {metric(
                      "Unresolved actions",
                      state.connections.some(
                        (c: Row) => c.provider === "MEET" && c.last_synced_at,
                      )
                        ? m.actions.length
                        : "—",
                      "Follow-ups from project conversations",
                      () => {
                        setPage("Meetings");
                        setTimeout(() => setKind("ACTION"), 0);
                      },
                    )}
                  </div>
                  <div className="two-column">
                    <section className="panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Delivery pulse</h2>
                          <p>Completed issues over the last {days} days</p>
                        </div>
                        <Badge value={m.health} />
                      </div>
                      <div className="chart">
                        {m.trend.map((point: Row) => (
                          <div
                            key={point.date}
                            title={`${point.date}: ${point.completed} completed`}
                          >
                            <i
                              style={{
                                height: `${Math.max(3, point.completed * 25)}px`,
                              }}
                            />
                            <small>
                              {new Date(point.date).getDate() % 5 === 0
                                ? date(point.date)
                                : ""}
                            </small>
                          </div>
                        ))}
                      </div>
                      <div className="chart-caption">
                        ● Synced Jira completion history{" "}
                        <span>Missing history is excluded</span>
                      </div>
                    </section>
                    <section className="panel">
                      <div className="panel-heading">
                        <div>
                          <h2>Needs a closer look</h2>
                          <p>Signals with supporting evidence</p>
                        </div>
                      </div>
                      {state.alerts
                        .filter((a: Row) => a.state === "OPEN")
                        .map((a: Row) => (
                          <div className="alert-row" key={a.id}>
                            <i />
                            <div>
                              <strong>{a.title}</strong>
                              <small>
                                {a.evidence.length} supporting records
                              </small>
                              <button
                                className="text-button"
                                onClick={() => {
                                  const r = records.find((r) =>
                                    a.evidence.includes(r.id),
                                  );
                                  if (r) setDetailId(r.id);
                                  else setPage("Features");
                                }}
                              >
                                Inspect evidence ↗
                              </button>
                            </div>
                            {canManage && (
                              <button
                                className="icon"
                                aria-label="Acknowledge alert"
                                onClick={() =>
                                  act(() =>
                                    api(
                                      `${endpoint}/alerts/${a.id}/acknowledge`,
                                      "POST",
                                    ),
                                  )
                                }
                              >
                                ✓
                              </button>
                            )}
                          </div>
                        ))}
                      {!state.alerts.some((a: Row) => a.state === "OPEN") && (
                        <Empty
                          title="A little breathing room."
                          text="No open alerts in the last sync."
                        />
                      )}
                    </section>
                  </div>
                  <section className="panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Recent work</h2>
                        <p>The latest movement across connected sources</p>
                      </div>
                      <button
                        className="text-button"
                        onClick={() => setPage("Activity")}
                      >
                        View activity ↗
                      </button>
                    </div>
                    {table(records.filter((r) => !r.private).slice(0, 5))}
                  </section>
                </>
              )}
              {["Jira", "Development", "Meetings"].includes(page) && (
                <>
                  <div className="work-toolbar">
                    <div className="tabs">
                      <button
                        className={kind === "ALL" ? "active" : ""}
                        onClick={() => setKind("ALL")}
                      >
                        All work
                      </button>
                      {allowedKinds.map((type) => (
                        <button
                          key={type}
                          className={kind === type ? "active" : ""}
                          onClick={() => setKind(type)}
                        >
                          {definitions[type]!.label}s{" "}
                          <small>
                            {records.filter((r) => r.kind === type).length}
                          </small>
                        </button>
                      ))}
                    </div>
                    {canManage && (
                      <select
                        aria-label="Create source record"
                        value=""
                        onChange={(e) => recordForm(e.target.value)}
                      >
                        <option value="">＋ Add record</option>
                        {allowedKinds.map((type) => (
                          <option key={type} value={type}>
                            {definitions[type]!.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <section className="panel">
                    <div className="table-toolbar">
                      <input
                        aria-label="Search work"
                        placeholder="Search titles or IDs…"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                      <div>
                        <select
                          aria-label="Filter status"
                          value={status}
                          onChange={(e) => setStatus(e.target.value)}
                        >
                          <option value="ALL">All statuses</option>
                          {[
                            ...new Set(
                              records
                                .filter((r) => allowedKinds.includes(r.kind))
                                .map((r) => r.status),
                            ),
                          ].map((v) => (
                            <option key={v} value={v}>
                              {label(v)}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Filter owner"
                          value={person}
                          onChange={(e) => setPerson(e.target.value)}
                        >
                          <option value="">Everyone</option>
                          {people.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {table(
                      visible.slice((pageNumber - 1) * 15, pageNumber * 15),
                    )}
                    <div className="pagination">
                      <span>
                        {visible.length} records ·{" "}
                        {Intl.DateTimeFormat().resolvedOptions().timeZone}
                      </span>
                      <div>
                        <button
                          disabled={pageNumber === 1}
                          onClick={() => setPageNumber(pageNumber - 1)}
                        >
                          Previous
                        </button>
                        <span>
                          {pageNumber} /{" "}
                          {Math.max(1, Math.ceil(visible.length / 15))}
                        </span>
                        <button
                          disabled={pageNumber * 15 >= visible.length}
                          onClick={() => setPageNumber(pageNumber + 1)}
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  </section>
                  {page === "Meetings" && (
                    <aside className="info">
                      Private events appear as busy intervals. Notes and
                      transcripts are shown only when available and permitted.
                      Scheduled events and actual Meet sessions are separate
                      records.
                    </aside>
                  )}
                </>
              )}
              {page === "Features" && (
                <div className="two-column">
                  <section className="panel">
                    <div className="panel-heading">
                      <div>
                        <h2>What we're building</h2>
                        <p>Features, ownership, and connected scope</p>
                      </div>
                      {canManage && (
                        <button
                          className="text-button"
                          onClick={() => entityForm("feature")}
                        >
                          ＋ Add feature
                        </button>
                      )}
                    </div>
                    {features.map((f) => {
                      const issues = records.filter(
                        (r) => r.kind === "ISSUE" && r.feature_id === f.id,
                      );
                      const percent = issues.length
                        ? Math.round(
                            (issues.filter((r) => r.status === "DONE").length /
                              issues.length) *
                              100,
                          )
                        : null;
                      return (
                        <div className="feature-row" key={f.id}>
                          <div>
                            <h3>◇ {f.name}</h3>
                            {canManage && (
                              <button
                                className="text-button"
                                onClick={() => entityForm("feature", f)}
                              >
                                Edit
                              </button>
                            )}
                          </div>
                          <p>
                            {personName(f.owner_id)} · Target{" "}
                            {date(f.target_date)}
                          </p>
                          <p>{f.description || "No description added."}</p>
                          <div className="progress">
                            <i style={{ width: `${percent || 0}%` }} />
                          </div>
                          <div className="completion">
                            <span>{issues.length} linked issues</span>
                            <strong>
                              {percent === null
                                ? "Scope unavailable"
                                : `${percent}% complete`}
                            </strong>
                          </div>
                          <div className="tag-row">
                            {issues.slice(0, 4).map((r) => (
                              <button
                                key={r.id}
                                onClick={() => setDetailId(r.id)}
                              >
                                {r.external_id}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                    {!features.length && (
                      <Empty
                        title="Give your scope some shape"
                        text="Add the features your team is working toward."
                      />
                    )}
                  </section>
                  <section className="panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Milestones</h2>
                        <p>The commitments along the way</p>
                      </div>
                      {canManage && (
                        <button
                          className="text-button"
                          onClick={() => entityForm("milestone")}
                        >
                          ＋ Add
                        </button>
                      )}
                    </div>
                    {state.milestones.map((r: Row) => (
                      <div className="milestone" key={r.id}>
                        <i className={r.completed_at ? "complete" : ""} />
                        <div>
                          <h3>{r.name}</h3>
                          <p>
                            {features.find((f) => f.id === r.feature_id)?.name}
                          </p>
                          <small>
                            {r.completed_at
                              ? `Completed ${date(r.completed_at)}`
                              : `Due ${date(r.planned_at)}`}
                          </small>
                        </div>
                        {canManage && (
                          <button
                            className="text-button"
                            onClick={() => entityForm("milestone", r)}
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    ))}
                  </section>
                </div>
              )}
              {page === "Team" && (
                <>
                  <div className="section-heading">
                    <p>
                      Declared capacity and assignments. Context, never a people
                      score.
                    </p>
                    {canManage && (
                      <button
                        className="secondary"
                        onClick={() => entityForm("member")}
                      >
                        ＋ Add member
                      </button>
                    )}
                  </div>
                  <div className="team-grid">
                    {members.map((member) => (
                      <button
                        className={`team-card ${person === member.user_id ? "chosen" : ""}`}
                        key={member.id}
                        onClick={() =>
                          setPerson(
                            person === member.user_id ? "" : member.user_id,
                          )
                        }
                      >
                        <b className="avatar large">
                          {initials(member.user.name)}
                        </b>
                        <h3>{name(member.user.name)}</h3>
                        <p>{member.project_role}</p>
                        <div>
                          <span>
                            <strong>
                              {
                                records.filter(
                                  (r) =>
                                    r.kind === "ISSUE" &&
                                    r.user_id === member.user_id &&
                                    r.status !== "DONE",
                                ).length
                              }
                            </strong>{" "}
                            active tasks
                          </span>
                          <span>
                            <strong>
                              {
                                records.filter(
                                  (r) =>
                                    r.kind === "PULL_REQUEST" &&
                                    r.status === "OPEN" &&
                                    r.details.reviewer_ids?.includes(
                                      member.user_id,
                                    ),
                                ).length
                              }
                            </strong>{" "}
                            reviews
                          </span>
                        </div>
                        <footer>
                          <span>Declared allocation</span>
                          <strong>{member.allocation_pct}%</strong>
                        </footer>
                      </button>
                    ))}
                  </div>
                  {person && (
                    <section className="panel">
                      <div className="panel-heading">
                        <div>
                          <h2>{personName(person)}'s work</h2>
                          <p>
                            Assigned work, authored records, and review requests
                          </p>
                        </div>
                        {canManage && (
                          <button
                            className="text-button"
                            onClick={() =>
                              setDialog({
                                title: "Declared allocation",
                                fields: [
                                  {
                                    key: "allocation_pct",
                                    label: "Project allocation (%)",
                                    type: "number",
                                    required: true,
                                  },
                                ],
                                initial: {
                                  allocation_pct:
                                    members.find(
                                      (member) => member.user_id === person,
                                    )?.allocation_pct ?? 100,
                                },
                                submit: (values) =>
                                  api(
                                    `${endpoint}/members/${person}/allocation`,
                                    "PATCH",
                                    {
                                      allocation_pct: Number(
                                        values.allocation_pct,
                                      ),
                                    },
                                  ),
                              })
                            }
                          >
                            Edit allocation
                          </button>
                        )}
                      </div>
                      {table(
                        records.filter(
                          (r) =>
                            r.user_id === person ||
                            r.details.reviewer_ids?.includes(person) ||
                            r.details.attendee_ids?.includes(person),
                        ),
                      )}
                    </section>
                  )}
                </>
              )}
              {page === "Reports" && (
                <>
                  <div className="section-heading">
                    <p>
                      Version {m.version} · As of{" "}
                      {new Date(m.asOf).toLocaleString()}
                    </p>
                    <div>
                      <select
                        aria-label="Reporting window"
                        value={days}
                        onChange={(e) => setDays(e.target.value)}
                      >
                        {["7", "30", "90"].map((v) => (
                          <option value={v} key={v}>
                            Last {v} days
                          </option>
                        ))}
                      </select>
                      <button className="secondary" onClick={exportCSV}>
                        Export CSV ↗
                      </button>
                    </div>
                  </div>
                  <div className="metrics">
                    {metric(
                      "Throughput",
                      m.throughput,
                      "Completed issues in the selected window",
                    )}
                    {metric(
                      "Lead time",
                      m.leadDays === null ? null : `${m.leadDays.toFixed(1)}d`,
                      "Source creation → completion",
                    )}
                    {metric(
                      "Cycle time",
                      m.cycleDays === null
                        ? null
                        : `${m.cycleDays.toFixed(1)}d`,
                      "First active transition → completion",
                    )}
                    {metric(
                      "Time to merge",
                      m.mergeDays === null
                        ? null
                        : `${m.mergeDays.toFixed(1)}d`,
                      "PR creation → merge",
                    )}
                  </div>
                  <section className="panel">
                    <div className="panel-heading">
                      <h2>Sprint commitments</h2>
                    </div>
                    <table>
                      <thead>
                        <tr>
                          <th>Sprint</th>
                          <th>Committed</th>
                          <th>Completed</th>
                          <th>Added</th>
                          <th>Removed</th>
                        </tr>
                      </thead>
                      <tbody>
                        {m.sprints.map((r: Row) => (
                          <tr key={r.id}>
                            <td>{r.title}</td>
                            {["committed", "completed", "added", "removed"].map(
                              (k) => (
                                <td key={k}>
                                  {r[k] ?? "Baseline unavailable"}
                                </td>
                              ),
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                  <div className="two-column">
                    <section className="panel">
                      <div className="panel-heading">
                        <h2>How the numbers work</h2>
                      </div>
                      {Object.entries(m.definitions).map(([k, v]) => (
                        <div className="definition" key={k}>
                          <strong>{k}</strong>
                          <p>{String(v)}</p>
                        </div>
                      ))}
                    </section>
                    <section className="panel">
                      <div className="panel-heading">
                        <h2>Saved snapshots</h2>
                      </div>
                      {state.snapshots.slice(0, 10).map((r: Row) => (
                        <div className="snapshot" key={r.id}>
                          <div>
                            <strong>
                              {new Date(r.calculated_at).toLocaleString()}
                            </strong>
                            <small>
                              Formula v{r.version} · {date(r.window_start)} –{" "}
                              {date(r.window_end)}
                            </small>
                          </div>
                          <span>
                            {r.values.completion === null
                              ? "—"
                              : `${r.values.completion}%`}
                          </span>
                        </div>
                      ))}
                      <aside className="info">
                        {m.missingDueDates} unfinished issues have no due date.
                        Missing history is unavailable.
                      </aside>
                    </section>
                  </div>
                </>
              )}
              {page === "Activity" && (
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>The project timeline</h2>
                      <p>Changes, syncs, and relationship corrections</p>
                    </div>
                    <input
                      aria-label="Search activity"
                      placeholder="Search activity…"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </div>
                  {state.activity
                    .filter((r: Row) =>
                      r.message.toLowerCase().includes(query.toLowerCase()),
                    )
                    .map((r: Row) => (
                      <div className="activity-row" key={r.id}>
                        <b className="activity-icon">
                          {r.event_type === "SYNC" ? "↻" : "⌁"}
                        </b>
                        <div>
                          <strong>{r.message}</strong>
                          <p>
                            {personName(r.actor_id)} · {label(r.event_type)}
                          </p>
                        </div>
                        <time>{new Date(r.occurred_at).toLocaleString()}</time>
                        {r.record_id &&
                          records.some(
                            (record) => record.id === r.record_id,
                          ) && (
                            <button
                              className="icon"
                              aria-label="Open affected record"
                              onClick={() => setDetailId(r.record_id)}
                            >
                              ↗
                            </button>
                          )}
                      </div>
                    ))}
                </section>
              )}
              {page === "Settings" && (
                <>
                  <div className="section-heading">
                    <div>
                      <h2>Source connections</h2>
                      <p>
                        Create your own records. Sync when you're ready. Nothing
                        runs in the background.
                      </p>
                    </div>
                  </div>
                  <div className="sources-grid">
                    {["GITHUB", "JIRA", "CALENDAR", "MEET"].map((provider) => {
                      const c = state.connections.find(
                        (r: Row) => r.provider === provider,
                      );
                      return (
                        <section className="source-card" key={provider}>
                          <div className="source-card-heading">
                            <b
                              className={`source-logo ${provider.toLowerCase()}`}
                            >
                              {provider === "GITHUB"
                                ? "⌘"
                                : provider === "JIRA"
                                  ? "◇"
                                  : "▣"}
                            </b>
                            <div>
                              <h3>
                                {
                                  {
                                    GITHUB: "GitHub",
                                    JIRA: "Jira",
                                    CALENDAR: "Google Calendar",
                                    MEET: "Google Meet",
                                  }[provider]
                                }
                              </h3>
                              <small>Simulated provider</small>
                            </div>
                          </div>
                          <Badge value={c?.state || "NOT_CONNECTED"} />
                          <p>
                            {c?.last_synced_at
                              ? `Last sync ${new Date(c.last_synced_at).toLocaleString()}`
                              : "Your first sync is still ahead."}
                          </p>
                          {canManage && (
                            <div className="source-actions">
                              {!c ? (
                                <button
                                  className="secondary"
                                  disabled={busy}
                                  onClick={() =>
                                    act(() =>
                                      api(`${endpoint}/connections`, "POST", {
                                        provider,
                                        name: `${name(p.name)} · ${provider}`,
                                      }),
                                    )
                                  }
                                >
                                  ＋ Connect source
                                </button>
                              ) : c.state === "DISCONNECTED" ? (
                                <button
                                  className="secondary"
                                  onClick={() =>
                                    act(() =>
                                      api(
                                        `${endpoint}/connections/${c.id}`,
                                        "PATCH",
                                        { state: "NEVER_SYNCED" },
                                      ),
                                    )
                                  }
                                >
                                  Reconnect
                                </button>
                              ) : (
                                <>
                                  <button
                                    className="secondary"
                                    disabled={busy}
                                    onClick={() =>
                                      act(
                                        () =>
                                          api(
                                            `${endpoint}/connections/${c.id}/sync`,
                                            "POST",
                                          ),
                                        "Source synced",
                                      )
                                    }
                                  >
                                    ↻ Sync now
                                  </button>
                                  <button
                                    className="text-button"
                                    onClick={() =>
                                      act(() =>
                                        api(
                                          `${endpoint}/connections/${c.id}`,
                                          "PATCH",
                                          { state: "DISCONNECTED" },
                                        ),
                                      )
                                    }
                                  >
                                    Disconnect
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </section>
                      );
                    })}
                  </div>
                  <section className="panel">
                    <div className="panel-heading">
                      <div>
                        <h2>Project configuration</h2>
                        <p>
                          Make the scope and thresholds meaningful for your team
                        </p>
                      </div>
                      {canManage && (
                        <button
                          className="text-button"
                          onClick={() => entityForm("project", p)}
                        >
                          Edit project
                        </button>
                      )}
                    </div>
                    <div className="settings-details">
                      <div>
                        <span>Target date</span>
                        <strong>{date(p.end_date)}</strong>
                      </div>
                      <div>
                        <span>Stale PR threshold</span>
                        <strong>{state.settings.stale_pr_days} days</strong>
                      </div>
                      <div>
                        <span>Assignment threshold</span>
                        <strong>
                          {state.settings.assignment_limit} issues
                        </strong>
                      </div>
                      {canManage && (
                        <button
                          className="secondary"
                          onClick={() =>
                            setDialog({
                              title: "Risk thresholds",
                              fields: [
                                {
                                  key: "stale_pr_days",
                                  label: "Stale PR age (days)",
                                  type: "number",
                                  required: true,
                                },
                                {
                                  key: "blocked_days",
                                  label: "Blocked age (days)",
                                  type: "number",
                                  required: true,
                                },
                                {
                                  key: "assignment_limit",
                                  label: "Active assignment warning",
                                  type: "number",
                                  required: true,
                                },
                              ],
                              initial: state.settings,
                              submit: (values) =>
                                api(
                                  `${endpoint}/settings`,
                                  "PATCH",
                                  Object.fromEntries(
                                    Object.entries(values).map(([k, v]) => [
                                      k,
                                      Number(v),
                                    ]),
                                  ),
                                ),
                            })
                          }
                        >
                          Configure rules
                        </button>
                      )}
                      {canManage && (
                        <button
                          className="text-button"
                          onClick={() =>
                            act(async () => {
                              const result = await api(
                                `${endpoint}/suggestions`,
                              );
                              if (!result.suggestions.length) {
                                setNotice(
                                  "No unlinked validated issue references found.",
                                );
                                return;
                              }
                              setDialog({
                                title: "Review a suggested link",
                                fields: [
                                  {
                                    key: "index",
                                    label: "Validated reference",
                                    options: result.suggestions.map(
                                      (suggestion: Row, index: number) => ({
                                        value: String(index),
                                        label: suggestion.title,
                                      }),
                                    ),
                                    required: true,
                                  },
                                ],
                                submit: (values) => {
                                  const { title: _title, ...link } =
                                    result.suggestions[Number(values.index)];
                                  return api(`${endpoint}/links`, "POST", link);
                                },
                              });
                            }, "Mapping suggestions checked")
                          }
                        >
                          Review Jira reference suggestions
                        </button>
                      )}
                    </div>
                    {user.isAdmin && (
                      <div className="organization-settings">
                        <strong>Organization</strong>
                        <span>
                          {name(
                            root.organizations.find(
                              (o: Row) => o.id === p.organization_id,
                            )?.name,
                          )}
                        </span>
                        <button
                          className="text-button"
                          onClick={() =>
                            entityForm(
                              "organization",
                              root.organizations.find(
                                (o: Row) => o.id === p.organization_id,
                              ),
                            )
                          }
                        >
                          Edit
                        </button>
                        <button
                          className="text-button"
                          onClick={() => entityForm("organizationMember")}
                        >
                          Add organization member
                        </button>
                      </div>
                    )}
                  </section>
                  <section className="panel">
                    <div className="panel-heading">
                      <h2>Manual sync history</h2>
                    </div>
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Provider</th>
                            <th>Started</th>
                            <th>State</th>
                            <th>Processed</th>
                            <th>Details</th>
                          </tr>
                        </thead>
                        <tbody>
                          {state.connections.flatMap((c: Row) =>
                            c.runs.map((r: Row) => (
                              <tr key={r.id}>
                                <td>{c.provider}</td>
                                <td>
                                  {new Date(r.started_at).toLocaleString()}
                                </td>
                                <td>
                                  <Badge value={r.state} />
                                </td>
                                <td>{r.processed}</td>
                                <td>{r.error || "—"}</td>
                              </tr>
                            )),
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </>
              )}
            </>
          )}
          <footer className="main-footer">
            <span>FlowLens · A clearer view of work.</span>
            <span>Project context, never people scores.</span>
          </footer>
        </main>
      </div>
      {dialog && (
        <Editor
          key={dialog.title}
          dialog={dialog}
          close={() => setDialog(null)}
          refresh={refresh}
        />
      )}
      {detail && !dialog && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDetailId("");
          }}
        >
          <section
            className="detail"
            role="dialog"
            aria-modal="true"
            aria-labelledby="detail-title"
          >
            <header>
              <small className="eyebrow">
                {definitions[detail.kind]?.provider} / {detail.external_id}
              </small>
              <button
                className="icon"
                aria-label="Close details"
                onClick={() => setDetailId("")}
              >
                ×
              </button>
            </header>
            <h2 id="detail-title">{detail.title}</h2>
            <div className="detail-status">
              <Badge value={detail.status} />
              <span>
                {detail.synced_at
                  ? `Synced ${date(detail.synced_at)}`
                  : "Staged · not synced"}
              </span>
            </div>
            <dl>
              <div>
                <dt>Owner</dt>
                <dd>{personName(detail.user_id)}</dd>
              </div>
              <div>
                <dt>Feature</dt>
                <dd>
                  {features.find((f) => f.id === detail.feature_id)?.name ||
                    "Not linked"}
                </dd>
              </div>
              <div>
                <dt>Source</dt>
                <dd>Simulated · {detail.external_id}</dd>
              </div>
            </dl>
            {Object.entries(detail.details).map(([key, value]) => {
              if (value === null || value === "" || key.endsWith("_ids"))
                return null;
              const related = records.find((r) => r.id === value);
              return (
                <div className="detail-field" key={key}>
                  <span>{label(key)}</span>
                  {related ? (
                    <button
                      className="text-button"
                      onClick={() => setDetailId(related.id)}
                    >
                      {related.external_id} · {related.title} ↗
                    </button>
                  ) : (
                    <p>
                      {key === "content" &&
                      (detail.details.availability !== "AVAILABLE" ||
                        (detail.details.expires_at &&
                          Date.parse(detail.details.expires_at) < Date.now()))
                        ? "Not available"
                        : String(value)}
                    </p>
                  )}
                </div>
              );
            })}
            {detail.kind === "ARTIFACT" && !detail.details.content && (
              <aside className="info">
                No notes or transcript available. No summary has been generated.
              </aside>
            )}
            <section className="detail-section">
              <h3>Related work</h3>
              {state?.links
                .filter(
                  (r: Row) =>
                    r.source_id === detail.id || r.target_id === detail.id,
                )
                .map((r: Row) => {
                  const related = records.find(
                    (item) =>
                      item.id ===
                      (r.source_id === detail.id ? r.target_id : r.source_id),
                  );
                  return (
                    <div className="linked-record" key={r.id}>
                      <div>
                        <button
                          className="text-button"
                          onClick={() => setDetailId(related?.id || "")}
                        >
                          {related?.external_id} · {related?.title}
                        </button>
                        <p>
                          {label(r.relation)} · {r.evidence}
                        </p>
                      </div>
                      {canManage && (
                        <button
                          className="icon"
                          aria-label="Remove link"
                          onClick={() =>
                            act(() =>
                              api(`${endpoint}/links/${r.id}`, "DELETE"),
                            )
                          }
                        >
                          ×
                        </button>
                      )}
                    </div>
                  );
                })}
              {canManage && (
                <button className="secondary" onClick={() => linkForm(detail)}>
                  ＋ Link related work
                </button>
              )}
            </section>
            <section className="detail-section">
              <h3>Status history</h3>
              {detail.history.map((h: Row, i: number) => (
                <div className="history" key={i}>
                  <span>
                    {h.from ? label(h.from) : "Created"} → {label(h.to)}
                  </span>
                  <small>{new Date(h.at).toLocaleString()}</small>
                </div>
              ))}
            </section>
            {canManage && (
              <footer>
                <button onClick={() => recordForm(detail.kind, detail)}>
                  Edit source record ↗
                </button>
              </footer>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
