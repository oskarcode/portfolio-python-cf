// Application ownership: shared Pi model registration for ephemeral and durable portfolio agents.
import { createModels } from "@earendil-works/pi-ai/models";
import { getBuiltinModel } from "@earendil-works/pi-ai/providers/all";
import { createAI } from "agents/models/pi-ai";

export const PORTFOLIO_MODEL_PROVIDER = "cloudflare";
export const PORTFOLIO_MODEL = "moonshotai/kimi-k3.1-pro";

/** Register Kimi K3.1 Pro through the portfolio's Cloudflare AI Gateway binding. */
export function createPortfolioModels(env: Pick<Env, "AI" | "AI_GATEWAY_ID">) {
  const models = createModels();
  const gateway = createAI({ binding: env.AI, id: env.AI_GATEWAY_ID });
  const kimi = {
    ...getBuiltinModel("moonshotai", "kimi-k3"),
    id: PORTFOLIO_MODEL,
    name: "Kimi K3.1 Pro",
    provider: PORTFOLIO_MODEL_PROVIDER,
    api: "cloudflare-ai" as const,
    cost: { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 0 },
  };
  models.setProvider({
    ...gateway.provider,
    getModels: () => [kimi],
    getAllModels: () => [kimi],
  });
  return models;
}

/** Extract plain text from Pi model content without depending on one provider's wire shape. */
export function messageText(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return value.map((part) => {
    if (typeof part === "string") return part;
    if (typeof part === "object" && part !== null && "text" in part && typeof part.text === "string") return part.text;
    return "";
  }).join("");
}
