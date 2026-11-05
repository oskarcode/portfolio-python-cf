import { describe, expect, it } from "vitest";
import { createLearningBlogTool } from "../src/agent/tools/learning-blog";

const run = (response: Response) => {
  const binding = {
    fetch: async (request: RequestInfo | URL) => {
      expect(String(request)).toBe("https://learning.internal/current");
      return response;
    },
  } as Service;
  return createLearningBlogTool({ LEARNING_BLOG_DRAFT: binding }).execute({}, null as never, null as never);
};

describe("owner-only learning blog reader", () => {
  it("returns the latest Markdown with its revision", async () => {
    const result = await run(Response.json({ content: "# Article\n", revision: "a".repeat(64) }));
    expect(JSON.stringify(result)).toContain("# Article");
    expect(JSON.stringify(result)).toContain("a".repeat(64));
  });
  it("reports a missing draft without pretending it was imported", async () => {
    const result = await run(new Response(null, { status: 404 }));
    expect(JSON.stringify(result)).toContain("No learning blog draft saved yet");
  });
  it("rejects malformed draft responses", async () => {
    await expect(run(Response.json({ content: "# Article", revision: "bad" })))
      .rejects.toThrow("Invalid learning blog draft");
  });
});
