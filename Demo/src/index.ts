// Application ownership: Worker entrypoint plus minimal stub DO exports preserving existing Cloudflare DO bindings without destructive migration.
import { DurableObject } from "cloudflare:workers";

export class PortfolioSession extends DurableObject {}
export class SkillHub extends DurableObject {}

export { default } from "./app";
