"use client";

import { useState } from "react";
import { useAui } from "@assistant-ui/react";
import { ArrowUpIcon } from "lucide-react";

/**
 * The line you type into while the agent is in the browser.
 *
 * It is not a second chat: the text becomes a message in the same conversation,
 * which steers the current run — "click the second result", "fill in my email",
 * "stop and tell me what you found". The panel stays open so you can watch the
 * result of what you asked for.
 */
export function BrowserTeachBar() {
  const aui = useAui();
  const [value, setValue] = useState("");
  const [sending, setSending] = useState(false);

  const send = async () => {
    const text = value.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await aui.thread().append({ content: [{ type: "text", text }] } as never);
      setValue("");
    } catch {
      // Keep the text: a failed send should never swallow what was typed.
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      className="flex items-center gap-2 border-t border-border/60 px-2 py-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="Tell Qube what to do here"
        aria-label="Tell Qube what to do in the browser"
        className="h-8 min-w-0 flex-1 rounded-full border border-border/50 bg-muted/60 px-3 text-[12.5px] leading-none outline-none placeholder:text-muted-foreground focus:border-border focus:bg-background"
      />
      <button
        type="submit"
        disabled={!value.trim() || sending}
        aria-label="Send to Qube"
        title="Send to Qube"
        className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-40"
      >
        <ArrowUpIcon className="size-3.5" />
      </button>
    </form>
  );
}
