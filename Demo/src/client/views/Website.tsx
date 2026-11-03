// Application ownership: Scalable Cloudflare Worker-style portfolio with one canonical module per topic.
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import type { BlogPost, SiteSection } from "../../shared/types";
import { Layout } from "../components/Layout";

type Item = {
  id?: string;
  title?: string;
  company?: string;
  institution?: string;
  period?: string;
  location?: string;
  body?: string;
  summary?: string;
  tags?: string[];
  url?: string;
  classNumber?: number;
  content?: string;
  project?: string;
};

type Link = { label?: string; href?: string };
type ModuleId = "chat" | "profile" | "expertise" | "work" | "experience" | "teaching" | "writing" | "consulting" | "contact";
type ExpertiseId = "cloud" | "cybersecurity" | "infrastructure" | "networking" | "agentic-ai" | "agent-harness" | "technical-teaching" | "b2b-technical-sales";

type ContentBlock =
  | { type: "chat-guide"; expertise: ExpertiseArea[]; projects: Item[]; posts: BlogPost[] }
  | { type: "profile"; achievements: string[]; education: Item[] }
  | { type: "expertise"; areas: ExpertiseArea[] }
  | { type: "projects"; projects: Item[] }
  | { type: "timeline"; roles: Item[] }
  | { type: "teaching"; school: string; audience: string; course: string; body: string; outcomes: string[]; syllabus: Item[]; feedbackSummary: string; feedbackHighlights: string[]; feedbackImprovements: string[]; links: Link[] }
  | { type: "writing"; posts: BlogPost[] }
  | { type: "consulting"; intro: string; services: Item[]; packages: Item[]; payments: string[]; reasons: Item[] }
  | { type: "contact"; links: Link[] };

type PortfolioModule = {
  id: ModuleId;
  file: string;
  path: string;
  language: "ts";
  kicker: string;
  title: string;
  summary: string;
  code: string;
  blocks: ContentBlock[];
};

type ExpertiseArea = {
  id: ExpertiseId;
  title: string;
  summary: string;
  evidence: string[];
};

const MODULE_ORDER: ModuleId[] = ["chat", "profile", "expertise", "work", "experience", "teaching", "writing", "consulting", "contact"];
const chatHref = (prompt: string) => `/chat?prompt=${encodeURIComponent(prompt)}`;
const CHAT_PROMPTS = {
  start: "Help me explore Oskar’s portfolio and find the most relevant place to start.",
  consulting: "I’m interested in consulting with Oskar. Help me understand which service best fits my needs.",
  booking: "I want to check availability and book a consultation.",
  contact: "I want to contact Oskar about working together and start a private conversation.",
};
const string = (value: unknown) => typeof value === "string" ? value : "";
const strings = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
const items = (section: SiteSection | undefined, key = "items") => section && Array.isArray(section.content[key]) ? section.content[key] as Item[] : [];
const sectionById = (sections: SiteSection[], id: string) => sections.find((section) => section.id === id);
const isModuleId = (value: string): value is ModuleId => MODULE_ORDER.includes(value as ModuleId);

function expertiseAreas(capabilities: Item[]): ExpertiseArea[] {
  const capability = (id: string) => capabilities.find((item) => item.id === id);
  return [
    { id: "cloud", title: "Cloud platforms", summary: capability("cloudflare")?.body ?? "I build full-stack, serverless agentic workflows on Cloudflare using open-source harnesses and the Workers developer platform.", evidence: capability("cloudflare")?.tags ?? ["Workers", "Durable Objects", "D1", "R2", "Workers AI", "AI Gateway"] },
    { id: "cybersecurity", title: "Cybersecurity", summary: capability("security")?.body ?? "I identify common application and API threats, then design layered mitigations with Cloudflare application security services.", evidence: capability("security")?.tags ?? ["DDoS", "SQL injection", "RCE", "API abuse", "Bot scraping"] },
    { id: "infrastructure", title: "Infrastructure", summary: capability("infrastructure")?.body ?? "I build full-stack applications on AWS and design Well-Architected foundations across compute, storage, and networking services.", evidence: capability("infrastructure")?.tags ?? ["AWS", "Compute", "Storage", "Networking", "Well-Architected"] },
    { id: "networking", title: "Networking", summary: capability("networking")?.body ?? "I troubleshoot DNS and TCP/IP issues, protect Layer 3 traffic, and design corporate networks that connect, secure, and scale.", evidence: capability("networking")?.tags ?? ["DNS", "TCP/IP", "Layer 3", "Network architecture"] },
    { id: "agentic-ai", title: "Agentic AI", summary: capability("agents")?.body ?? "I integrate model APIs and tune model parameters to improve quality, reliability, cost, and latency for agentic applications.", evidence: capability("agents")?.tags ?? ["Model APIs", "Inference parameters", "Workers AI", "AI Gateway"] },
    { id: "agent-harness", title: "Agent harness", summary: capability("agent-harness")?.body ?? "I work with LangChain, Pi, and OpenCode; explain the components around a model; and build basic harnesses with an agent loop, tools, memory, and guardrails.", evidence: capability("agent-harness")?.tags ?? ["LangChain", "Pi", "OpenCode", "Agent loops", "Tools", "Memory"] },
    { id: "technical-teaching", title: "Technical teaching", summary: capability("technical-teaching")?.body ?? "I built a full-stack teaching platform where students can use AI safely to learn, review, and extend their knowledge, supported by practical technical curriculum design.", evidence: capability("technical-teaching")?.tags ?? ["Teaching platform", "AI-assisted learning", "Curriculum design", "Cloud labs"] },
    { id: "b2b-technical-sales", title: "B2B technical sales", summary: capability("b2b-technical-sales")?.body ?? "Technical discovery, value translation, demonstrations, and enterprise sales strategy across global markets.", evidence: capability("b2b-technical-sales")?.tags ?? ["Discovery", "Solutions engineering", "Enterprise sales"] },
  ];
}

function buildModules(sections: SiteSection[], posts: BlogPost[]): Record<ModuleId, PortfolioModule> {
  const about = sectionById(sections, "about");
  const capabilities = items(sectionById(sections, "capabilities"));
  const projects = items(sectionById(sections, "projects"));
  const roles = items(sectionById(sections, "experience"));
  const teaching = sectionById(sections, "teaching");
  const credentials = sectionById(sections, "credentials");
  const service = sectionById(sections, "work");
  const consulting = sectionById(sections, "consulting");
  const contact = sectionById(sections, "contact");
  const expertise = expertiseAreas(capabilities);
  const education = items(credentials, "education").filter((item) => !/bachelor/i.test(item.title ?? ""));
  const certifications = strings(credentials?.content.certifications);
  const links = Array.isArray(contact?.content.links) ? contact.content.links as Link[] : [];

  return {
    chat: {
      id: "chat", file: "chat.ts", path: "src/chat.ts", language: "ts", kicker: "START HERE",
      title: "Cloud, security, and AI systems—connected to real customer outcomes.",
      summary: "I’m a Senior Customer Engineer at Cloudflare with experience across AWS, Alibaba Cloud, Tencent Cloud, and global enterprise engagements. Explore the evidence directly or ask the portfolio to find what matters to you.",
      code: `export const portfolioChat = {
  anonymous: { stored: false, access: ["public portfolio", "published writing"] },
  persistent: { consent: true, participants: ["you", "Oskar", "workspace agent"] },
  tools: "workspace-scoped only",
};`,
      blocks: [{ type: "chat-guide", expertise, projects: projects.slice(0, 3), posts: posts.slice(0, 3) }],
    },
    profile: {
      id: "profile", file: "profile.ts", path: "src/profile.ts", language: "ts", kicker: "CANONICAL PROFILE",
      title: "Senior Customer Engineer at Cloudflare",
      summary: "I hold a Master of Engineering in Cloud Computing and specialize in cloud security, agentic AI, cybersecurity, infrastructure, and networking—connecting technical expertise with business transformation.",
      code: `export const oskar: CustomerEngineer = {
  company: "Cloudflare",
  regions: ["APAC", "EMEA", "North America"],
  experience: ["AWS", "Alibaba Cloud", "Tencent Cloud", "Cloudflare"],
  recognition: ["top 10% performer", "AI Wizard"],
};`,
      blocks: [{ type: "profile", achievements: ["Top-10% enterprise performer", "$1M+ quota achievement", "Cloudflare-recognized AI Wizard", "Experience across APAC, EMEA, and North America", ...certifications.slice(0, 3)], education }],
    },
    expertise: {
      id: "expertise", file: "main-expertise.ts", path: "src/main-expertise.ts", language: "ts", kicker: "MAIN EXPERTISE",
      title: "Main expertise",
      summary: "Eight areas where hands-on engineering, customer work, teaching, and technical sales come together.",
      code: `export const mainExpertise: ExpertiseArea[] = [
  cloud,
  cybersecurity,
  infrastructure,
  networking,
  agenticAI,
  agentHarness,
  technicalTeaching,
  b2bTechnicalSales,
];`,
      blocks: [{ type: "expertise", areas: expertise }],
    },
    work: {
      id: "work", file: "selected-work.ts", path: "src/selected-work.ts", language: "ts", kicker: "WORKING EVIDENCE",
      title: "Selected technical work",
      summary: "Projects are presented as evidence: the problem, system, and demonstrated outcome—not another repetition of the professional summary.",
      code: `export const selectedWork = projects.filter(
  ({ outcome }) => outcome.isDemonstrated
);`,
      blocks: [{ type: "projects", projects }],
    },
    experience: {
      id: "experience", file: "experience.ts", path: "src/experience.ts", language: "ts", kicker: "EXECUTION HISTORY",
      title: "Professional experience",
      summary: "Professional history stays here. Recognition remains in profile.ts, and teaching remains in teaching.ts, so each file answers one question.",
      code: `export const experience: Experience[] = [
  cloudflare,
  tencentCloud,
  alibabaCloud,
  aws,
];`,
      blocks: [{ type: "timeline", roles }],
    },
    teaching: {
      id: "teaching", file: "teaching.ts", path: "src/teaching.ts", language: "ts", kicker: "TEACHING + MENTORSHIP",
      title: "Teaching and mentorship",
      summary: "University teaching and career mentorship share one purpose: helping people build the technical confidence to make their next move.",
      code: `export function mentor(goal: CareerGoal): NextStep {
  return goal
    .buildTechnicalConfidence()
    .translateExperience()
    .developTechSalesSkills()
    .moveIntoTechnology();
}`,
      blocks: [{
        type: "teaching",
        school: string(teaching?.content.school),
        audience: string(teaching?.content.audience),
        course: string(teaching?.content.course),
        body: string(teaching?.content.body),
        outcomes: strings(teaching?.content.outcomes),
        syllabus: items(teaching, "syllabus"),
        feedbackSummary: string(teaching?.content.feedbackSummary),
        feedbackHighlights: strings(teaching?.content.feedbackHighlights),
        feedbackImprovements: strings(teaching?.content.feedbackImprovements),
        links: Array.isArray(teaching?.content.links) ? teaching.content.links as Link[] : [],
      }],
    },
    writing: {
      id: "writing", file: "writing.ts", path: "src/writing.ts", language: "ts", kicker: "TECHNICAL EXPLANATIONS",
      title: "Technical writing",
      summary: "Practical explanations across cloud, security, architecture, AI, and solutions engineering.",
      code: `export const articles = await getWriting({
  topics: ["cloud", "security", "AI", "architecture"],
  limit: 6,
});`,
      blocks: [{ type: "writing", posts: posts.slice(0, 6) }],
    },
    consulting: {
      id: "consulting", file: "consulting.ts", path: "src/consulting.ts", language: "ts", kicker: "CONSULTING SERVICES",
      title: consulting?.title ?? "Consulting for technical careers and global growth",
      summary: consulting?.summary ?? "Practical guidance for technical careers, solutions engineering, B2B sales, technical education, and international expansion.",
      code: `export const consulting = {
  experience: "9+ years",
  markets: ["APAC", "EMEA", "North America"],
  services: [careerDevelopment, solutionsEngineering, globalExpansion, training],
};`,
      blocks: [{
        type: "consulting",
        intro: string(consulting?.content.intro),
        services: items(consulting, "services"),
        packages: items(consulting, "packages"),
        payments: strings(consulting?.content.payments),
        reasons: items(consulting, "reasons"),
      }],
    },
    contact: {
      id: "contact", file: "contact.ts", path: "src/contact.ts", language: "ts", kicker: "NEXT STEP",
      title: contact?.title ?? "Let’s start with what you need.",
      summary: string(contact?.content.body) || "Bring a system, requirement, or technical idea. We can make the next decision clear.",
      code: `export async function nextStep() {
  const context = await understandYourNeed();
  return startPrivateConversation(context);
}`,
      blocks: [{ type: "contact", links }],
    },
  };
}

/** Line-numbered code preview keeps code structural rather than duplicating prose. */
function CodeBlock({ code }: { code: string }) {
  return <div className="cp-code" aria-label="Code example">{code.trim().split("\n").map((line, index) => <div key={`${index}-${line}`}><span>{String(index + 1).padStart(2, "0")}</span><code>{line || " "}</code></div>)}</div>;
}

function FileIcon() {
  return <span className="cp-file-icon ts">TS</span>;
}

/** A single src tree keeps every portfolio section visible and purposeful. */
const MODULE_LABELS: Record<ModuleId, string> = {
  chat: "Start here", profile: "Profile", expertise: "Main expertise", work: "Selected work",
  experience: "Experience", teaching: "Teaching", writing: "Writing", consulting: "Consulting", contact: "Contact",
};

function Explorer({ modules, active, srcOpen, onToggle, onOpen }: { modules: Record<ModuleId, PortfolioModule>; active: ModuleId; srcOpen: boolean; onToggle: () => void; onOpen: (id: ModuleId) => void }) {
  const file = (id: ModuleId) => <button type="button" className={active === id ? "active" : ""} onClick={() => onOpen(id)} aria-current={active === id ? "page" : undefined} key={id}><FileIcon/><span><strong>{MODULE_LABELS[id]}</strong><small>{modules[id].file}</small></span></button>;
  return <div className="cp-tree"><button type="button" className="cp-folder cp-src-root" onClick={onToggle} aria-expanded={srcOpen}><span>{srcOpen ? "⌄" : "›"}</span><strong>Portfolio</strong><small>{MODULE_ORDER.length}</small></button>{srcOpen && <div className="cp-src">{MODULE_ORDER.map(file)}</div>}</div>;
}

function ExpertiseBlock({ areas }: { areas: ExpertiseArea[] }) {
  return <div className="cp-expertise-grid">{areas.map((item, index) => <article key={item.id}><span>{String(index + 1).padStart(2, "0")}</span><strong>{item.title}</strong><p>{item.summary}</p><small>{item.evidence.join(" · ")}</small></article>)}</div>;
}

function BlockRenderer({ block }: { block: ContentBlock }) {
  switch (block.type) {
    case "chat-guide": return <div className="cp-home">
      <section className="cp-home-section cp-paths"><header><span>FIND WHAT YOU NEED</span><h2>Choose the shortest path.</h2><p>Start with your goal. Every path leads to the supporting experience, work, or next action.</p></header><div><a href="/#expertise"><small>01 · Evaluate fit</small><strong>Explore main expertise</strong><p>Cloud, cybersecurity, infrastructure, networking, agentic AI, teaching, and technical sales.</p><b>View expertise →</b></a><a href="/#work"><small>02 · See evidence</small><strong>Review technical work</strong><p>Working systems presented through the problem, architecture, and demonstrated outcome.</p><b>View selected work →</b></a><a href="/#writing"><small>03 · Learn</small><strong>Read and explore</strong><p>Practical writing, graduate teaching, and explanations built from hands-on implementation.</p><b>Explore writing →</b></a><a href="/#consulting"><small>04 · Work together</small><strong>Discuss your challenge</strong><p>Technical discovery, consulting, training, career development, and global expansion.</p><b>View consulting →</b></a></div></section>
      <section className="cp-home-section cp-home-expertise"><header><span>MAIN EXPERTISE</span><h2>Engineering depth with customer context.</h2><a href="/#expertise">View all expertise →</a></header><div>{block.expertise.map((area) => <a href="/#expertise" key={area.id}><strong>{area.title}</strong><p>{area.summary}</p><small>{area.evidence.slice(0, 3).join(" · ")}</small></a>)}</div></section>
      {block.projects.length > 0 && <section className="cp-home-section cp-home-work"><header><span>SELECTED EVIDENCE</span><h2>Systems I’ve built and explained.</h2><a href="/#work">View all work →</a></header><div>{block.projects.map((project, index) => <a href={project.url ?? "/#work"} target={project.url ? "_blank" : undefined} rel={project.url ? "noreferrer" : undefined} key={project.id ?? project.title}><small>{String(index + 1).padStart(2, "0")}</small><strong>{project.title}</strong><p>{project.summary}</p><span>{project.tags?.slice(0, 4).join(" · ")}</span></a>)}</div></section>}
      {block.posts.length > 0 && <section className="cp-home-section cp-home-writing"><header><span>LATEST WRITING</span><h2>Notes from building and learning.</h2><a href="/blog">View all writing →</a></header><div>{block.posts.map((post) => <a href={`/blog/${post.slug}`} key={post.id}><small>{post.tags.slice(0, 2).join(" · ")}</small><strong>{post.title}</strong><p>{post.excerpt}</p><b>Read article →</b></a>)}</div></section>}
      <section className="cp-home-chat"><div><span>ASK THE PORTFOLIO</span><h2>Not sure where to start?</h2><p>Describe what you need and the portfolio agent will connect it to the most relevant expertise, work, or article. Anonymous chat clears on refresh; persistence starts only with your consent.</p></div><div><a href={chatHref(CHAT_PROMPTS.start)}>Ask the portfolio →</a><a className="secondary" href={chatHref(CHAT_PROMPTS.booking)}>Book a consultation</a></div></section>
    </div>;
    case "profile": return <div className="cp-profile"><section><h2>Professional achievements</h2>{block.achievements.map((item) => <p key={item}>✓ {item}</p>)}</section><section><h2>Education</h2>{block.education.map((item) => <div key={item.title}><strong>{item.title}</strong><span>{item.company ?? item.institution}</span><small>{item.period}</small></div>)}</section></div>;
    case "expertise": return <ExpertiseBlock areas={block.areas}/>;
    case "projects": return <div className="cp-projects">{block.projects.map((project, index) => <a href={project.url} target="_blank" rel="noreferrer" key={project.id ?? project.title}><header><span>{String(index + 1).padStart(2, "0")}</span><b>↗</b></header><h2>{project.title}</h2><p>{project.summary}</p><div>{project.tags?.map((tag) => <span key={tag}>{tag}</span>)}</div></a>)}</div>;
    case "timeline": return <div className="cp-timeline">{block.roles.map((role) => <article key={`${role.company}-${role.title}`}><time>{role.period}</time><div><h2>{role.title}</h2><strong>{role.company}</strong><small>{role.location}</small><p>{role.body}</p></div></article>)}</div>;
    case "teaching": return <div className="cp-teaching"><div className="cp-teaching-context"><article><span>WHERE</span><strong>{block.school}</strong><small>{block.course}</small></article><article><span>WHO</span><strong>{block.audience}</strong><small>Graduate cloud computing</small></article></div><p className="cp-teaching-overview">{block.body}</p><section><span>LEARNING OUTCOMES</span><h2>What students leave able to do</h2><div className="cp-outcomes">{block.outcomes.map((outcome) => <p key={outcome}>✓ {outcome}</p>)}</div></section><section><span>COURSE SYLLABUS</span><h2>Concepts paired with implementation</h2><div className="cp-syllabus">{block.syllabus.map((lesson) => <article key={lesson.classNumber ?? lesson.title}><b>{String(lesson.classNumber ?? "").padStart(2, "0")}</b><div><h3>{lesson.title}</h3><p>{lesson.content}</p><small>{lesson.project && lesson.project !== "N/A" ? `Project: ${lesson.project}` : "Concept session"}</small></div></article>)}</div></section><section><span>STUDENT FEEDBACK</span><h2>What students reported</h2><p className="cp-feedback-summary">{block.feedbackSummary}</p><div className="cp-feedback-grid"><article><strong>Highlights</strong>{block.feedbackHighlights.map((item) => <p key={item}>✓ {item}</p>)}</article><article><strong>Opportunities to improve</strong>{block.feedbackImprovements.map((item) => <p key={item}>→ {item}</p>)}</article></div></section><div className="cp-teaching-links">{block.links.map((link) => <a href={link.href} target="_blank" rel="noreferrer" key={link.label}>{link.label} ↗</a>)}</div></div>;
    case "writing": return <div className="cp-writing">{block.posts.map((post, index) => <a href={`/blog/${post.slug}`} key={post.id}><span>{String(index + 1).padStart(2, "0")}</span><div><small>{post.tags.slice(0, 2).join(" · ")}</small><h2>{post.title}</h2><p>{post.excerpt}</p></div><b>Read →</b></a>)}</div>;
    case "consulting": return <div className="cp-consulting"><p className="cp-consulting-intro">{block.intro}</p><section><span>SERVICES</span><h2>Ways I can help</h2><div className="cp-consulting-grid">{block.services.map((service) => <article key={service.title}><h3>{service.title}</h3><p>{service.body}</p></article>)}</div></section><section><span>PRICING + PACKAGES</span><h2>Choose the right engagement</h2><div className="cp-consulting-packages">{block.packages.map((item) => <article key={item.title}><h3>{item.title}</h3><strong>{item.summary}</strong><p>{item.body}</p>{item.tags?.map((tag) => <small key={tag}>✓ {tag}</small>)}</article>)}</div>{block.payments.length > 0 && <p className="cp-payments"><strong>Payment options</strong>{block.payments.join(" · ")}</p>}</section><section><span>WHY WORK WITH ME</span><h2>Experience across roles, regions, and classrooms</h2><div className="cp-consulting-reasons">{block.reasons.map((reason) => <article key={reason.title}><h3>{reason.title}</h3><p>{reason.body}</p></article>)}</div></section><a className="cp-consulting-cta" href={chatHref(CHAT_PROMPTS.consulting)}>Discuss consulting in chat →</a></div>;
    case "contact": return <div className="cp-contact"><a href={chatHref(CHAT_PROMPTS.contact)}>Start a private conversation</a><a className="secondary" href={chatHref(CHAT_PROMPTS.booking)}>Check availability in chat</a>{block.links.map((link) => <a className="text" href={link.href} target="_blank" rel="noreferrer" key={link.label}>{link.label} ↗</a>)}</div>;
  }
}

function BeaconHero({ module }: { module: PortfolioModule }) {
  return <section className="cp-beacon-hero">
    <div className="cp-beacon-light" aria-hidden="true"/>
    <div className="cp-beacon-particles" aria-hidden="true">{Array.from({ length: 18 }, (_, index) => <i key={index}/>)}</div>
    <div className="cp-beacon-claim claim-role"><small>Current role</small><strong>Senior Customer Engineer</strong><span>Cloudflare</span></div>
    <div className="cp-beacon-claim claim-performance"><small>Performance</small><strong>Top 10%</strong><span>Enterprise</span></div>
    <div className="cp-beacon-claim claim-recognition"><small>Recognition</small><strong>AI Wizard</strong><span>Cloudflare</span></div>
    <div className="cp-beacon-claim claim-global"><small>Experience</small><strong>Global</strong><span>APAC · EMEA · North America</span></div>
    <div className="cp-beacon-copy"><span className="cp-kicker">{module.kicker}</span><h1>{module.title}</h1><p>{module.summary}</p><div><a href="/#work">Explore selected work</a><a className="secondary" href={chatHref(CHAT_PROMPTS.start)}>Ask the portfolio</a></div></div>
    <div className="cp-beacon-status"><i/>Built on Cloudflare · Available for consulting</div>
    <a className="cp-scroll-cue" href="#home-content">Scroll to explore <span>↓</span></a>
  </section>;
}

function ModuleDocument({ module }: { module: PortfolioModule }) {
  if (module.id === "chat") return <article className="cp-document cp-home-document"><BeaconHero module={module}/><div id="home-content">{module.blocks.map((block, index) => <BlockRenderer block={block} key={`${block.type}-${index}`}/>)}</div></article>;
  return <article className="cp-document"><span className="cp-kicker">{module.kicker}</span><h1>{module.title}</h1><p className="cp-lead">{module.summary}</p>{module.blocks.map((block, index) => <BlockRenderer block={block} key={`${block.type}-${index}`}/>)}<details className="cp-source-context"><summary>View TypeScript context</summary><CodeBlock code={module.code}/></details></article>;
}

function CommandPalette({ modules, onClose, onOpen }: { modules: Record<ModuleId, PortfolioModule>; onClose: () => void; onOpen: (id: ModuleId) => void }) {
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const results = MODULE_ORDER.filter((id) => `${modules[id].file} ${modules[id].title} ${modules[id].summary}`.toLowerCase().includes(query.toLowerCase()));
  return <div className="cp-palette-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><div className="cp-palette" role="dialog" aria-modal="true" aria-label="Open portfolio file"><header><span>⌕</span><input ref={input} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search expertise, projects, or experience…"/><kbd>ESC</kbd></header><div>{results.map((id) => <button type="button" onClick={() => onOpen(id)} key={id}><FileIcon/><span><strong>{modules[id].file}</strong><small>{modules[id].title}</small></span><b>↵</b></button>)}</div></div></div>;
}

/** Loads public content and operates the portfolio as one Cloudflare Worker project. */
export function Website() {
  const initial = window.location.hash.slice(1);
  const initialModule = initial === "focus" ? "expertise" : initial;
  const [activeId, setActiveId] = useState<ModuleId>(isModuleId(initialModule) ? initialModule : "chat");
  const [sections, setSections] = useState<SiteSection[]>([]);
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [srcOpen, setSrcOpen] = useState(true);
  const [mobileExplorer, setMobileExplorer] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api.content(), api.posts()]).then(([content, writing]) => { setSections(content.sections); setPosts(writing.posts); }).catch((failure: Error) => setError(failure.message));
  }, []);

  useEffect(() => {
    const sync = () => { const hash = window.location.hash.slice(1); const value = hash === "focus" ? "expertise" : hash; setActiveId(isModuleId(value) ? value : "chat"); };
    const keyboard = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setPaletteOpen(true); }
      if (event.key === "Escape") { setPaletteOpen(false); setMobileExplorer(false); }
    };
    window.addEventListener("hashchange", sync); window.addEventListener("popstate", sync); window.addEventListener("keydown", keyboard);
    return () => { window.removeEventListener("hashchange", sync); window.removeEventListener("popstate", sync); window.removeEventListener("keydown", keyboard); };
  }, []);

  const modules = useMemo(() => buildModules(sections, posts), [sections, posts]);
  const active = modules[activeId];
  const openModule = (id: ModuleId) => { setActiveId(id); setMobileExplorer(false); setPaletteOpen(false); window.history.pushState(null, "", `#${id}`); window.scrollTo({ top: 0, behavior: "smooth" }); };

  if (error) return <Layout><div className="state-message">{error}</div></Layout>;
  if (sections.length === 0) return <Layout><div className="state-message">Loading portfolio worker…</div></Layout>;

  return <Layout><div className="control-plane beacon-portfolio">
    <button type="button" className="cp-mobile-explorer" onClick={() => setMobileExplorer((open) => !open)} aria-expanded={mobileExplorer} aria-controls="technical-view">☰ Technical view</button>
    {mobileExplorer && <button type="button" className="cp-explorer-backdrop" aria-label="Close technical view" onClick={() => setMobileExplorer(false)}/>}
    <aside id="technical-view" aria-hidden={!mobileExplorer} className={`cp-explorer ${mobileExplorer ? "open" : ""}`}><header><strong>TECHNICAL VIEW</strong><button type="button" onClick={() => setMobileExplorer(false)} aria-label="Close technical view">×</button></header><Explorer modules={modules} active={activeId} srcOpen={srcOpen} onToggle={() => setSrcOpen((open) => !open)} onOpen={openModule}/><footer><button type="button" onClick={() => setPaletteOpen(true)}>⌘K Search</button><span>● online</span></footer></aside>
    <main className="cp-editor"><div className="cp-scroll"><ModuleDocument module={active}/></div></main>
  </div>{paletteOpen && <CommandPalette modules={modules} onClose={() => setPaletteOpen(false)} onOpen={openModule}/>}</Layout>;
}
