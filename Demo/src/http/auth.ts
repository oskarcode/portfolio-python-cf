import type { MiddlewareHandler } from "hono";

const ADMIN_EMAILS = new Set(["oskar@cloudflare.com", "oskarmansanqu@icloud.com"]);
const isLocal = (request: Request) => ["localhost", "127.0.0.1"].includes(new URL(request.url).hostname);

export const adminEmail = (request: Request) => request.headers.get("Cf-Access-Authenticated-User-Email")?.trim().toLowerCase() ?? null;

export const requireAdmin: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  const email = adminEmail(c.req.raw);
  if (!isLocal(c.req.raw) && (!email || !ADMIN_EMAILS.has(email))) return c.json({ error: "Cloudflare Access authentication required" }, 401);
  await next();
};
