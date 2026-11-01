export type SectionStatus = "draft" | "published" | "archived";

export interface SiteSection {
  id: string; type: string; title: string; slug: string; summary: string | null;
  content: Record<string, unknown>; sortOrder: number; status: SectionStatus; updatedAt: string;
}

export interface BlogPost {
  id: string; slug: string; title: string; excerpt: string | null; contentMarkdown: string;
  coverImageUrl: string | null; tags: string[]; status: SectionStatus | "review";
  source: "native" | "medium" | "imported"; sourceUrl: string | null; publishedAt: string | null;
  renderMode: "article" | "dynamic"; draftWorkerRevisionId: string | null;
  publishedWorkerRevisionId: string | null; updatedAt: string;
}
