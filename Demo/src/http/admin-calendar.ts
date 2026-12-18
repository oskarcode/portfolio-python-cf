// Application ownership: Access-protected admin consultation calendar management routes.
import type { Hono } from "hono";
import { createSlot, listCalendar } from "../data/calendar";
import { cancelConsultation } from "../features/consultations/service";

export function registerAdminCalendarRoutes(app: Hono<{ Bindings: Env }>) {
  app.get("/api/admin/calendar", async (c) => c.json(await listCalendar(c.env.DB)));

  app.post("/api/admin/calendar/slots", async (c) => {
    const input = await c.req.json<{ startsAt?: string; endsAt?: string }>();
    const starts = input.startsAt ? new Date(input.startsAt) : null;
    const ends = input.endsAt ? new Date(input.endsAt) : null;
    if (
      !starts ||
      !ends ||
      Number.isNaN(starts.valueOf()) ||
      Number.isNaN(ends.valueOf()) ||
      starts <= new Date() ||
      ends <= starts ||
      ends.valueOf() - starts.valueOf() > 8 * 60 * 60 * 1_000
    ) {
      return c.json({ error: "Choose a future start and an end no more than eight hours later" }, 400);
    }
    try {
      return c.json(await createSlot(c.env.DB, starts.toISOString(), ends.toISOString()), 201);
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "Could not add this time" }, 409);
    }
  });

  app.delete("/api/admin/calendar/slots/:id", async (c) => {
    const cancellation = await cancelConsultation(c.env, c.req.param("id"));
    return cancellation
      ? c.json(cancellation)
      : c.json({ error: "That time is already cancelled, missing, or changed before cancellation" }, 409);
  });
}
