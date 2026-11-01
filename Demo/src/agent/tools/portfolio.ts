import { Type } from "@earendil-works/pi-ai";
import { defineTool } from "@earendil-works/pi-durable";
import { getPost, listPosts } from "../../data/blog";
import { getSection, listSections } from "../../data/content";
import { toolOutput as output } from "./shared";

export function createPortfolioReadingTools(db: D1Database) {
  return [
    defineTool({ name: "read_portfolio", description: "Read all published portfolio sections. Use this before answering questions about Oskar.", parameters: Type.Object({}), replay: "safe", execute: async () => output(await listSections(db)) }),
    defineTool({ name: "read_section", description: "Read one published portfolio section by slug.", parameters: Type.Object({ slug: Type.String() }), replay: "safe", execute: async ({ slug }) => output(await getSection(db, slug)) }),
    defineTool({ name: "read_blog", description: "List published blog posts or read one post by slug.", parameters: Type.Object({ slug: Type.Optional(Type.String()) }), replay: "safe", execute: async ({ slug }) => output(slug ? await getPost(db, slug) : await listPosts(db)) }),
  ] as const;
}
