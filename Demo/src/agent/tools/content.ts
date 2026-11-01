import { Type } from "@earendil-works/pi-ai";
import { defineTool } from "@earendil-works/pi-durable";
import { listPosts, savePost } from "../../data/blog";
import { listSections, saveSection } from "../../data/content";
import { toolOutput as output } from "./shared";

export function createContentTools(db: D1Database) {
  return [
    defineTool({ name: "admin_list_content", description: "List all portfolio sections and blog posts, including drafts.", parameters: Type.Object({}), replay: "safe", execute: async () => output({ sections: await listSections(db, true), posts: await listPosts(db, true) }) }),
    defineTool({
      name: "admin_save_section", description: "Create or update a portfolio section. This writes immediately and records a revision.",
      parameters: Type.Object({ id: Type.String(), type: Type.String(), title: Type.String(), slug: Type.String(), summary: Type.Union([Type.String(), Type.Null()]), content: Type.Record(Type.String(), Type.Unknown()), sortOrder: Type.Number(), status: Type.Union([Type.Literal("draft"), Type.Literal("published"), Type.Literal("archived")]) }),
      execute: async (args) => output(await saveSection(db, args, "owner-agent")),
    }),
    defineTool({
      name: "admin_save_blog_post", description: "Create or update a blog post. This writes immediately and records a revision.",
      parameters: Type.Object({ id: Type.String(), slug: Type.String(), title: Type.String(), summary: Type.Union([Type.String(), Type.Null()]), contentMarkdown: Type.String(), coverImageUrl: Type.Union([Type.String(), Type.Null()]), tags: Type.Array(Type.String()), status: Type.Union([Type.Literal("draft"), Type.Literal("review"), Type.Literal("published"), Type.Literal("archived")]), source: Type.Union([Type.Literal("native"), Type.Literal("medium"), Type.Literal("imported")]), sourceUrl: Type.Union([Type.String(), Type.Null()]), publishedAt: Type.Union([Type.String(), Type.Null()]) }),
      execute: async ({ summary, ...args }) => output(await savePost(db, { ...args, excerpt: summary }, "owner-agent")),
    }),
  ] as const;
}
