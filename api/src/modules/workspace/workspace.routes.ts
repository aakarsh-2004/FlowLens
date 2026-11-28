import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../../middlewares/auth.js";
import { loadActor } from "../../middlewares/actor.js";
import { prisma } from "../../lib/prisma.js";
import { HttpError } from "../../lib/http-error.js";
import {
  connectionSchema,
  linkSchema,
  recordSchema,
  settingsSchema,
} from "./workspace.schema.js";
import {
  projectAccess,
  projectWorkspace,
  saveLink,
  saveRecord,
  synchronize,
  workspace,
} from "./workspace.service.js";

export const workspaceRouter: Router = Router();
workspaceRouter.use(authenticate, loadActor);
workspaceRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});
const id = (value: unknown) => z.uuid().parse(value);
workspaceRouter.get("/workspace", async (req, res) => {
  res.json(await workspace(req.actor!));
});
workspaceRouter.get("/projects/:projectId/workspace", async (req, res) => {
  const days = z.coerce
    .number()
    .int()
    .min(1)
    .max(365)
    .default(30)
    .parse(req.query.days);
  res.json(await projectWorkspace(req.actor!, id(req.params.projectId), days));
});
workspaceRouter.post("/projects/:projectId/connections", async (req, res) => {
  const projectId = id(req.params.projectId);
  await projectAccess(req.actor!, projectId, true);
  const input = connectionSchema.parse(req.body);
  res.status(201).json(
    await prisma.source_connections.create({
      data: { ...input, project_id: projectId },
    }),
  );
});
workspaceRouter.post(
  "/projects/:projectId/connections/:connectionId/sync",
  async (req, res) => {
    res.json(
      await synchronize(
        req.actor!,
        id(req.params.projectId),
        id(req.params.connectionId),
      ),
    );
  },
);
workspaceRouter.patch(
  "/projects/:projectId/connections/:connectionId",
  async (req, res) => {
    const projectId = id(req.params.projectId);
    await projectAccess(req.actor!, projectId, true);
    const input = z
      .object({ state: z.enum(["DISCONNECTED", "NEVER_SYNCED"]) })
      .parse(req.body);
    const result = await prisma.source_connections.updateMany({
      where: { id: id(req.params.connectionId), project_id: projectId },
      data: input,
    });
    if (!result.count) throw new HttpError(404, "Connection not found");
    res.json({ status: "ok" });
  },
);
workspaceRouter.post("/projects/:projectId/records", async (req, res) => {
  res
    .status(201)
    .json(
      await saveRecord(
        req.actor!,
        id(req.params.projectId),
        recordSchema.parse(req.body),
      ),
    );
});
workspaceRouter.put(
  "/projects/:projectId/records/:recordId",
  async (req, res) => {
    res.json(
      await saveRecord(
        req.actor!,
        id(req.params.projectId),
        recordSchema.parse(req.body),
        id(req.params.recordId),
      ),
    );
  },
);
workspaceRouter.get("/projects/:projectId/records", async (req, res) => {
  const state = await projectWorkspace(req.actor!, id(req.params.projectId));
  const query = z
    .object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(25),
      q: z.string().default(""),
      kind: z.string().optional(),
      status: z.string().optional(),
      user_id: z.uuid().optional(),
      feature_id: z.uuid().optional(),
    })
    .parse(req.query);
  const records = state.records.filter(
    (r: any) =>
      (!query.kind || r.kind === query.kind) &&
      (!query.status || r.status === query.status) &&
      (!query.user_id || r.user_id === query.user_id) &&
      (!query.feature_id || r.feature_id === query.feature_id) &&
      `${r.title} ${r.external_id}`
        .toLowerCase()
        .includes(query.q.toLowerCase()),
  );
  res.json({
    data: records.slice(
      (query.page - 1) * query.limit,
      query.page * query.limit,
    ),
    total: records.length,
    page: query.page,
    limit: query.limit,
  });
});
workspaceRouter.patch(
  "/projects/:projectId/members/:userId/allocation",
  async (req, res) => {
    const projectId = id(req.params.projectId);
    await projectAccess(req.actor!, projectId, true);
    const input = z
      .object({ allocation_pct: z.number().int().min(0).max(100) })
      .parse(req.body);
    const result = await prisma.project_members.updateMany({
      where: { project_id: projectId, user_id: id(req.params.userId) },
      data: input,
    });
    if (!result.count) throw new HttpError(404, "Project member not found");
    res.json({ status: "ok" });
  },
);
workspaceRouter.get("/projects/:projectId/suggestions", async (req, res) => {
  const state = await projectWorkspace(req.actor!, id(req.params.projectId));
  if (!state.canManage)
    throw new HttpError(403, "Organization admin access required");
  const suggestions = state.records
    .filter((r: any) => r.kind === "PULL_REQUEST")
    .flatMap((pr: any) => {
      const tokens = `${pr.title} ${pr.details.branch}`
        .toUpperCase()
        .split(/[^A-Z0-9-]+/);
      return state.records
        .filter(
          (r: any) =>
            r.kind === "ISSUE" &&
            tokens.includes(r.external_id.toUpperCase()) &&
            !state.links.some(
              (l) => l.source_id === pr.id && l.target_id === r.id,
            ),
        )
        .map((issue: any) => ({
          source_id: pr.id,
          target_id: issue.id,
          relation: "REFERENCES",
          evidence: `Validated issue key ${issue.external_id} in PR title/branch; awaiting manager confirmation`,
          title: `${pr.external_id} → ${issue.external_id}`,
        }));
    });
  res.json({ suggestions });
});
workspaceRouter.post("/projects/:projectId/links", async (req, res) => {
  res
    .status(201)
    .json(
      await saveLink(
        req.actor!,
        id(req.params.projectId),
        linkSchema.parse(req.body),
      ),
    );
});
workspaceRouter.delete(
  "/projects/:projectId/links/:linkId",
  async (req, res) => {
    const projectId = id(req.params.projectId);
    await projectAccess(req.actor!, projectId, true);
    const state = await projectWorkspace(req.actor!, projectId);
    const link = state.links.find((l) => l.id === id(req.params.linkId));
    if (!link) throw new HttpError(404, "Link not found");
    await prisma.$transaction([
      prisma.record_links.delete({ where: { id: link.id } }),
      prisma.activity_events.create({
        data: {
          project_id: projectId,
          actor_id: req.actor!.id,
          record_id: link.source_id,
          event_type: "LINK_REMOVED",
          message: "Manual relationship removed",
        },
      }),
    ]);
    res.json({ status: "ok" });
  },
);
workspaceRouter.patch("/projects/:projectId/settings", async (req, res) => {
  const projectId = id(req.params.projectId);
  await projectAccess(req.actor!, projectId, true);
  const input = settingsSchema.parse(req.body);
  await prisma.$transaction([
    prisma.projects.update({
      where: { id: projectId },
      data: { settings: input },
    }),
    prisma.activity_events.create({
      data: {
        project_id: projectId,
        actor_id: req.actor!.id,
        event_type: "SETTINGS_CHANGED",
        message: "Risk thresholds updated",
      },
    }),
  ]);
  res.json(input);
});
workspaceRouter.post(
  "/projects/:projectId/alerts/:alertId/acknowledge",
  async (req, res) => {
    const projectId = id(req.params.projectId);
    await projectAccess(req.actor!, projectId, true);
    const result = await prisma.risk_alerts.updateMany({
      where: { id: id(req.params.alertId), project_id: projectId },
      data: { state: "ACKNOWLEDGED", acknowledged_by: req.actor!.id },
    });
    if (!result.count) throw new HttpError(404, "Alert not found");
    res.json({ status: "ok" });
  },
);
