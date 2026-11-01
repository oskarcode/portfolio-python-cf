import { listPosts, savePost } from "../../data/blog";
import { listDynamicBlogRevisions, publishDynamicBlog, saveDynamicBlogDraft } from "../../data/dynamic-blogs";

export type DynamicBlogDraftInput = {
  id: string; slug: string; title: string; summary: string | null; contentMarkdown: string;
  coverImageUrl: string | null; tags: string[]; sourceUrl: string | null; workerSource: string;
};

export async function saveDynamicBlogProject(db: D1Database, input: DynamicBlogDraftInput, actor: string) {
  const { summary, workerSource, ...metadata } = input;
  const post = await savePost(db, { ...metadata, excerpt: summary, status: "draft", source: "native", publishedAt: null }, actor);
  const value = await saveDynamicBlogDraft(db, post.id, workerSource, actor);
  return { post, revision: { id: value.id, postId: value.postId, createdBy: value.createdBy, createdAt: value.createdAt, publishedAt: value.publishedAt }, previewUrl: `/api/admin/blog/${encodeURIComponent(post.id)}/preview` };
}

export async function listDynamicBlogProjectRevisions(db: D1Database, postId: string) {
  return listDynamicBlogRevisions(db, postId);
}

export async function publishDynamicBlogProject(db: D1Database, postId: string, revisionId?: string) {
  const value = await publishDynamicBlog(db, postId, revisionId);
  const post = (await listPosts(db, true)).find((item) => item.id === postId);
  return { published: true as const, revisionId: value.id, publicUrl: post ? `/blog/${post.slug}` : null };
}
