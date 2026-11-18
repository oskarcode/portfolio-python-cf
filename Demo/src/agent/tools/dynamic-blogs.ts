import { Type } from "@earendil-works/pi-ai";
import { defineTool } from "@earendil-works/pi-durable";
import { listDynamicBlogProjectRevisions, publishDynamicBlogProject, saveDynamicBlogProject } from "../../features/dynamic-blogs/service";
import { toolOutput as output } from "./shared";

export function createDynamicBlogTools(db: D1Database) {
  return [
    defineTool({
      name: "admin_save_dynamic_blog", description: "Create or update a draft topic hub as one complete self-contained frontend. Portfolio-native technical articles should be child chapters of the closest coherent hub; create an expandable hub with the first chapter only when no related topic exists. Preserve every existing chapter when updating. Write one JavaScript Worker module with a default fetch handler, an integrated collection shell, stable child anchors, consistent typography, compact desktop and mobile chapter navigation, normal document scrolling, and a visible link back to the portfolio blog. Inline every style, script, and required asset. Save only as a draft; use admin_publish_dynamic_blog after Oskar reviews the preview.",
      parameters: Type.Object({ id: Type.String(), slug: Type.String(), title: Type.String(), summary: Type.Union([Type.String(), Type.Null()]), contentMarkdown: Type.String({ description: "Complete Markdown fallback for the topic and every child chapter." }), coverImageUrl: Type.Union([Type.String(), Type.Null()]), tags: Type.Array(Type.String()), sourceUrl: Type.Union([Type.String(), Type.Null()]), workerSource: Type.String({ minLength: 1, maxLength: 1_000_000 }) }),
      execute: async (args) => output(await saveDynamicBlogProject(db, args, "owner-agent")),
    }),
    defineTool({ name: "admin_list_dynamic_blog_revisions", description: "List immutable frontend revisions for one dynamic blog before publishing or rolling back.", parameters: Type.Object({ postId: Type.String() }), replay: "safe", execute: async ({ postId }) => output(await listDynamicBlogProjectRevisions(db, postId)) }),
    defineTool({ name: "admin_publish_dynamic_blog", description: "Publish the latest draft or a selected prior frontend revision only after Oskar explicitly confirms publication. Selecting an older revision performs a rollback.", parameters: Type.Object({ postId: Type.String(), revisionId: Type.Optional(Type.String()) }), execute: async ({ postId, revisionId }) => output(await publishDynamicBlogProject(db, postId, revisionId)) }),
  ] as const;
}
