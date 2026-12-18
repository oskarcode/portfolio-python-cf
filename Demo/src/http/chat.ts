// Application ownership: anonymous portfolio visitor chat and lightweight booking/inquiry lead capture.
import type { Hono } from "hono";
import { anonymousChat } from "../agent/anonymous";
import { createLead } from "../data/leads";
import { notifyOwnerOfHandoff } from "../platform/email";
import type { ChatMessage } from "../shared/types";

export function registerChatRoutes(app: Hono<{ Bindings: Env }>) {
  app.post("/api/chat", async (c) => {
    const input = await c.req.json<{ messages?: ChatMessage[] }>();
    if (!Array.isArray(input.messages) || input.messages.length === 0) {
      return c.json({ error: "messages are required" }, 400);
    }
    const messages = input.messages.filter(
      (message): message is ChatMessage =>
        (message.role === "user" || message.role === "assistant") &&
        typeof message.content === "string" &&
        message.content.length <= 4_000,
    );
    if (messages.length === 0) return c.json({ error: "No valid messages" }, 400);
    if (messages.at(-1)?.role !== "user") {
      return c.json({ error: "The latest anonymous message must come from the visitor" }, 400);
    }
    return c.json({ answer: await anonymousChat(c.env, messages) });
  });

  app.post("/api/inquiries", async (c) => {
    const input = await c.req.json<{
      name?: string;
      email?: string;
      company?: string;
      message?: string;
      transcript?: ChatMessage[];
    }>();
    if (
      !input.name?.trim() ||
      !input.email?.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/) ||
      !input.message?.trim()
    ) {
      return c.json({ error: "A valid name, email, and message are required" }, 400);
    }
    const workspaceId = crypto.randomUUID();
    const lead = await createLead(c.env.DB, {
      workspaceId,
      name: input.name.trim(),
      email: input.email.trim(),
      company: input.company?.trim(),
      intent: input.message.trim(),
    });
    c.executionCtx.waitUntil(
      notifyOwnerOfHandoff(c.env, {
        name: input.name.trim(),
        email: input.email.trim(),
        company: input.company?.trim(),
        intent: input.message.trim(),
        workspaceId,
        origin: new URL(c.req.url).origin,
      }).catch(() => undefined),
    );
    return c.json({ ok: true, leadId: lead.id }, 201);
  });
}
