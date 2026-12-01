import type { Hono } from "hono";
import { anonymousChat } from "../agent/anonymous";
import { createOrchestratorInvitation } from "../data/orchestrator-invitations";
import { notifyOwnerOfHandoff, sendOrchestratorChatInvitation } from "../platform/email";
import type { ChatMessage } from "../shared/types";

export function registerChatRoutes(app: Hono<{ Bindings: Env }>) {
  app.post("/api/chat", async (c) => {
    const input = await c.req.json<{ messages?: ChatMessage[] }>();
    if (!Array.isArray(input.messages) || input.messages.length === 0)
      return c.json({ error: "messages are required" }, 400);
    const messages = input.messages.filter(
      (message): message is ChatMessage =>
        (message.role === "user" || message.role === "assistant") &&
        typeof message.content === "string" &&
        message.content.length <= 4_000,
    );
    if (messages.length === 0) return c.json({ error: "No valid messages" }, 400);
    if (messages.at(-1)?.role !== "user")
      return c.json({ error: "The latest anonymous message must come from the visitor" }, 400);
    return c.json({ answer: await anonymousChat(c.env, messages) });
  });

  app.post("/api/handoff", async (c) => {
    const input = await c.req.json<{
      name?: string;
      email?: string;
      company?: string;
      intent?: string;
      summary?: string;
      transcript?: ChatMessage[];
      consent?: boolean;
    }>();
    if (input.consent !== true) return c.json({ error: "Consent is required" }, 400);
    if (!input.name?.trim() || !input.email?.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
      return c.json({ error: "A valid name and email are required" }, 400);
    }
    const intent = input.intent ?? "Talk with Oskar";
    try {
      const invitation = await createOrchestratorInvitation(c.env.DB, {
      name: input.name,
      email: input.email,
      company: input.company,
      intent,
        transcript: input.transcript ?? [],
      });
      const invitationUrl = `${c.env.AGENT_ORCHESTRATOR_PORTFOLIO_URL.replace(/\/$/u, "")}/invitations/${encodeURIComponent(invitation.token)}`;
      await sendOrchestratorChatInvitation(c.env, {
        email: invitation.email,
        name: invitation.name,
        invitationUrl,
      });
      c.executionCtx.waitUntil(
        notifyOwnerOfHandoff(c.env, {
          name: invitation.name,
          email: invitation.email,
          company: invitation.company ?? undefined,
          intent: invitation.intent,
          workspaceId: invitation.workspaceId,
          origin: c.env.AGENT_ORCHESTRATOR_ADMIN_URL,
        }).catch((error: unknown) =>
          console.error(
            JSON.stringify({
      event: "handoff_notification_failed",
              invitationId: invitation.id,
      error: error instanceof Error ? error.message : String(error),
            }),
          ),
        ),
      );
      return c.json(
        {
          invitationId: invitation.id,
          email: invitation.email,
          message: "Check your email to verify your address and continue the conversation.",
        },
        202,
      );
    } catch (error) {
      return c.json(
        { error: error instanceof Error ? error.message : "Unable to create invitation" },
        400,
      );
    }
  });
}
