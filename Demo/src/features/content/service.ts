import { listPosts, savePost } from "../../data/blog";
import { listSections, saveSection } from "../../data/content";

export async function listContentCatalog(db: D1Database, includeUnpublished = false) {
  const [sections, posts] = await Promise.all([listSections(db, includeUnpublished), listPosts(db, includeUnpublished)]);
  return { sections, posts };
}

export { savePost, saveSection };
