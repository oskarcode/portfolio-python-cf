// Application ownership: Pi Durable workspace lifecycle, transcript persistence, tools, and alarms.
// Cloudflare and Pi Durable imports provide the platform class, durable harness, entries, model adapter, and storage backend.
import { DurableObject } from "cloudflare:workers";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import {
  AssistantEntry,
  createRegistry,
  defineExtension,
  Harness,
  type Conversation,
  type ConversationId,
  type TaskId,
} from "@earendil-works/pi-durable";
import { openDurableObjectSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/cloudflare";
import type { ChatMessage, WorkspaceMessage } from "../shared/types";
import { createOwnerTools, createPortfolioTools } from "./tools";
import { createSkillTools } from "../skills/tools";
import { createWebTools } from "../platform/web-tools";
import { activeSchedule, createScheduleTools, DeliverScheduledInstruction, matchesSchedule, scheduledDeadline, type ScheduledInstruction } from "./scheduling";
import { workspaceCapabilities } from "../data/workspaces";
import { createPortfolioModels, messageText } from "./harness";
import { WorkspaceAgentRequestEntry, WorkspaceMessageEntry, projectTranscriptEntries } from "./transcript-projector";
import { buildWorkspaceAgentPolicy } from "./workspace-agent-policy";

/** PortfolioSession owns this Durable Object lifecycle, its collaborators, and its persisted workspace state. */
export class PortfolioSession extends DurableObject<Env> {
  #harness!: Harness;
  #ready: Promise<void>;
  #workspaceId: string;
  #alarmUpdate: Promise<void> = Promise.resolve();
  #alarmTaskWatches = new Set<TaskId>();

  /**
   * Input:
   * - The typed parameters shown in the function signature.
   * Output:
   * - The declared return value or Promise; thrown errors follow the caller.
   * What this function does:
   * - It owns the constructor operation for this module.
   */
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#workspaceId = ctx.id.name ?? ctx.id.toString();
    this.#ready = ctx.blockConcurrencyWhile(() => this.#initialize());
  }

  /**
   * Input:
   * - The typed parameters shown in the function signature.
   * Output:
   * - The declared return value or Promise; thrown errors follow the caller.
   * What this function does:
   * - It owns the attachedSkillSlugs operation for this module.
   */
  async #attachedSkillSlugs(): Promise<string[]> {
    return (await workspaceCapabilities(this.env.DB, this.#workspaceId)).skillSlugs;
  }

  /**
   * Input:
   * - The typed parameters shown in the function signature.
   * Output:
   * - The declared return value or Promise; thrown errors follow the caller.
   * What this function does:
   * - It opens required durable resources and runtime registrations.
   */
  async #initialize(): Promise<void> {
    const storage = await openDurableObjectSqliteStorage(this.ctx.storage);
    const models = createPortfolioModels(this.env);
    const publicTools = createPortfolioTools(this.env);
    const ownerTools = createOwnerTools(this.env, this.#workspaceId);
    const skillHub = this.env.SKILL_HUB.getByName("global");
    const allowedSkills = () => this.#attachedSkillSlugs();
    const visitorSkillTools = createSkillTools(skillHub, "visitor", false, allowedSkills);
    const contentSkillTools = createSkillTools(skillHub, "content", true, allowedSkills);
    const webTools = createWebTools(this.env);
    const scheduleTools = createScheduleTools(
      (timestamp) => this.#setAlarmNoLaterThan(timestamp),
      (conversationId, scheduleId) => this.#cancelSchedule(conversationId, scheduleId),
      (conversationId) => this.#listSchedules(conversationId),
    );
    const extension = defineExtension({
      name: "portfolio",
      tasks: [DeliverScheduledInstruction],
      tools: [...publicTools, ...ownerTools, ...visitorSkillTools, ...contentSkillTools, ...webTools, ...scheduleTools],
      sections: [],
    });
    const registry = createRegistry();
    registry.install(extension);
    this.#harness = await Harness.open(storage, {
      models,
      registry,
      settings: { documentRetentionMs: 0 },
      onReport: (error) => console.error(JSON.stringify({ event: "pi_durable_error", error: String(error) })),
    }, BACKGROUND_CONTEXT);
    void this.#harness.closed.then((end) => {
      if (end.reason === "failed") this.ctx.abort("Pi Durable harness failed");
    });
  }

  /**
   * Input:
   * - The typed parameters shown in the function signature.
   * Output:
   * - The declared return value or Promise; thrown errors follow the caller.
   * What this function does:
   * - It owns the conversation operation for this module.
   */
  async #conversation(owner: boolean): Promise<Conversation> {
    await this.#ready;
    const agent = await buildWorkspaceAgentPolicy(this.env, this.#workspaceId, owner, {
      setAlarmNoLaterThan: (timestamp) => this.#setAlarmNoLaterThan(timestamp),
      cancelSchedule: (conversationId, scheduleId) => this.#cancelSchedule(conversationId, scheduleId),
      listSchedules: (conversationId) => this.#listSchedules(conversationId),
    });
    const conversation = await this.#harness.root(BACKGROUND_CONTEXT, { agent });
    await conversation.configure(agent, BACKGROUND_CONTEXT);
    return conversation;
  }

  /**
   * Input:
   * - The typed parameters shown in the function signature.
   * Output:
   * - The declared return value or Promise; thrown errors follow the caller.
   * What this function does:
   * - It projects durable entries into display messages.
   */
  async #historyFrom(conversation: Conversation): Promise<WorkspaceMessage[]> {
    const page = await conversation.entries({ order: "ascending" }, 300, undefined, BACKGROUND_CONTEXT);
    return projectTranscriptEntries(page.items);
  }

  /**
   * Input:
   * - The typed parameters shown in the function signature.
   * Output:
   * - The declared return value or Promise; thrown errors follow the caller.
   * What this function does:
   * - It submits one model turn and persists its result.
   */
  async chat(
    message: string,
    requestId: string,
    owner = false,
    senderName = "Visitor",
    sender: "visitor" | "owner" = owner ? "owner" : "visitor",
  ): Promise<{ answer: string }> {
    const content = message.trim().slice(0, 16_000);
    if (!content) throw new Error("Message is required");
    const conversation = await this.#conversation(owner);
    const recent = (await this.#historyFrom(conversation)).slice(-30);
    const transcript = recent.map((item) => `${item.senderName} (${item.sender}): ${item.content}`).join("\n");
    const modelInput = transcript
      ? `<workspace_history>\n${transcript}\n</workspace_history>\n\n${senderName}: ${content}`
      : `${senderName}: ${content}`;
    const submission = await conversation.submit({
      type: "input",
      content: modelInput,
      entry: {
        kind: WorkspaceAgentRequestEntry.kind,
        data: { text: content, sender, senderName, audience: "agent", timestamp: Date.now() },
      },
      requestId,
    }, BACKGROUND_CONTEXT);
    const settled = await submission.wait(BACKGROUND_CONTEXT);
    if (settled.status !== "done" || settled.type !== "input") throw new Error(`Agent did not answer: ${settled.status}`);
    const entry = await conversation.commit((tx) => tx.entry(AssistantEntry, settled.answer), BACKGROUND_CONTEXT);
    return { answer: messageText(entry?.model?.[0]?.content) };
  }

  /**
   * Input:
   * - The typed parameters shown in the function signature.
   * Output:
   * - The declared return value or Promise; thrown errors follow the caller.
   * What this function does:
   * - It delivers a message through the selected route.
   */
  async sendHumanMessage(content: string, sender: "visitor" | "owner", senderName: string): Promise<void> {
    const text = content.trim().slice(0, 16_000);
    if (!text) throw new Error("Message is required");
    const conversation = await this.#conversation(false);
    const submission = await conversation.submit({
      type: "write",
      entry: {
        kind: WorkspaceMessageEntry.kind,
        data: { text, sender, senderName, audience: sender === "visitor" ? "owner" : "visitor", timestamp: Date.now() },
      },
      requestId: crypto.randomUUID(),
    }, BACKGROUND_CONTEXT);
    await submission.wait(BACKGROUND_CONTEXT);
  }

  /**
   * Input:
   * - The typed parameters shown in the function signature.
   * Output:
   * - The declared return value or Promise; thrown errors follow the caller.
   * What this function does:
   * - It writes a trusted system-generated agent message into the persistent workspace transcript.
   */
  async recordAgentMessage(content: string): Promise<void> {
    const text = content.trim().slice(0, 16_000);
    if (!text) return;
    const conversation = await this.#conversation(false);
    const submission = await conversation.submit({
      type: "write",
      entry: {
        kind: WorkspaceMessageEntry.kind,
        data: { text, sender: "agent", senderName: "Portfolio Agent", audience: "all", timestamp: Date.now() },
      },
      requestId: crypto.randomUUID(),
    }, BACKGROUND_CONTEXT);
    await submission.wait(BACKGROUND_CONTEXT);
  }

  /** Trigger the attached consultation-onboarding skill once without rendering a fake guest request. */
  async onboardInvitedGuest(visitorName: string, intent?: string): Promise<{ answer: string }> {
    const conversation = await this.#conversation(false);
    const submission = await conversation.submit({
      type: "input",
      content: `The invited guest ${JSON.stringify(visitorName)} has opened this persistent workspace for the first time.${intent ? ` Their stated goal is ${JSON.stringify(intent)}.` : ""} Activate the consultation-onboarding skill and send its compact bilingual first-join greeting now. Oskar is already a participant.`,
      entry: {
        kind: WorkspaceAgentRequestEntry.kind,
        data: { text: "First-join onboarding", sender: "agent", senderName: "Workspace system", audience: "agent", timestamp: Date.now() },
      },
      requestId: `onboarding:${this.#workspaceId}`,
    }, BACKGROUND_CONTEXT);
    const settled = await submission.wait(BACKGROUND_CONTEXT);
    if (settled.status !== "done" || settled.type !== "input") throw new Error(`Onboarding did not complete: ${settled.status}`);
    const entry = await conversation.commit((tx) => tx.entry(AssistantEntry, settled.answer), BACKGROUND_CONTEXT);
    return { answer: messageText(entry?.model?.[0]?.content) };
  }

  /**
   * Input:
   * - The typed parameters shown in the function signature.
   * Output:
   * - The declared return value or Promise; thrown errors follow the caller.
   * What this function does:
   * - It opens required durable resources and runtime registrations.
   */
  async initializeWorkspace(transcript: ChatMessage[], visitorName: string, intent: string): Promise<{ answer: string }> {
    const conversation = await this.#conversation(false);
    for (const message of transcript.slice(-20)) {
      const sender = message.role === "user" ? "visitor" : "agent";
      const submission = await conversation.submit({
        type: "write",
        entry: {
          kind: WorkspaceMessageEntry.kind,
          data: {
            text: message.content.slice(0, 4_000), sender,
            senderName: sender === "visitor" ? visitorName : "Portfolio Agent",
            audience: "all", timestamp: Date.now(),
          },
        },
        requestId: crypto.randomUUID(),
      }, BACKGROUND_CONTEXT);
      await submission.wait(BACKGROUND_CONTEXT);
    }
    return this.onboardInvitedGuest(visitorName, intent);
  }

  /**
   * Input:
   * - The typed parameters shown in the function signature.
   * Output:
   * - The declared return value or Promise; thrown errors follow the caller.
   * What this function does:
   * - It projects durable entries into display messages.
   */
  async history(owner = false): Promise<WorkspaceMessage[]> {
    return this.#historyFrom(await this.#conversation(owner));
  }

  /**
   * Input:
   * - The typed parameters shown in the function signature.
   * Output:
   * - The declared return value or Promise; thrown errors follow the caller.
   * What this function does:
   * - It owns the cancelSchedule operation for this module.
   */
  async #cancelSchedule(conversationId: ConversationId, scheduleId: string): Promise<number> {
    const { tasks } = await this.#harness.inspect(BACKGROUND_CONTEXT);
    const matches = tasks.filter((task) => matchesSchedule(task, conversationId, scheduleId));
    for (const task of matches) await this.#harness.abortTask(task.record.id, BACKGROUND_CONTEXT);
    await this.#refreshAlarm();
    return matches.length;
  }

  /** Return active delayed instructions for one conversation without exposing other workspaces. */
  async #listSchedules(conversationId: ConversationId): Promise<ScheduledInstruction[]> {
    const { tasks } = await this.#harness.inspect(BACKGROUND_CONTEXT);
    return tasks.flatMap((task) => {
      const scheduled = activeSchedule(task, conversationId);
      return scheduled ? [scheduled] : [];
    }).sort((left, right) => left.runAt - right.runAt);
  }

  /**
   * Input:
   * - The typed parameters shown in the function signature.
   * Output:
   * - The declared return value or Promise; thrown errors follow the caller.
   * What this function does:
   * - It owns the refreshAlarm operation for this module.
   */
  async #refreshAlarm(): Promise<void> {
    await this.#ready;
    const { tasks } = await this.#harness.inspect(BACKGROUND_CONTEXT);
    const now = Date.now();
    let next: number | undefined;
    for (const task of tasks) {
      const deadline = scheduledDeadline(task);
      if (deadline === undefined) continue;
      if (deadline > now) next = next === undefined ? deadline : Math.min(next, deadline);
      else this.#watchTask(task.record.id);
    }
    await this.ctx.storage.transaction(async (transaction) => {
      if (next === undefined) await transaction.deleteAlarm();
      else await transaction.setAlarm(next);
    });
  }

  /**
   * Input:
   * - The typed parameters shown in the function signature.
   * Output:
   * - The declared return value or Promise; thrown errors follow the caller.
   * What this function does:
   * - It owns the setAlarmNoLaterThan operation for this module.
   */
  #setAlarmNoLaterThan(timestamp: number): Promise<void> {
    const operation = () => this.ctx.storage.transaction(async (transaction) => {
      const current = await transaction.getAlarm();
      if (current === null || timestamp < current) await transaction.setAlarm(timestamp);
    });
    const update = this.#alarmUpdate.then(operation, operation);
    this.#alarmUpdate = update;
    return update;
  }

  /**
   * Input:
   * - The typed parameters shown in the function signature.
   * Output:
   * - The declared return value or Promise; thrown errors follow the caller.
   * What this function does:
   * - It owns the watchTask operation for this module.
   */
  #watchTask(taskId: TaskId): void {
    if (this.#alarmTaskWatches.has(taskId)) return;
    this.#alarmTaskWatches.add(taskId);
    void this.#harness.waitForTask(taskId, BACKGROUND_CONTEXT).finally(() => {
      this.#alarmTaskWatches.delete(taskId);
      void this.#refreshAlarm();
    });
  }

  /**
   * Input:
   * - The typed parameters shown in the function signature.
   * Output:
   * - The declared return value or Promise; thrown errors follow the caller.
   * What this function does:
   * - It owns the alarm operation for this module.
   */
  override async alarm(): Promise<void> {
    await this.#refreshAlarm();
  }

  /**
   * Input:
   * - The typed parameters shown in the function signature.
   * Output:
   * - The declared return value or Promise; thrown errors follow the caller.
   * What this function does:
   * - It permanently removes the selected state.
   */
  async deleteWorkspace(): Promise<void> {
    await this.#ready;
    await this.#harness.close(BACKGROUND_CONTEXT);
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
}
