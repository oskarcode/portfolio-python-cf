import { listPosts } from "../data/blog";
import { listSections } from "../data/content";
import type {
  PortfolioSearchInput,
  PortfolioSearchResult,
  PortfolioSearchType,
} from "./portfolio-contracts";

const MAX_QUERY_CHARACTERS = 200;
const MAX_RESULTS = 10;
const MAX_DETAIL_CHARACTERS = 4_000;
const SEARCH_TYPES = new Set<PortfolioSearchType>(["all", "section", "article"]);

const requiredText = (value: unknown, name: string, maximum: number): string => {
  if (typeof value !== "string") throw new Error(`${name} is required`);
  const text = value.trim();
  if (!text) throw new Error(`${name} is required`);
  if (text.length > maximum) throw new Error(`${name} is too long`);
  return text;
};

const searchInput = (value: PortfolioSearchInput): Required<PortfolioSearchInput> => {
  const query = requiredText(value?.query, "query", MAX_QUERY_CHARACTERS);
  const type = value?.type ?? "all";
  if (!SEARCH_TYPES.has(type)) throw new Error("type must be all, section, or article");
  const limit = value?.limit ?? 6;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_RESULTS) {
    throw new Error(`limit must be between 1 and ${MAX_RESULTS}`);
  }
  return { query, type, limit };
};

const searchable = (value: unknown): string =>
  typeof value === "string" ? value : JSON.stringify(value);

/** Search only published portfolio records and return bounded model-facing evidence. */
export async function searchPublishedPortfolio(
  db: D1Database,
  rawInput: PortfolioSearchInput,
): Promise<PortfolioSearchResult[]> {
  const input = searchInput(rawInput);
  const [sections, posts] = await Promise.all([listSections(db), listPosts(db)]);
  const query = input.query.toLocaleLowerCase();
  const candidates: Array<PortfolioSearchResult & { score: number }> = [];

  if (input.type === "all" || input.type === "section") {
    for (const section of sections) {
      const details = searchable(section.content).slice(0, MAX_DETAIL_CHARACTERS);
      const haystack = `${section.title}\n${section.summary ?? ""}\n${details}`.toLocaleLowerCase();
      if (!haystack.includes(query)) continue;
      candidates.push({
        id: section.id,
        type: "section",
        title: section.title,
        summary: section.summary ?? "",
        details,
        url: `/#${encodeURIComponent(section.slug)}`,
        updatedAt: section.updatedAt,
        score: section.title.toLocaleLowerCase().includes(query) ? 2 : 1,
      });
    }
  }

  if (input.type === "all" || input.type === "article") {
    for (const post of posts) {
      const details = post.contentMarkdown.slice(0, MAX_DETAIL_CHARACTERS);
      const haystack =
        `${post.title}\n${post.excerpt ?? ""}\n${post.tags.join(" ")}\n${details}`.toLocaleLowerCase();
      if (!haystack.includes(query)) continue;
      candidates.push({
        id: post.id,
        type: "article",
        title: post.title,
        summary: post.excerpt ?? "",
        details,
        url: `/blog/${encodeURIComponent(post.slug)}`,
        updatedAt: post.updatedAt,
        score: post.title.toLocaleLowerCase().includes(query) ? 2 : 1,
      });
    }
  }

  return candidates
    .sort(
      (left, right) => right.score - left.score || right.updatedAt.localeCompare(left.updatedAt),
    )
    .slice(0, input.limit)
    .map(({ score: _score, ...result }) => result);
}

export const portfolioServiceRequiredText = requiredText;
