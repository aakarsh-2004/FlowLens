import assert from "node:assert/strict";
import { prisma } from "../src/lib/prisma.js";
import { AuthService } from "../src/modules/auth/auth.service.js";
import { workspace, projectWorkspace } from "../src/modules/workspace/workspace.service.js";
import { kinds } from "../src/modules/workspace/workspace.schema.js";

try {
  const password = process.env.DEMO_PASSWORD;
  assert(password, "DEMO_PASSWORD is required");
  const session = await new AuthService().login({ email: "admin@flowlens.demo", password });
  assert.equal(session.user.isAdmin, true);
  const actor = { id: session.user.id, isAdmin: session.user.isAdmin };
  const root = await workspace(actor);
  const projects = root.projects.filter((project) => project.name.startsWith("[Demo]"));
  assert.equal(projects.length, 2);
  for (const project of projects) {
    const state = await projectWorkspace(actor, project.id);
    assert.equal(state.connections.length, 4);
    assert(state.connections.every((connection) => connection.state === "OK"));
    assert.equal(state.members.length, 5);
    for (const kind of kinds) assert(state.records.some((record: any) => record.kind === kind), `Missing demo ${kind}`);
    assert(state.records.every((record: any) => record.synced_at));
    assert.equal(state.metrics.totalIssues, 12);
    console.log(`${project.name}: ${state.records.length} synced records, 5 members, all four sources ready.`);
  }
  console.log("Demo login and dashboard data verified. Credentials were not printed.");
} finally {
  await prisma.$disconnect();
}
