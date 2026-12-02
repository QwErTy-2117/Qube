"use client";

/**
 * Main chat — the continuous conversation with Qube (OpenBot chat model).
 *
 * One main session: this page IS the conversation, not a dashboard. Opening
 * the app lands directly in it. Reuses assistant-ui primitives and the
 * proven tool-rendering stack, restyled with OpenBot's design tokens:
 *  - user messages as right-aligned bubbles (radius-bubble, bg-surface)
 *  - assistant messages full-width on the canvas, mascot present nearby
 *  - "working" state = a normal bubble with the three-dot typing animation
 *    (never expandable, never reveals internal agent operations)
 *  - composer = OpenBot's composer shape (surface, radius-card, border)
 *    with the compact model selector far-right and borderless
 *  - session events (goal/task completions, background results) render as
 *    small markers inside the transcript
 *  - agent browser: collapsed preview card in the right rail; expanded view
 *    fills the chat area (sidebar stays) with a "Back to chat" button
 */

import {
  ComposerAddAttachment,
  ComposerAttachments,
  UserMessageAttachments,
} from "@/components/assistant-ui/attachment";
import { MarkdownText } from "@/components/assistant-ui/markdown-text";
import { MessageTiming } from "@/components/assistant-ui/message-timing";
import { ToolFallback } from "@/components/assistant-ui/tool-fallback";
import { friendlyToolLabel } from "@/components/assistant-ui/tools/tool-labels";
import { finishedGroupTitle } from "@/components/assistant-ui/tools/group-title";
import {
  getConnectorMetaForTool,
  inferConnectorMetasFromArgs,
  type ConnectorMeta,
} from "@/lib/connectors/connector-meta";
import { Sources } from "@/components/assistant-ui/sources";
import {
  ToolGroupContent,
  ToolGroupRoot,
  ToolGroupTrigger,
} from "@/components/assistant-ui/tool-group";
import { usePermissionPoller, PermissionBar } from "@/components/assistant-ui/permission-prompt";
import { QuestionPanel } from "@/components/assistant-ui/question-panel";
import { TooltipIconButton } from "@/components/assistant-ui/tooltip-icon-button";
import { ReasoningContent, ReasoningText } from "@/components/assistant-ui/reasoning";
import { ThinkingToolUI } from "@/components/assistant-ui/tools/thinking-tool-ui";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PresentedFiles } from "@/components/assistant-ui/tools/presented-files";
import { SubagentToolUI } from "@/components/assistant-ui/tools/subagent-tool-ui";
import {
  ComposerQuotePreview,
  QuoteBlock,
  SelectionToolbar,
} from "@/components/assistant-ui/quote";
import { ComposerTriggerPopover } from "@/components/assistant-ui/composer-trigger-popover";
import { DirectiveText } from "@/components/assistant-ui/directive-text";
import {
  ActionBarPrimitive,
  AuiIf,
  type AssistantState,
  ComposerPrimitive,
  groupPartByType,
  MessagePrimitive,
  ThreadPrimitive,
  unstable_useMentionAdapter,
  unstable_useSlashCommandAdapter,
  useAui,
  useAuiState,
  type ToolCallMessagePart,
} from "@assistant-ui/react";
import {
  ArrowUpIcon,
  GlobeIcon,
  MicIcon,
  PaperclipIcon,
  PlusIcon,
  SearchIcon,
  SlashIcon,
  SquareIcon,
  WrenchIcon,
  XIcon,
} from "lucide-react";
import {
  LexicalComposerInput,
  type DirectiveChipProps,
} from "@assistant-ui/react-lexical";
import { AnimatePresence, motion } from "motion/react";
import { useState, useEffect, useCallback, useRef, type FC, type ReactNode } from "react";
import {
  ModelSelector,
  ModelSelectorModelContext,
  useModelSelectorEfforts,
  useModelSelectorContext,
  type ModelOption,
} from "@/components/assistant-ui/model-selector";
import { renderLobeIcon, detectModelIcon, type ProviderConfig } from "@/components/shared/provider-registry";
import { Mascot2D, type MascotMood } from "@/components/chat/mascot/Mascot2D";
import { emitMascot } from "@/components/chat/mascot/mascot-bus";
import { useTheme } from "next-themes";
import { ConnectorConnectDialog } from "@/components/shared/connector-connect-dialog";
import { ChatErrorTopPopup, pushChatError, parseChatGPTError, isAgentErrorText, notifyAgentError } from "@/components/chat/chat-error-popup";
import { SessionNotificationPopups } from "@/components/chat/session-notification-popup";
import { ChatSearchDialog } from "@/components/chat/chat-search-dialog";
import { ThreadUrlSync, WorkspaceThreadReset } from "@/components/chat/chat-route";
import { BrowserDock } from "@/components/workspace/browser-dock";
import { AgentBrowserView } from "@/components/workspace/BrowserPanel";
import { useWorkspaceStore } from "@/lib/workspace/store";
import { pickFiles } from "@/lib/chat/pick-files";
import { SessionEventsFeed } from "@/components/chat/session-events-view";
import { NotificationManager } from "@/components/notifications/notification-manager";
import { VoiceSpeaker } from "@/components/voice/voice-speaker";

const baseToolGroupBy = groupPartByType({
  reasoning: ["group-tool", "group-chainOfThought"],
  "tool-call": ["group-tool", "group-chainOfThought"],
  "standalone-tool-call": [],
});

const messageGroupBy = (part: any, context: any) => {
  if (
    part.type === "tool-call" &&
    (part.toolName === "subagent" || part.toolName === "render_gui")
  ) {
    return [];
  }
  return baseToolGroupBy(part as any, context as any);
};

// ---------------------------------------------------------------------------
// Model picker — OpenBot's model selector, compact, far right, borderless.
// ---------------------------------------------------------------------------

const ModelPicker: FC = () => {
  const [model, setModel] = useState("");
  const [models, setModels] = useState<ModelOption[]>([]);

  useEffect(() => {
    const markModelsReady = () => {
      try {
        (window as any).__qubeModelsReady = true;
        window.dispatchEvent(new Event("qube-models-ready"));
      } catch {}
    };
    const syncModels = () => {
      const stored = localStorage.getItem("qube-providers");
      if (stored) {
        try {
          const providers: ProviderConfig[] = JSON.parse(stored);
          const toggledModels: ModelOption[] = [];
          providers.forEach((prov) => {
            if (prov.enabled) {
              prov.models.forEach((m) => {
                if (m.enabled) {
                  const iconName = m.icon || detectModelIcon(m.id, prov.id);
                  toggledModels.push({
                    id: m.id,
                    name: m.name,
                    icon: renderLobeIcon(iconName, 16),
                    reasoning: { supported: m.reasoning === true },
                    efforts: m.reasoning === true ? true : undefined,
                  });
                }
              });
            }
          });
          if (toggledModels.length > 0) {
            setModels(toggledModels);
            markModelsReady();
            return;
          }
        } catch (e) {
          console.error("Failed to parse providers", e);
        }
      }
      setModels([]);
      markModelsReady();
    };

    const syncModelsOrFetch = () => {
      const stored = localStorage.getItem("qube-providers");
      if (stored) {
        syncModels();
      } else {
        fetch("/api/providers/sync")
          .then((r) => r.json())
          .then((data) => {
            if (data.providers && data.providers.length > 0) {
              localStorage.setItem("qube-providers", JSON.stringify(data.providers));
              if (data.defaultModelId) localStorage.setItem("qube-default-model", data.defaultModelId);
              syncModels();
            } else {
              markModelsReady();
            }
          })
          .catch(() => {
            markModelsReady();
          });
      }
    };

    syncModelsOrFetch();
    window.addEventListener("storage", syncModels);
    window.addEventListener("qube-providers-changed", syncModels);
    return () => {
      window.removeEventListener("storage", syncModels);
      window.removeEventListener("qube-providers-changed", syncModels);
    };
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem("qube-default-model") || "";
    setModel(saved);
  }, []);

  useEffect(() => {
    if (models.length > 0) {
      const isCurrentValid = models.some((m) => m.id === model);
      if (!isCurrentValid) {
        setModel(models[0].id);
        localStorage.setItem("qube-default-model", models[0].id);
      }
    }
  }, [models, model]);

  const handleValueChange = (val: string) => {
    setModel(val);
    localStorage.setItem("qube-default-model", val);
    window.dispatchEvent(new Event("qube-model-changed"));
  };

  return (
    <ModelSelector.Root models={models} value={model} onValueChange={handleValueChange}>
      <ModelSelectorModelContext />
      <ModelSelector.Trigger
        variant="ghost"
        className="h-7 rounded-full px-2.5 py-1 text-sm text-muted-foreground hover:text-foreground hover:bg-[var(--qube-control-hover)] shrink-0 w-auto min-w-0 max-w-[220px] border-0 shadow-none"
      >
        <SingleModelText />
      </ModelSelector.Trigger>
      <ModelSelector.Content className="w-auto min-w-[220px] max-w-[320px] overflow-hidden rounded-xl p-0 shadow-lg">
        <ModelSelector.List />
        <ModelSelector.Effort />
      </ModelSelector.Content>
    </ModelSelector.Root>
  );
};

const SingleModelText: FC = () => {
  const { selectedModel } = useModelSelectorContext();
  const { efforts, effort } = useModelSelectorEfforts();
  const modelName = selectedModel?.name || (selectedModel as any)?.id?.split(":").pop() || "Select model";
  const thinkingName = efforts?.find((e) => e.id === effort)?.name;
  const hasThinking = !!effort && effort !== "off" && !!thinkingName;
  return (
    <span className="flex min-w-0 items-center gap-1.5 flex-1">
      {selectedModel?.icon && (
        <span className="flex size-4 shrink-0 items-center justify-center [&_svg]:size-4">{selectedModel.icon}</span>
      )}
      <span className="truncate font-medium">{modelName}</span>
      {hasThinking && (
        <span className="text-xs font-light text-muted-foreground shrink-0">{thinkingName}</span>
      )}
    </span>
  );
};

// ---------------------------------------------------------------------------
// Chat header — slim, OpenBot style: mascot + session name + search.
// ---------------------------------------------------------------------------

const ChatHeader: FC = () => {
  const setSearchOpen = useThreadStoreSafe();
  const isRunning = useAuiState((s) => s.thread.isRunning);
  const mood: MascotMood = isRunning ? "working" : "idle";
  return (
    <header className="flex h-11 shrink-0 items-center gap-2 border-b border-[var(--qube-border)] px-3">
      <Mascot2D size={22} mood={mood} trackPointer={false} />
      <span className="text-sm font-semibold text-foreground">Qube</span>
      {isRunning && (
        <span className="text-xs text-muted-foreground">working…</span>
      )}
      <span className="flex-1" />
      <TooltipIconButton
        tooltip="Search (⌘K)"
        side="bottom"
        variant="ghost"
        className="!size-7 rounded-full text-muted-foreground hover:text-foreground"
        onClick={() => setSearchOpen(true)}
        aria-label="Search"
      >
        <SearchIcon className="size-4" />
      </TooltipIconButton>
    </header>
  );
};

// Access the thread store's search flag without importing the zustand hook
// at module scope twice — small adapter, keeps the header dependency-light.
import { useThreadStore } from "@/lib/chat/thread-store";
function useThreadStoreSafe(): (v: boolean) => void {
  return useThreadStore.getState().setSearchOpen;
}

// ---------------------------------------------------------------------------
// Thread
// ---------------------------------------------------------------------------

const isNewChatView = (s: AssistantState) =>
  s.thread.messages.length === 0 && (!s.thread.isLoading || s.threads.isLoading);

const GREETINGS = [
  "Ready when you are.",
  "What's on your mind?",
  "What are we making today?",
  "Hit me with it.",
  "What's the plan?",
  "Fire away.",
  "What will it be?",
  "I'm all ears.",
];

const ThreadWelcome: FC = () => {
  const [greeting] = useState(() => GREETINGS[Math.floor(Math.random() * GREETINGS.length)]);
  const isRunning = useAuiState((s) => s.thread.isRunning);
  return (
    <div className="mx-auto mb-8 flex w-full max-w-(--thread-max-width) flex-col items-center px-4 text-center">
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 20 }}
      >
        <Mascot2D size={88} mood={isRunning ? "working" : "idle"} />
      </motion.div>
      <h1 suppressHydrationWarning className="mt-4 text-2xl font-semibold text-foreground">
        {greeting}
      </h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Your goals, schedules and apps — all in one conversation.
      </p>
    </div>
  );
};

const Thread: FC<{ threadId?: string }> = ({ threadId }) => {
  const isNew = useAuiState(isNewChatView);
  const mainId = useAuiState((s) => (s.threads as any)?.mainThreadId as string | undefined);
  const activeThreadId = useAuiState((s) => {
    const state = s as any;
    return (state?.threadListItem?.remoteId || "") as string;
  });
  const prevRef = useRef<{ isNew: boolean; id: string | undefined } | undefined>(undefined);
  const prev = prevRef.current;
  const justSent = !!prev && prev.isNew && !isNew && prev.id === mainId;
  useEffect(() => {
    prevRef.current = { isNew, id: mainId };
  });

  return (
    <ThreadPrimitive.Root
      className="aui-root relative flex h-full flex-col overflow-hidden text-foreground"
      style={{
        ["--thread-max-width" as string]: "44rem",
        ["--composer-bg" as string]: "var(--qube-surface)",
        ["--composer-radius" as string]: "var(--openbot-radius-card)",
        ["--composer-padding" as string]: "10px",
      }}
    >
      <ThreadPrimitive.Viewport
        turnAnchor="top"
        data-slot="aui_thread-viewport"
        className="relative flex flex-1 flex-col overflow-x-hidden overflow-y-auto px-4 pt-5 scrollbar-none [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
      >
        {isNew ? (
          <div key="landing" className="relative flex flex-1 flex-col items-center justify-center gap-6 px-4 pb-40">
            <ThreadWelcome />
          </div>
        ) : (
          <div key="chat" className="flex flex-1 flex-col">
            <motion.div
              data-slot="aui_message-group"
              initial={justSent ? { opacity: 0, y: 12 } : false}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: justSent ? 0.14 : 0 }}
              className="mb-12 flex flex-col gap-[var(--openbot-chat-entry-gap)] empty:hidden"
            >
              <ThreadPrimitive.Messages>
                {({ message }) => {
                  if (message.composer.isEditing) return <EditComposer />;
                  if (message.role === "user") return <UserMessage />;
                  return <AssistantMessage />;
                }}
              </ThreadPrimitive.Messages>
            </motion.div>
            <SessionEventsFeed threadId={activeThreadId} />
            <ThreadPrimitive.ViewportFooter className="sticky bottom-0 mt-auto flex w-full max-w-(--thread-max-width) flex-col gap-2 overflow-visible bg-transparent pb-4 md:pb-5 mx-auto">
              <QuestionPanel
                threadId={activeThreadId}
                fallback={
                  <motion.div
                    initial={justSent ? { y: -140, opacity: 0.7 } : false}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ type: "spring", stiffness: 260, damping: 30 }}
                  >
                    <Composer threadId={activeThreadId} />
                  </motion.div>
                }
              />
            </ThreadPrimitive.ViewportFooter>
          </div>
        )}
      </ThreadPrimitive.Viewport>

      {isNew && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center bg-gradient-to-t from-[var(--qube-canvas)] via-[var(--qube-canvas)]/90 to-transparent pb-5 pt-10">
          <div className="pointer-events-auto w-full max-w-(--thread-max-width) px-4">
            <Composer threadId={threadId} />
          </div>
        </div>
      )}
      <SelectionToolbar />
    </ThreadPrimitive.Root>
  );
};

// ---------------------------------------------------------------------------
// Messages — OpenBot bubble language
// ---------------------------------------------------------------------------

const AssistantWorkingIndicator: FC = () => {
  const isEmpty = useAuiState((s) => s.message.content.length === 0);
  if (!isEmpty) return null;
  // The working state is a NORMAL bubble with the classic three-dot typing
  // animation. Not expandable, no internals — exactly like any message.
  return (
    <span className="typing-dots text-muted-foreground" aria-label="Qube is typing">
      <span />
      <span />
      <span />
    </span>
  );
};

const AssistantText: FC = () => {
  const text = useAuiState((s) => {
    try {
      const p = (s as any)?.part;
      if (!p || p.type !== "text") return null;
      return typeof p.text === "string" ? (p.text as string) : null;
    } catch {
      return null;
    }
  });
  if (typeof text === "string" && isAgentErrorText(text)) return null;
  return <MarkdownText />;
};

function getToolLabel(part: ToolCallMessagePart): string {
  return friendlyToolLabel(part.toolName, part.args);
}

const HIDDEN_INLINE_TOOLS = new Set(["TodoWrite", "present_file"]);

type ConnectorIconEntry = { key: string; name: string; node: ReactNode };

function connectorIconNode(meta: ConnectorMeta): ReactNode {
  try {
    const { getCachedConnectors } = require("@/lib/connectors/connectors-cache") as typeof import("@/lib/connectors/connectors-cache");
    const entry = getCachedConnectors?.()?.find?.((c: any) => c.id?.toLowerCase?.() === meta.displayId.toLowerCase());
    const url = entry?.toolkitLogos?.[meta.prefixes[0]];
    if (url) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="size-3.5 object-contain" loading="lazy" />
      );
    }
  } catch {}
  return null;
}

function getConnectorIconEntries(parts: ToolCallMessagePart[]): ConnectorIconEntry[] {
  const seen = new Set<string>();
  const entries: ConnectorIconEntry[] = [];
  for (const part of parts) {
    let metas: ConnectorMeta[] = [];
    const direct = getConnectorMetaForTool(part.toolName);
    if (direct && direct.displayId !== "composio") {
      metas = [direct];
    } else if (direct || part.toolName === "mcp_tool_call" || part.toolName === "connect_service") {
      try {
        metas = inferConnectorMetasFromArgs(part.args);
      } catch {
        metas = [];
      }
    }
    for (const meta of metas) {
      if (meta.displayId === "composio") continue;
      const key = `${meta.displayId}:${meta.iconId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push({ key, name: meta.name, node: connectorIconNode(meta) });
    }
  }
  return entries;
}

const STACK_TILTS = [-8, 6, -5, 7, -6];

function ToolGroupWithTitle({
  indices,
  active,
  children,
}: {
  indices: readonly number[];
  active: boolean;
  children: ReactNode;
}) {
  const message = useAuiState((s) => s.message);
  const [hoveredIcon, setHoveredIcon] = useState<number | null>(null);
  const groupParts = indices.map((i) => message.content[i]).filter(Boolean);
  const parts = groupParts.filter((p): p is ToolCallMessagePart => p?.type === "tool-call");
  const visibleParts = parts.filter((p) => !HIDDEN_INLINE_TOOLS.has(p.toolName));
  const reasoningParts = groupParts.filter(
    (p): p is { type: "reasoning"; text: string } => p?.type === "reasoning",
  );
  if (visibleParts.length === 0 && reasoningParts.length === 0) return null;
  const labels = visibleParts.map(getToolLabel);
  const connectorIcons = getConnectorIconEntries(visibleParts);
  const visibleCount = visibleParts.length + reasoningParts.length;
  const connectorOnly =
    visibleParts.length > 0 &&
    visibleParts.every((p) => {
      const direct = getConnectorMetaForTool(p.toolName);
      if (direct && direct.displayId !== "composio") return true;
      if (direct || p.toolName === "mcp_tool_call") {
        try {
          const inferred = inferConnectorMetasFromArgs(p.args);
          return inferred.length > 0;
        } catch {
          return false;
        }
      }
      return false;
    });

  const title = active
    ? connectorOnly && connectorIcons.length > 0
      ? "Exploring"
      : labels[labels.length - 1] || "Working on it"
    : finishedGroupTitle({
        labels,
        visibleCount,
        connectorOnly,
        connectorAppCount: connectorIcons.length,
        hasConnectorIcons: connectorIcons.length > 0,
      });

  const icon =
    connectorIcons.length > 0 ? (
      <span className="flex items-center">
        {connectorIcons.map((entry, i) => {
          const isHovered = hoveredIcon === i;
          const push = hoveredIcon === null || isHovered ? 0 : i < hoveredIcon ? -4 : 4;
          const tilt = connectorIcons.length > 1 ? STACK_TILTS[i % STACK_TILTS.length] : 0;
          return (
            <span
              key={entry.key}
              title={entry.name}
              onMouseEnter={() => setHoveredIcon(i)}
              onMouseLeave={() => setHoveredIcon(null)}
              className={cn(
                "relative flex size-4 shrink-0 items-center justify-center rounded-[5px] bg-background ring-1 ring-background transition-transform duration-200 hover:z-10 hover:scale-110",
                i > 0 ? "-ml-1" : "",
              )}
              style={{ transform: `rotate(${isHovered ? 0 : tilt}deg) translateX(${push}px)` }}
            >
              {entry.node ?? <GlobeIcon className="size-3 text-muted-foreground" />}
            </span>
          );
        })}
      </span>
    ) : undefined;

  return (
    <ToolGroupRoot variant="ghost">
      <ToolGroupTrigger active={active} label={title} icon={icon} />
      <ToolGroupContent>{children}</ToolGroupContent>
    </ToolGroupRoot>
  );
}

const AssistantMessage: FC = () => {
  const isRunning = useAuiState((s) => s.thread.isRunning && s.message.id === (s as any).message?.id);
  return (
    <MessagePrimitive.Root
      data-slot="aui_assistant-message-root"
      data-role="assistant"
      className="relative mx-auto w-full max-w-(--thread-max-width)"
    >
      <div className="flex items-start gap-2">
        <span className="mt-0.5 hidden shrink-0 sm:block">
          <Mascot2D size={22} mood="idle" trackPointer={false} />
        </span>
        <div
          data-slot="aui_assistant-message-content"
          className="min-w-0 flex-1 text-foreground leading-relaxed wrap-break-word"
        >
          <MessagePrimitive.GroupedParts groupBy={messageGroupBy as any}>
            {({ part, children }) => {
              switch (part.type) {
                case "group-chainOfThought":
                  return (
                    <div data-slot="aui_chain-of-thought" className="flex flex-col gap-3">
                      {children}
                    </div>
                  );
                case "group-tool":
                  return (
                    <ToolGroupWithTitle indices={part.indices} active={part.status.type === "running"}>
                      {children}
                    </ToolGroupWithTitle>
                  );
                case "group-reasoning": {
                  const running = part.status.type === "running";
                  return (
                    <ThinkingToolUI status={part.status} defaultOpen={running}>
                      <ReasoningContent aria-busy={running}>
                        <ReasoningText>{children}</ReasoningText>
                      </ReasoningContent>
                    </ThinkingToolUI>
                  );
                }
                case "text":
                  return <AssistantText />;
                case "reasoning": {
                  const running = part.status?.type === "running";
                  return <ThinkingToolUI text={part.text} status={part.status} defaultOpen={running} />;
                }
                case "tool-call":
                  if (part.toolName === "subagent") {
                    return (
                      <SubagentToolUI
                        toolCallId={part.toolCallId}
                        args={part.args as any}
                        result={part.result as any}
                        isExecuting={part.status.type === "running"}
                      />
                    );
                  }
                  if (part.toolName === "TodoWrite") return null;
                  if (part.toolName === "present_file") return null;
                  return part.toolUI ?? <ToolFallback {...part} />;
                case "source":
                  return <Sources {...(part as any)} />;
                case "indicator":
                  return <AssistantWorkingIndicator />;
                case "data":
                  return part.dataRendererUI;
                default:
                  return null;
              }
            }}
          </MessagePrimitive.GroupedParts>
          <PresentedFiles />
        </div>
      </div>
      <div className="ml-2 flex min-h-7 items-center -mb-7.5 pt-1.5">
        <MessageTiming />
      </div>
    </MessagePrimitive.Root>
  );
};

const UserMessage: FC = () => {
  return (
    <MessagePrimitive.Root
      data-slot="aui_user-message-root"
      data-role="user"
      className="mx-auto grid w-full max-w-(--thread-max-width) auto-rows-auto grid-cols-[minmax(72px,1fr)_auto] content-start gap-y-2 px-1 [&:where(>*)]:col-start-2"
    >
      <UserMessageAttachments />
      <div className="relative col-start-2 min-w-0">
        <div className="peer rounded-[var(--openbot-radius-bubble)] bg-[var(--qube-surface-raised)] px-4 py-2.5 text-foreground wrap-break-word empty:hidden shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <MessagePrimitive.Quote>{(quote) => <QuoteBlock {...quote} />}</MessagePrimitive.Quote>
          <MessagePrimitive.Parts components={{ Text: DirectiveText }} />
        </div>
        <div className="absolute top-1/2 left-0 -translate-x-full -translate-y-1/2 pr-2 peer-empty:hidden">
          <UserActionBar />
        </div>
      </div>
    </MessagePrimitive.Root>
  );
};

const UserActionBar: FC = () => {
  return (
    <ActionBarPrimitive.Root
      hideWhenRunning
      autohide="not-last"
      className="flex flex-col items-end"
    >
      <ActionBarPrimitive.Edit asChild>
        <TooltipIconButton tooltip="Edit" className="!size-6">
          <SquareIcon className="hidden size-3.5" />
        </TooltipIconButton>
      </ActionBarPrimitive.Edit>
      <ActionBarPrimitive.Edit asChild>
        <TooltipIconButton tooltip="Edit" className="!size-6">
          <PencilGlyph />
        </TooltipIconButton>
      </ActionBarPrimitive.Edit>
    </ActionBarPrimitive.Root>
  );
};

import { PencilIcon } from "lucide-react";
const PencilGlyph: FC = () => <PencilIcon className="size-3.5" />;

const EditComposer: FC = () => {
  return (
    <MessagePrimitive.Root
      data-slot="aui_edit-composer-wrapper"
      className="mx-auto flex w-full max-w-(--thread-max-width) flex-col px-1"
    >
      <ComposerPrimitive.Unstable_TriggerPopoverRoot>
        <ComposerPrimitive.Root className="ml-auto flex w-full max-w-[85%] flex-col rounded-[var(--openbot-radius-card)] border border-[var(--qube-border-strong)] bg-[var(--qube-surface)]">
          <LexicalComposerInput
            directiveChip={DirectiveChip}
            autoFocus
            className="min-h-14 w-full resize-none bg-transparent px-4 pt-3 pb-1 text-base text-foreground outline-none"
          />
          <div className="mx-2.5 mb-2.5 flex items-center gap-1.5 self-end">
            <ComposerPrimitive.Cancel asChild>
              <Button variant="ghost" size="sm" className="h-8 rounded-full px-3.5">
                Cancel
              </Button>
            </ComposerPrimitive.Cancel>
            <ComposerPrimitive.Send asChild>
              <Button size="sm" className="h-8 rounded-full px-3.5">
                Update
              </Button>
            </ComposerPrimitive.Send>
          </div>
        </ComposerPrimitive.Root>
      </ComposerPrimitive.Unstable_TriggerPopoverRoot>
    </MessagePrimitive.Root>
  );
};

// ---------------------------------------------------------------------------
// Composer — OpenBot's composer, adapted to Qube
// ---------------------------------------------------------------------------

const DirectiveChip: FC<DirectiveChipProps> = ({ directiveId, directiveType, label }) => {
  const showWrench = directiveType !== "command";
  return (
    <span className="aui-directive-chip" data-directive-type={directiveType} data-directive-id={directiveId}>
      {showWrench && (
        <span className="aui-directive-chip-icon">
          <WrenchIcon className="size-3" />
        </span>
      )}
      <span className="aui-directive-chip-label">{label}</span>
    </span>
  );
};

const PASTE_AS_FILE_THRESHOLD = 2000;

type SlashSkill = { name: string; description: string };

function loadSlashSkills(): SlashSkill[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem("qube-skills") || localStorage.getItem("qube-skills-cache");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((s: any) => s && typeof s.name === "string" && s.userInvocable !== false)
      .map((s: any) => ({ name: String(s.name), description: typeof s.description === "string" ? s.description : "" }));
  } catch {
    return [];
  }
}

const slashIconMap: Record<string, FC<{ className?: string }>> = {
  Attach: PaperclipIcon,
  None: () => null,
};

const Composer: FC<{ threadId?: string }> = ({ threadId }) => {
  const isRunning = useAuiState((s) => s.thread.isRunning);
  const aui = useAui();

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest?.("[data-slot='aui_composer-shell']")) return;
      const dt = e.clipboardData;
      if (!dt) return;
      if (dt.files && dt.files.length > 0) return;
      const text = dt.getData("text/plain");
      if (!text || text.length < PASTE_AS_FILE_THRESHOLD) return;
      e.preventDefault();
      e.stopPropagation();
      const file = new File([text], `paste-${Date.now().toString(36)}.txt`, { type: "text/plain" });
      aui.composer().addAttachment(file).catch((err) => {
        console.error("[composer] failed to attach pasted text", err);
      });
    };
    document.addEventListener("paste", onPaste, true);
    return () => document.removeEventListener("paste", onPaste, true);
  }, [aui]);

  const mention = unstable_useMentionAdapter({ fallbackIcon: WrenchIcon });

  const [slashSkills, setSlashSkills] = useState<SlashSkill[]>(() => loadSlashSkills());
  useEffect(() => {
    let cancelled = false;
    fetch("/api/skills/sync")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.skills)) return;
        const list = data.skills
          .filter((s: any) => s && typeof s.name === "string" && s.userInvocable !== false)
          .map((s: any) => ({ name: String(s.name), description: typeof s.description === "string" ? s.description : "" }));
        setSlashSkills(list);
        try {
          localStorage.setItem("qube-skills-cache", JSON.stringify(data.skills));
        } catch {}
      })
      .catch(() => {});
    const onChange = () => setSlashSkills(loadSlashSkills());
    window.addEventListener("qube-skills-changed", onChange);
    return () => {
      cancelled = true;
      window.removeEventListener("qube-skills-changed", onChange);
    };
  }, []);

  const insertSkillCommand = useCallback(
    (name: string) => {
      try {
        const safe = String(name).replace(/[\[\]{}:]/g, "");
        aui.composer().setText(`:skill[${safe}]{name=${safe}} `);
      } catch (e) {
        console.error("[slash] failed to insert skill command", e);
      }
    },
    [aui],
  );

  const attachFiles = useCallback(() => {
    pickFiles({ multiple: true })
      .then((files) => {
        for (const file of files) {
          aui.composer().addAttachment(file).catch(console.error);
        }
      })
      .catch((e) => console.error("[slash] failed to open file picker", e));
  }, [aui]);

  const slash = unstable_useSlashCommandAdapter({
    commands: [
      {
        id: "add-files",
        label: "Add files",
        description: "Attach files from your computer to this message",
        icon: "Attach",
        execute: () => attachFiles(),
      },
      ...slashSkills.map((s) => ({
        id: s.name,
        label: s.name,
        description: s.description || "Skill",
        icon: "None",
        execute: () => insertSkillCommand(s.name),
      })),
    ],
    iconMap: slashIconMap,
    fallbackIcon: SlashIcon,
    removeOnExecute: true,
  });

  const { pending: permissionPending, respond: respondPermission } = usePermissionPoller(threadId);

  return (
    <ComposerPrimitive.Unstable_TriggerPopoverRoot>
      <ComposerPrimitive.Root className="aui-composer-root relative flex w-full flex-col">
        {permissionPending && (
          <div className="mb-2 w-full">
            <PermissionBar pending={permissionPending} onRespond={respondPermission} />
          </div>
        )}
        <ComposerPrimitive.AttachmentDropzone asChild>
          <div
            data-slot="aui_composer-shell"
            className={cn(
              "flex w-full flex-col gap-1 rounded-(--composer-radius) border border-[var(--qube-border-strong)] bg-(--composer-bg) p-(--composer-padding) text-foreground transition-colors data-[dragging=true]:border-dashed data-[dragging=true]:bg-[var(--qube-control-hover)]",
            )}
          >
            <div>
              <ComposerQuotePreview />
              <ComposerAttachments />
              <LexicalComposerInput
                directiveChip={DirectiveChip}
                autoFocus
                placeholder="Message Qube…"
                className="aui-composer-input relative max-h-40 min-h-6 w-full resize-none bg-transparent px-1 py-1 text-[15px] leading-5 text-foreground outline-none [&_.aui-lexical-placeholder]:text-muted-foreground [&_.aui-lexical-placeholder]:pointer-events-none [&_.aui-lexical-placeholder]:absolute [&_.aui-lexical-placeholder]:top-0 [&_.aui-lexical-placeholder]:right-0 [&_.aui-lexical-placeholder]:left-0 [&_.aui-lexical-placeholder]:truncate [&_.aui-lexical-placeholder]:px-1 [&_.aui-lexical-placeholder]:py-1 [&_.aui-directive-chip]:inline-flex [&_.aui-directive-chip]:items-baseline [&_.aui-directive-chip]:gap-1 [&_.aui-directive-chip]:rounded-md [&_.aui-directive-chip]:bg-muted [&_.aui-directive-chip]:px-1.5 [&_.aui-directive-chip]:py-0.5 [&_.aui-directive-chip]:text-[13px] [&_.aui-directive-chip]:leading-none [&_.aui-directive-chip]:font-medium [&_.aui-directive-chip]:text-foreground [&_.aui-directive-chip-icon]:self-center [&_.aui-lexical-input]:min-h-lh [&_.aui-lexical-input]:outline-none"
              />
            </div>
            <ComposerAction />
          </div>
        </ComposerPrimitive.AttachmentDropzone>

        <ComposerTriggerPopover char="@" {...mention} />

        <ComposerTriggerPopover
          char="/"
          {...slash}
          className="w-max min-w-56 max-w-80 rounded-2xl p-1.5"
          listClassName="flex max-h-64 flex-col gap-0.5 overflow-y-auto scrollbar-none"
          itemClassName="hover:bg-accent focus:bg-accent data-[highlighted]:bg-accent relative flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-lg px-3 py-2 text-start whitespace-nowrap transition-colors outline-none"
          emptyItemsLabel="No matching skills"
          hideItemDescriptions
          showTooltips
          overflowVisible
        />
      </ComposerPrimitive.Root>
    </ComposerPrimitive.Unstable_TriggerPopoverRoot>
  );
};

const SendButton: FC = () => {
  return (
    <ComposerPrimitive.Send asChild>
      <TooltipIconButton
        tooltip="Send message"
        side="top"
        type="button"
        variant="default"
        size="icon"
        className="aui-composer-send flex !size-7 items-center justify-center !rounded-full bg-[var(--qube-accent)] text-white hover:bg-[var(--qube-accent-hover)]"
        aria-label="Send message"
      >
        <ArrowUpIcon className="aui-composer-send-icon size-4.5" />
      </TooltipIconButton>
    </ComposerPrimitive.Send>
  );
};

const ComposerAction: FC = () => {
  const isRunning = useAuiState((s) => s.thread.isRunning);
  const hasInput = useAuiState((s) => {
    const t = (s.composer as unknown as { text?: string })?.text ?? "";
    const atts = (s.composer as unknown as { attachments?: unknown[] })?.attachments?.length ?? 0;
    return String(t).trim().length > 0 || atts > 0;
  });
  return (
    <div className="aui-composer-action-wrapper flex items-center justify-between gap-1">
      <div className="flex items-center gap-0.5">
        <ComposerAddAttachment />
      </div>
      {/* Far-right cluster: voice, then the compact borderless model selector */}
      <div className="flex items-center gap-1">
        <AuiIf condition={(s) => s.thread.capabilities.dictation}>
          <AuiIf condition={(s) => s.composer.dictation == null}>
            <ComposerPrimitive.Dictate asChild>
              <TooltipIconButton
                tooltip="Voice input"
                side="top"
                type="button"
                variant="ghost"
                size="icon"
                className="!size-7 rounded-full text-muted-foreground hover:text-foreground"
                aria-label="Start voice input"
              >
                <MicIcon className="size-4" />
              </TooltipIconButton>
            </ComposerPrimitive.Dictate>
          </AuiIf>
          <AuiIf condition={(s) => s.composer.dictation != null}>
            <ComposerPrimitive.StopDictation asChild>
              <TooltipIconButton
                tooltip="Stop dictation"
                side="top"
                type="button"
                variant="ghost"
                size="icon"
                className="text-destructive !size-7 rounded-full"
                aria-label="Stop voice input"
              >
                <SquareIcon className="size-3.5 animate-pulse fill-current" />
              </TooltipIconButton>
            </ComposerPrimitive.StopDictation>
          </AuiIf>
        </AuiIf>
        <ModelPicker />
        {!isRunning || hasInput ? (
          <SendButton />
        ) : (
          <ComposerPrimitive.Cancel asChild>
            <Button
              type="button"
              variant="default"
              size="icon"
              className="!size-7 !rounded-full bg-[var(--qube-control-active)] text-foreground hover:bg-[var(--qube-control-hover)]"
              aria-label="Stop generating"
            >
              <SquareIcon className="size-3.5 fill-current" />
            </Button>
          </ComposerPrimitive.Cancel>
        )}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Root layout — chat area + right rail (goals + browser dock)
// ---------------------------------------------------------------------------

const ChatErrorWatcher: FC = () => {
  const messages = useAuiState((s) => s.thread.messages);
  const lastSeenRef = useState(() => new Set<string>())[0] as Set<string>;
  useEffect(() => {
    for (const msg of messages) {
      const parts: any[] = (msg as any).content || (msg as any).parts || [];
      for (const part of parts) {
        if (part.type === "text" && typeof part.text === "string" && isAgentErrorText(part.text)) {
          const key = `${msg.id}-${part.text.slice(0, 80)}`;
          if (!lastSeenRef.has(key)) {
            lastSeenRef.add(key);
            notifyAgentError(part.text);
          }
        }
        if ((part as any).status?.type === "error" || (part as any).type === "error") {
          const errText = (part as any).errorText || (part as any).text || "";
          if (errText) {
            const key = `${msg.id}-${errText.slice(0, 80)}`;
            if (!lastSeenRef.has(key)) {
              lastSeenRef.add(key);
              if (!notifyAgentError(errText)) {
                const parsed = parseChatGPTError(errText);
                pushChatError(
                  parsed ?? {
                    title: "An error occurred",
                    message: errText.slice(0, 600),
                    detail: errText.length > 600 ? errText : undefined,
                  },
                );
              }
            }
          }
        }
      }
    }
  }, [messages, lastSeenRef]);
  return null;
};

const openedBrowserCallIds = new Set<string>();
const BrowserAutoOpener: FC = () => {
  const messages = useAuiState((s) => s.thread.messages);
  const mountedRef = useRef(false);
  useEffect(() => {
    try {
      const ids: string[] = [];
      for (const m of messages as unknown as Array<{
        content?: Array<{ type?: string; toolName?: string; toolCallId?: string }>;
        parts?: Array<{ type?: string; toolName?: string; toolCallId?: string }>;
      }>) {
        const parts = m?.content || m?.parts || [];
        for (const p of parts) {
          if (
            p?.type === "tool-call" &&
            typeof p?.toolName === "string" &&
            (p.toolName.startsWith("browser_") ||
              ["open_tab", "navigate", "tabs", "user_tabs", "page_info", "cdp", "move_mouse", "run_action_plan", "wait_load", "claim_tab", "finalize_tabs", "ping", "info"].includes(p.toolName))
          ) {
            ids.push(typeof p.toolCallId === "string" && p.toolCallId ? p.toolCallId : `${p.toolName}`);
          }
        }
      }
      const openBrowser = () => {
        useWorkspaceStore.getState().openWorkspace({ kind: "browser", id: "browser", title: "Agent browser" } as any);
        // Agent-driven browsing expands the view in the chat area.
        (useWorkspaceStore.getState() as any).setBrowserExpanded?.(true);
      };
      if (!mountedRef.current) {
        mountedRef.current = true;
        ids.forEach((id) => openedBrowserCallIds.add(id));
        if (ids.length > 0) {
          const st = useWorkspaceStore.getState();
          if (!st.open || st.artifact?.kind !== "browser") openBrowser();
          return;
        }
      }
      const fresh = ids.filter((id) => !openedBrowserCallIds.has(id));
      if (fresh.length > 0) {
        fresh.forEach((id) => openedBrowserCallIds.add(id));
        if (openedBrowserCallIds.size > 200) {
          const arr = [...openedBrowserCallIds];
          arr.slice(0, arr.length - 200).forEach((id) => openedBrowserCallIds.delete(id));
        }
        const st = useWorkspaceStore.getState();
        if (!st.open || st.artifact?.kind !== "browser") openBrowser();
      }
    } catch {}
  }, [messages]);
  return null;
};

const DebugSend: FC = () => {
  const aui = useAui();
  useEffect(() => {
    try {
      (window as any).__qubeSend = (text: string) => aui.thread().append({ content: [{ type: "text", text }] } as any);
    } catch {}
  });
  return null;
};

export const MainChat: FC = () => {
  // The expanded agent browser replaces the chat area (sidebar stays).
  const browserExpanded = useWorkspaceStore((s) => s.open && s.artifact?.kind === "browser" && (s as any).browserExpanded === true);
  const activeThreadId = useAuiState((s) => {
    const state = s as any;
    return (state?.threadListItem?.remoteId || "") as string;
  });
  const isRunning = useAuiState((s) => s.thread.isRunning);

  // Mascot mood follows the main session state bus-wide.
  useEffect(() => {
    emitMascot(isRunning ? "tool" : "done");
  }, [isRunning]);

  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden bg-[var(--qube-canvas)]">
      <ChatErrorTopPopup />
      <SessionNotificationPopups />
      <ChatErrorWatcher />
      <BrowserAutoOpener />
      <ThreadUrlSync />
      <WorkspaceThreadReset />
      <DebugSend />
      <ChatSearchDialog />
      <NotificationManager />
      <VoiceSpeaker threadId={activeThreadId} />
      <ConnectorConnectDialog />
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <AnimatePresence initial={false}>
          {browserExpanded ? (
            <motion.div
              key="browser"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="flex min-w-0 flex-1 flex-col overflow-hidden"
            >
              <AgentBrowserView />
            </motion.div>
          ) : (
            <motion.div
              key="chat"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              className="relative flex min-w-0 flex-1 flex-col"
            >
              <div className="flex min-h-0 flex-1 gap-2 p-2">
                <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-[var(--openbot-radius-xl)] border border-[var(--qube-border)] bg-[var(--qube-canvas)]">
                  <ChatHeader />
                  <main className="min-h-0 flex-1">
                    <Thread />
                  </main>
                </div>
                {/* Right rail: browser preview (collapses; expanded view swaps
                    the chat area). Goals live on the dedicated Goals page. */}
                <BrowserDock />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
