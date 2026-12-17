// Application composition root: middleware and feature route registration only.
import { Hono } from "hono";
import { cors } from "hono/cors";
import { registerAdminCalendarRoutes } from "./http/admin-calendar";
import { registerAdminContentRoutes } from "./http/admin-content";
import { registerAdminSkillsRoutes } from "./http/admin-skills";
import { registerAdminWorkspacesRoutes } from "./http/admin-workspaces";
import { requireAdmin } from "./http/auth";
import { registerChatRoutes } from "./http/chat";
import { registerConsultationsRoutes } from "./http/consultations";
import { registerPublicContentRoutes } from "./http/public-content";
import { registerWorkspacesRoutes } from "./http/workspaces";
import { registerAdminMcpRoutes } from "./mcp/admin-mcp";

const app = new Hono<{ Bindings: Env }>();

app.use("/api/*", cors({
  origin: (origin, c) => origin === new URL(c.req.url).origin ? origin : "",
  credentials: true,
}));
app.use("/api/workspaces/*", async (c, next) => {
  await next();
  c.header("Cache-Control", "private, no-store");
});

registerPublicContentRoutes(app);
registerChatRoutes(app);
registerConsultationsRoutes(app);
registerWorkspacesRoutes(app);
registerAdminMcpRoutes(app);

app.use("/api/admin/*", requireAdmin);
registerAdminContentRoutes(app);
registerAdminCalendarRoutes(app);
registerAdminSkillsRoutes(app);
registerAdminWorkspacesRoutes(app);

app.notFound((c) => c.json({ error: "Not found" }, 404));
app.onError((error, c) => {
  console.error(JSON.stringify({ event: "request_error", path: c.req.path, message: error.message }));
  return c.json({ error: "Request failed", detail: error.message }, 500);
});

export default app;
