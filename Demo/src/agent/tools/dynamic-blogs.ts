import { Type } from "@earendil-works/pi-ai";
import { defineTool } from "@earendil-works/pi-durable";
import { listDynamicBlogProjectRevisions, publishDynamicBlogProject, saveDynamicBlogProject } from "../../features/dynamic-blogs/service";
import { toolOutput as output } from "./shared";

export function createDynamicBlogTools(db: D1Database) {
  return [
    defineTool({
      name: "admin_save_dynamic_blog", description: "Create or update a draft blog as a complete isolated frontend. Write a single self-contained JavaScript Worker module that exports a default fetch handler and returns the full responsive HTML/CSS/JS experience. Inline every style, script, and required asset; network access and external browser resources are blocked. Design it as an immersive iframe viewport with its own title, readable navigation, responsive internal scrolling, and no dependency on the portfolio page around it. Save only as a draft; use admin_publish_dynamic_blog after Oskar reviews the preview.",
      parameters: Type.Object({ id: Type.String(), slug: Type.String(), title: Type.String(), summary: Type.Union([Type.String(), Type.Null()]), contentMarkdown: Type.String({ description: "Plain-text or Markdown fallback and searchable article content." }), coverImageUrl: Type.Union([Type.String(), Type.Null()]), tags: Type.Array(Type.String()), sourceUrl: Type.Union([Type.String(), Type.Null()]), workerSource: Type.String({ minLength: 1, maxLength: 262_144 }) }),
      execute: async (args) => output(await saveDynamicBlogProject(db, args, "owner-agent")),
    }),
    defineTool({ name: "admin_list_dynamic_blog_revisions", description: "List immutable frontend revisions for one dynamic blog before publishing or rolling back.", parameters: Type.Object({ postId: Type.String() }), replay: "safe", execute: async ({ postId }) => output(await listDynamicBlogProjectRevisions(db, postId)) }),
    defineTool({ name: "admin_publish_dynamic_blog", description: "Publish the latest draft or a selected prior frontend revision only after Oskar explicitly confirms publication. Selecting an older revision performs a rollback.", parameters: Type.Object({ postId: Type.String(), revisionId: Type.Optional(Type.String()) }), execute: async ({ postId, revisionId }) => output(await publishDynamicBlogProject(db, postId, revisionId)) }),
  ] as const;
}
