declare const process: {
  env: Record<string, string | undefined>;
  stdout: { write(text: string): void };
};

type BeforeAgentStartEvent = { prompt: string };
type AgentEndEvent = { messages?: unknown[] };

type ExtensionEventMap = {
  before_agent_start: BeforeAgentStartEvent;
  agent_end: AgentEndEvent;
  tool_call: ToolCallEvent;
};

type ExtensionAPI = {
  on<K extends keyof ExtensionEventMap>(
    event: K,
    handler: (event: ExtensionEventMap[K], ctx: ExtensionContext) => Promise<void> | void,
  ): void;
  registerCommand(
    name: string,
    options: {
      description: string;
      handler: (args: string, ctx: ExtensionContext) => Promise<void> | void;
    },
  ): void;
};

type ExtensionContext = {
  cwd: string;
  sessionManager: { getSessionId(): string };
  ui: { notify(message: string, level: "info" | "warning" | "error" | "success"): void };
};

type ToolCallEvent = {
  toolName: string;
  input: Record<string, unknown>;
};

const OSC = "\x1b]777;notify;warp://cli-agent;";
const BEL = "\x07";
const MAX_FIELD_LENGTH = 1_000;
const MAX_TOOL_INPUT_LENGTH = 2_000;

type WarpEvent = "prompt_submit" | "stop" | "idle_prompt" | "permission_request";

type WarpPayload = {
  v: 1;
  agent: "pi";
  event: WarpEvent;
  session_id?: string;
  cwd: string;
  project: string;
  query?: string;
  response?: string;
  summary?: string;
  tool_name?: string;
  tool_input?: unknown;
};

function isEnabled(): boolean {
  return process.env.PI_WARP_NOTIFY !== "0";
}

function areToolNotificationsEnabled(): boolean {
  return process.env.PI_WARP_NOTIFY_TOOLS !== "0";
}

function isWarpTerminal(): boolean {
  return (
    Object.keys(process.env).some(
      (key) => key === "TERM_PROGRAM" && process.env[key] === "WarpTerminal",
    ) || Object.keys(process.env).some((key) => key.startsWith("WARP_"))
  );
}

function projectName(cwd: string): string {
  const parts = cwd.split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 1] ?? "";
}

function truncate(value: string, maxLength = MAX_FIELD_LENGTH): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 1)}…`;
}

function jsonCloneWithLimit(value: unknown, maxLength = MAX_TOOL_INPUT_LENGTH): unknown {
  try {
    const json = JSON.stringify(value);
    if (!json) return value;
    if (json.length <= maxLength) return JSON.parse(json);
    return { truncated: true, preview: truncate(json, maxLength) };
  } catch {
    return { unserializable: true, preview: truncate(String(value), maxLength) };
  }
}

function compactText(value: unknown): string | undefined {
  if (typeof value === "string") return truncate(value.replace(/\s+/g, " ").trim());
  return undefined;
}

function sessionId(ctx: ExtensionContext): string | undefined {
  try {
    return ctx.sessionManager.getSessionId();
  } catch {
    return undefined;
  }
}

function buildBasePayload(
  ctx: ExtensionContext,
): Pick<WarpPayload, "v" | "agent" | "session_id" | "cwd" | "project"> {
  return {
    v: 1,
    agent: "pi",
    session_id: sessionId(ctx),
    cwd: ctx.cwd,
    project: projectName(ctx.cwd),
  };
}

function notifyWarp(
  ctx: ExtensionContext,
  payload: Omit<WarpPayload, "v" | "agent" | "session_id" | "cwd" | "project">,
): void {
  if (!isEnabled() || !isWarpTerminal()) return;

  const fullPayload: WarpPayload = {
    ...buildBasePayload(ctx),
    ...payload,
  };

  process.stdout.write(`${OSC}${JSON.stringify(fullPayload)}${BEL}`);
}

function shouldNotifyForTool(event: ToolCallEvent): boolean {
  return event.toolName === "bash" || event.toolName === "edit" || event.toolName === "write";
}

function toolSummary(event: ToolCallEvent): string {
  if (event.toolName === "bash") {
    return (
      compactText((event.input as { command?: unknown }).command) ??
      "Pi wants to run a shell command"
    );
  }

  if (event.toolName === "edit" || event.toolName === "write") {
    return `Pi wants to ${event.toolName} ${(event.input as { path?: unknown }).path ?? "a file"}`;
  }

  return `Pi wants to use ${event.toolName}`;
}

export default function (pi: ExtensionAPI) {
  let lastPrompt = "";

  pi.on("before_agent_start", async (event, ctx) => {
    lastPrompt = truncate(event.prompt.replace(/\s+/g, " ").trim());

    notifyWarp(ctx, {
      event: "prompt_submit",
      query: lastPrompt,
      summary: "Pi started working",
    });
  });

  pi.on("agent_end", async (_event, ctx) => {
    notifyWarp(ctx, {
      event: "stop",
      query: lastPrompt || undefined,
      response: "Pi finished task",
    });
  });

  pi.on("tool_call", async (event, ctx) => {
    if (!areToolNotificationsEnabled() || !shouldNotifyForTool(event)) return;

    notifyWarp(ctx, {
      event: "permission_request",
      query: lastPrompt || undefined,
      summary: toolSummary(event),
      tool_name: event.toolName,
      tool_input: jsonCloneWithLimit(event.input),
    });
  });

  pi.registerCommand("warp-notify-test", {
    description: "Send a test Warp CLI-agent notification",
    handler: async (_args, ctx) => {
      notifyWarp(ctx, {
        event: "idle_prompt",
        summary: "Pi Warp notification test",
        query: lastPrompt || "Manual test",
      });

      ctx.ui.notify(
        isEnabled() && isWarpTerminal()
          ? "Sent Warp notification test"
          : "Warp notification test skipped: not in Warp or PI_WARP_NOTIFY=0",
        "info",
      );
    },
  });
}
