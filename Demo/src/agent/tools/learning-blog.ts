import { Type } from "@earendil-works/pi-ai";
import { defineTool } from "@earendil-works/pi-durable";
import { toolOutput } from "./shared";

/** Read the one current Markdown handoff, never arbitrary learning files or chat history. */
export function createLearningBlogTool(binding: Pick<Env, "LEARNING_BLOG_DRAFT">) {
  return defineTool({
    name: "read_learning_blog_draft",
    description: "Read the latest blog-content handoff from the private learning assistant. Use in owner chat when asked to create a portfolio article from what Oskar learned; this only reads, never publishes.",
    parameters: Type.Object({}),
    replay: "safe",
    execute: async () => {
      const response = await binding.LEARNING_BLOG_DRAFT.fetch("https://learning.internal/current");
      if (response.status === 404) return toolOutput({ error: "No learning blog draft saved yet. Run /technical-blog-content in the learning assistant first." });
      if (!response.ok) throw new Error("Learning blog draft unavailable");
      const draft: unknown = await response.json();
      if (!draft || typeof draft !== "object" || !("content" in draft) ||
        typeof draft.content !== "string" || !draft.content ||
        new TextEncoder().encode(draft.content).length > 128000 ||
        !("revision" in draft) || typeof draft.revision !== "string" ||
        !/^[a-f0-9]{64}$/.test(draft.revision))
        throw new Error("Invalid learning blog draft");
      return toolOutput({ content: draft.content, revision: draft.revision });
    },
  });
}
