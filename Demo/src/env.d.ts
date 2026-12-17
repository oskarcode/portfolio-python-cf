// Application ownership: optional Worker secret bindings not generated from wrangler.jsonc vars.
export {};

declare global {
  interface Env {
    PORTFOLIO_ADMIN_MCP_TOKEN?: string;
    PORTFOLIO_MCP_ACCESS_CLIENT_ID?: string;
    PORTFOLIO_MCP_ACCESS_CLIENT_SECRET?: string;
  }
}
