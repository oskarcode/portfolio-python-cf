// Application ownership: Blog index and article reader views.
import { useEffect, useState } from "react";
import { api } from "../api";
import type { BlogPost } from "../../shared/types";
import { Layout } from "../components/Layout";
import { ChatResponse } from "../components/ChatResponse";

/**
 * Input:
 * - The typed parameters shown in the function signature.
 * Output:
 * - The declared return value or Promise; thrown errors follow the caller.
 * What this function does:
 * - It owns the Blog operation for this module.
 */
export function Blog() {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  useEffect(() => { api.posts().then((data) => setPosts(data.posts)).catch(() => undefined); }, []);
  return <Layout>
    <section className="blog-hero"><span className="eyebrow">WRITING & NOTES</span><h1>Technical ideas made practical.</h1><p>Practical writing in English and Chinese about Cloudflare, cloud architecture, security, AI agents, solutions engineering, and Tech Sales.</p></section>
    <section className="blog-grid" aria-label="Published articles">{posts.map((post, index) => {
      const isChinese = /[\u3400-\u9fff]/.test(`${post.title} ${post.excerpt ?? ""}`);
      return <a className="blog-card" href={`/blog/${post.slug}`} key={post.id} lang={isChinese ? "zh-CN" : undefined}>
        <span className="post-index">{String(index + 1).padStart(2, "0")}</span>
        <div className="blog-card-content"><div className="blog-card-tags"><span className="blog-language">{isChinese ? "中文" : "English"}</span>{post.tags.slice(0, 3).map((tag) => <span key={tag}>{tag}</span>)}</div><h2>{post.title}</h2><p>{post.excerpt}</p></div>
        <div className="blog-card-action">{post.publishedAt && <time>{new Date(post.publishedAt).toLocaleDateString(isChinese ? "zh-CN" : "en", { year: "numeric", month: "short", day: "numeric" })}</time>}<span className="read-more">Read article <b>→</b></span></div>
      </a>;
    })}</section>
  </Layout>;
}

/**
 * Input:
 * - The typed parameters shown in the function signature.
 * Output:
 * - The declared return value or Promise; thrown errors follow the caller.
 * What this function does:
 * - It owns the Article operation for this module.
 */
export function Article({ slug }: { slug: string }) {
  const [post, setPost] = useState<BlogPost | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api.post(slug).then(setPost).catch((e: Error) => setError(e.message)); }, [slug]);
  if (error) return <Layout><div className="state-message">{error}</div></Layout>;
  if (!post) return <Layout><div className="state-message">Loading article…</div></Layout>;
  const isChinese = /[\u3400-\u9fff]/.test(`${post.title} ${post.excerpt ?? ""}`);
  const articleMarkdown = post.contentMarkdown.replace(/^#\s+[^\n]+\n+/, "");
  const sourceUrl = post.sourceUrl ?? (post.tags.includes("tech-sales") ? "https://www.xiaohongshu.com/user/profile/5a7aa2e04eacab5a7f697ec5" : null);
  const isXiaohongshuSource = sourceUrl?.includes("xiaohongshu.com") ?? false;
  const isXiaohongshuProfile = sourceUrl?.includes("/user/profile/") ?? false;
  const sourceLabel = isXiaohongshuProfile
    ? (isChinese ? "查看我的小红书主页 ↗" : "View my Xiaohongshu profile ↗")
    : isXiaohongshuSource
      ? (isChinese ? "在小红书查看原文 ↗" : "View the original on Xiaohongshu ↗")
      : (isChinese ? "阅读原文 ↗" : "Read the original Medium article ↗");
  return <Layout><article className="article" lang={isChinese ? "zh-CN" : undefined}><a className="back-link" href="/blog">{isChinese ? "← 所有文章" : "← All writing"}</a><header><div className="tag-list">{post.tags.map((tag) => <span key={tag}>{tag}</span>)}</div><h1>{post.title}</h1><p>{post.excerpt}</p>{post.publishedAt && <time>{new Date(post.publishedAt).toLocaleDateString(isChinese ? "zh-CN" : undefined, { year: "numeric", month: "long", day: "numeric" })}</time>}</header><div className="article-body"><ChatResponse content={articleMarkdown}/></div>{sourceUrl && <a className="source-link" href={sourceUrl} target="_blank" rel="noreferrer">{sourceLabel}</a>}<aside className="article-cta"><h2>{isChinese ? "想继续了解这个话题？" : "Want to explore this idea?"}</h2><p>{isChinese ? "你可以让作品集助手结合 Oskar 的项目和经验继续解释。" : "Ask the portfolio how this connects to Oskar’s projects and capabilities."}</p><a className="button primary" href={`/chat?prompt=${encodeURIComponent(isChinese ? `我刚读完《${post.title}》。请结合 Oskar 的项目和经验继续解释。` : `I just read “${post.title}”. Explain how it connects to Oskar’s projects and expertise.`)}`}>{isChinese ? "询问这篇文章" : "Ask about this article"}</a></aside></article></Layout>;
}
