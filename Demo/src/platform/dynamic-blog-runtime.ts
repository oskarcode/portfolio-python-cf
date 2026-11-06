// Application ownership: safely load immutable AI-authored blog frontends into isolated Dynamic Workers.
import type { BlogWorkerRevision } from "../data/dynamic-blogs";

const workerCode = (source: string): WorkerLoaderWorkerCode => ({
  compatibilityDate: "2026-10-24",
  compatibilityFlags: ["nodejs_compat"],
  mainModule: "index.js",
  modules: { "index.js": { js: source } },
  globalOutbound: null,
  limits: { cpuMs: 30, subRequests: 0 },
});

export type DynamicBlogRenderMode = "admin-preview" | "embedded-public" | "direct-public";

const directLinkNavigation = `<script data-portfolio-direct-links>document.addEventListener("click",function(event){var link=event.target instanceof Element?event.target.closest("a[href]"):null;if(!link)return;var href=link.getAttribute("href");if(!href||href.charAt(0)==="#")return;var url;try{url=new URL(href,location.href)}catch{return}if((url.protocol!=="http:"&&url.protocol!=="https:")||url.origin===location.origin)return;event.preventDefault();event.stopImmediatePropagation();window.open(url.href,"_blank","noopener,noreferrer")},true);</script>`;

const prepareDirectPage = (response: Response): Response => {
  if (typeof HTMLRewriter === "undefined") return response;
  return new HTMLRewriter()
  .on("head", { element: (element) => { element.append(directLinkNavigation, { html: true }); } })
  .on("a[href]", { element: (element) => {
    const href = element.getAttribute("href") ?? "";
    if (/^https?:\/\//i.test(href)) { element.setAttribute("target", "_blank"); element.setAttribute("rel", "noopener noreferrer"); }
  } })
  .transform(response);
};

const secured = (response: Response, mode: DynamicBlogRenderMode): Response => {
  const headers = new Headers(response.headers);
  headers.set("Content-Type", "text/html; charset=utf-8");
  if (mode === "direct-public") headers.delete("Content-Security-Policy");
  else headers.set("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; media-src data:; object-src 'none'; frame-ancestors 'self'; form-action 'none'; base-uri 'none'");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Cache-Control", mode === "admin-preview" ? "private, no-store" : "public, max-age=300, stale-while-revalidate=3600");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
};

export async function renderDynamicBlog(loader: WorkerLoader, value: BlogWorkerRevision, request: Request, mode: DynamicBlogRenderMode): Promise<Response> {
  const worker = mode === "admin-preview"
    ? loader.load(workerCode(value.workerSource))
    : loader.get(`blog:${value.postId}:${value.id}`, () => workerCode(value.workerSource));
  const response = await worker.getEntrypoint().fetch(request);
  return secured(mode === "direct-public" ? prepareDirectPage(response) : response, mode);
}
