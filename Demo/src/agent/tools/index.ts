import { createContentTools } from "./content";
import { createOwnerConsultationTools, createVisitorConsultationTools } from "./consultations";
import { createDynamicBlogTools } from "./dynamic-blogs";
import { createPortfolioReadingTools } from "./portfolio";
import { createLearningBlogTool } from "./learning-blog";

export function createPortfolioTools(env: Pick<Env, "DB" | "NOTIFICATION_EMAIL" | "PUBLIC_URL" | "MEETING_URL">) {
  return [...createPortfolioReadingTools(env.DB), ...createVisitorConsultationTools(env)] as const;
}

export function createOwnerTools(env: Pick<Env, "DB" | "NOTIFICATION_EMAIL" | "PUBLIC_URL" | "MEETING_URL" | "LEARNING_BLOG_DRAFT">, workspaceId: string) {
  return [...createContentTools(env.DB), ...createDynamicBlogTools(env.DB), createLearningBlogTool(env), ...createOwnerConsultationTools(env, workspaceId)] as const;
}
