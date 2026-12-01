import { describe, expect, it, vi } from "vitest";
import { createBooking } from "../src/data/calendar";
import { searchPublishedPortfolio } from "../src/service/portfolio-search";

describe("Portfolio service", () => {
  it("searches only matching published records and bounds the result", async () => {
    const db = {
      prepare: (sql: string) => ({
        all: async () => ({
          results: sql.includes("site_sections")
            ? [
                {
                  id: "project-1",
                  type: "project",
                  title: "Agent Orchestrator",
                  slug: "agent-orchestrator",
                  summary: "A durable agent platform",
                  content_json: JSON.stringify({ stack: ["Cloudflare", "Pi Durable"] }),
                  sort_order: 1,
                  status: "published",
                  updated_at: "2030-01-02T00:00:00.000Z",
                },
                {
                  id: "unrelated",
                  type: "profile",
                  title: "Biography",
                  slug: "biography",
                  summary: "Professional background",
                  content_json: "{}",
                  sort_order: 2,
                  status: "published",
                  updated_at: "2030-01-01T00:00:00.000Z",
                },
              ]
            : [
                {
                  id: "article-1",
                  slug: "durable-agents",
                  title: "Durable agents on Cloudflare",
                  excerpt: "Building an agent orchestrator",
                  content_markdown: "Pi Durable keeps tasks recoverable.",
                  cover_image_url: null,
                  tags_json: JSON.stringify(["agents"]),
                  status: "published",
                  source: "native",
                  source_url: null,
                  published_at: "2030-01-03T00:00:00.000Z",
                  updated_at: "2030-01-03T00:00:00.000Z",
                },
              ],
        }),
      }),
    } as unknown as D1Database;

    const results = await searchPublishedPortfolio(db, {
      query: "orchestrator",
      type: "all",
      limit: 2,
    });

    expect(results).toHaveLength(2);
    expect(results.map(({ id }) => id)).toEqual(["project-1", "article-1"]);
    expect(results.every(({ details }) => details.length <= 4_000)).toBe(true);
    expect(results.map(({ id }) => id)).not.toContain("unrelated");
  });

  it("rejects unbounded search input before D1 access", async () => {
    const prepare = vi.fn();
    await expect(
      searchPublishedPortfolio({ prepare } as unknown as D1Database, {
        query: "portfolio",
        limit: 11,
      }),
    ).rejects.toThrow("limit must be between 1 and 10");
    expect(prepare).not.toHaveBeenCalled();
  });

  it("reuses a booking persisted for the same orchestrator task", async () => {
    const existing = {
      id: "booking-1",
      slot_id: "slot-1",
      workspace_id: "workspace-1",
      name: "Visitor",
      email: "visitor@example.com",
      topic: "Architecture",
      status: "confirmed",
      starts_at: "2030-01-02T15:00:00.000Z",
      ends_at: "2030-01-02T15:30:00.000Z",
      created_at: "2030-01-01T12:00:00.000Z",
    };
    const batch = vi.fn();
    const db = {
      prepare: (sql: string) => ({
        bind: () => ({ first: async () => (sql.includes("request_id") ? existing : null) }),
      }),
      batch,
    } as unknown as D1Database;

    const booking = await createBooking(db, {
      slotId: "slot-1",
      workspaceId: "workspace-1",
      name: "Visitor",
      email: "visitor@example.com",
      topic: "Architecture",
      requestId: "workspace-1:task-1",
    });

    expect(booking.id).toBe("booking-1");
    expect(batch).not.toHaveBeenCalled();
  });
});
