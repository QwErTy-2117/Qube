/**
 * Tool assembly for a run.
 *
 * The harness used to build its toolset inline, which mixed five concerns in
 * the middle of the streaming loop: Pi's built-in tools, agent tools, memory
 * tools, connector tools with permission wrapping, MCP servers, computer-use
 * tools and the computer-use kernel. Each has different failure semantics —
 * the base set is fatal, everything layered on it is best-effort — so they live
 * here, in order, with one rule per block.
 *
 * `assembleTools` never throws for a missing optional capability: a run with no
 * connectors, no MCP servers and no computer driver is a normal run.
 */

import type { McpServerConfig } from "./mcp-store";
import { loadMcpTools } from "./mcp";
import { createPiTools } from "./tools";

export interface ToolAssemblyOptions {
  threadId: string;
  modelName?: string;
  request?: Request;
  userRequest?: string;
  instanceId?: string;
  mcpServers?: McpServerConfig[];
  /** Long-term memory is on unless the caller disabled it. */
  memoryEnabled: boolean;
  /** Stream writer, for the visible MCP warning only. */
  writer: { write: (chunk: unknown) => void };
}

export interface AssembledTools {
  tools: Record<string, any>;
  mcpClients: Awaited<ReturnType<typeof loadMcpTools>>["clients"];
  /** Connector names that answered, for the prompt's "connected" line. */
  connectorNames: string[];
  /** State the computer-use kernel wants carried into the prompt, if any. */
  resumeContext: string | null;
}

export async function assembleTools(opts: ToolAssemblyOptions): Promise<AssembledTools> {
  const { threadId, modelName, request, userRequest } = opts;
  let connectorNames: string[] = [];
  let mcpClients: Awaited<ReturnType<typeof loadMcpTools>>["clients"] = [];
  let resumeContext: string | null = null;

  // 1. The base set. A failure here is fatal: the run has no tools at all.
  let tools: Record<string, any>;
  try {
    tools = createPiTools(threadId, {
      includeSubagents: true,
      includeTodos: true,
      parentModelName: modelName,
      request,
      userRequest,
      threadIdForScratchpad: threadId,
    });
    try {
      const { createPiAgentTools } = await import("./agent-tools");
      tools = { ...tools, ...createPiAgentTools({ threadId }) };
    } catch (e: any) {
      console.warn("[pi-harness] Agent tools load failed (non-fatal):", e?.message || String(e));
    }
    if (opts.memoryEnabled) {
      try {
        const { createPiMemoryTools } = await import("./memory-tools");
        tools = { ...tools, ...createPiMemoryTools(threadId) };
      } catch (e: any) {
        console.warn("[pi-harness] Memory tools load failed (non-fatal):", e?.message || String(e));
      }
    }
  } catch (e: any) {
    console.error("[pi-harness] Tool creation failed:", e.message);
    throw new Error(`Failed to initialize Pi tools: ${e.message}`);
  }

  // 2. Connectors. Every tool goes through the permission middleware so the
  //    hard limits (connectors / destructive actions) hold even for reads;
  //    only an escalation reaches the approval card.
  try {
    const { loadConnectorTools } = await import("./connectors");
    const conn = await loadConnectorTools(opts.instanceId);
    if (Object.keys(conn.tools).length > 0) {
      console.log(`[pi-harness] Merging ${Object.keys(conn.tools).length} connector tools for thread ${threadId}`);
      try {
        const { withPermissionCheck } = await import("@/lib/middleware/permission-middleware");
        for (const [name, def] of Object.entries(conn.tools as Record<string, any>)) {
          const origExecute = (def as any)?.execute;
          if (typeof origExecute !== "function") continue;
          const bound = origExecute.bind(def);
          (def as any).execute = async (args: any, extra?: any) => {
            const input = typeof args === "object" && args !== null ? args : {};
            try {
              return await withPermissionCheck(
                name,
                input,
                threadId,
                (gated: any) => bound(gated, extra),
                { category: "connector", modelName, request, userRequest },
              );
            } catch (e: any) {
              return `Connector action failed: ${e?.message || String(e)}`.slice(0, 1000);
            }
          };
        }
      } catch (e: any) {
        console.warn("[pi-harness] Connector permission wrap failed (non-fatal):", e?.message || String(e));
      }
      tools = { ...tools, ...conn.tools };
    }
    if (conn.connected.length > 0) connectorNames = conn.connected;
  } catch (e: any) {
    console.error("[pi-harness] Connector load failed (non-fatal):", e.message);
  }

  // 3. MCP servers. Failures are isolated per server and surfaced as a warning
  //    in the transcript, because a server the user configured should not fail
  //    silently.
  try {
    const mcpResult = await loadMcpTools({ threadId, servers: opts.mcpServers });
    if (Object.keys(mcpResult.tools).length > 0) {
      console.log(`[pi-harness] Merging ${Object.keys(mcpResult.tools).length} MCP tools for thread ${threadId}`);
      tools = { ...tools, ...mcpResult.tools };
    }
    mcpClients = mcpResult.clients;
    if (mcpResult.errors.length > 0) {
      console.warn(
        `[pi-harness] ${mcpResult.errors.length} MCP server(s) failed to load:`,
        mcpResult.errors.map((e) => `${e.name}:${e.error}`).join(" | ").slice(0, 500),
      );
      try {
        const id = `pi-mcp-warn-${Date.now()}`;
        const detail = mcpResult.errors.map((e) => `${e.name} (${e.error.slice(0, 100)})`).join(", ");
        opts.writer.write({ type: "text-start", id } as any);
        opts.writer.write({
          type: "text-delta",
          id,
          delta: `Warning: ${mcpResult.errors.length} MCP server(s) failed to start: ${detail}`,
        } as any);
        opts.writer.write({ type: "text-end", id } as any);
      } catch {}
    }
  } catch (e: any) {
    console.error("[pi-harness] MCP load failed (non-fatal):", e.message);
  }

  // 4. Computer use. A missing driver yields a helpful hint per call rather
  //    than failing the run.
  try {
    const { createComputerTools } = await import("./computer-tools");
    const { isComputerUseDisabled } = await import("./computer-use-mcp");
    if (!isComputerUseDisabled()) {
      const computerTools = createComputerTools(threadId, {
        includeAskUser: true,
        modelName,
        request,
        userRequest,
      });
      console.log(`[pi-harness] Merging ${Object.keys(computerTools).length} computer-use tools for thread ${threadId}`);
      tools = { ...tools, ...computerTools };
    }
  } catch (e: any) {
    console.warn("[pi-harness] Computer-use tools load failed (non-fatal):", e?.message || String(e));
  }

  // 5. The kernel wraps browser/computer tools with describe → repeat-guard →
  //    permission → execute → verify → recover → log. It runs before the
  //    observer below so a blocked repeat reads as a real tool error.
  try {
    const { applyKernel, kernelEnabled, StateTracker } = await import("@/lib/computer-use/index");
    if (kernelEnabled()) {
      applyKernel(tools as Record<string, any>, {
        threadId,
        interactive: true,
        modelName,
        request,
        userRequest,
      });
      try {
        resumeContext = StateTracker.forThread(threadId).resumeContext() ?? null;
      } catch {}
    }
  } catch (e: any) {
    console.warn("[pi-harness] Kernel wrap failed (non-fatal):", (e?.message || String(e)).slice(0, 200));
  }

  // 6. Validation only. Do NOT patch schemas: Pi's tools carry Zod and MCP
  //    tools carry JSON Schema, and both are native to streamText. A previous
  //    defensive rewrite replaced unknown schemas with an empty object, which
  //    silently destroyed MCP parameters and caused retry loops.
  for (const [name, def] of Object.entries(tools as Record<string, any>)) {
    const schema: any = (def as any)?.inputSchema ?? (def as any)?.parameters;
    if (!schema) {
      console.warn(`[pi-harness] Tool "${name}" has no inputSchema/parameters — model calls to it may fail`);
    }
  }

  return { tools, mcpClients, connectorNames, resumeContext };
}
