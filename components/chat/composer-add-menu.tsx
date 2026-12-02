"use client";

import { useEffect, useRef, useState } from "react";
import { useAui, useAuiState } from "@assistant-ui/react";
import { CommandIcon, PaperclipIcon, AtSignIcon, PlusIcon } from "lucide-react";

import { pickFiles } from "@/lib/chat/pick-files";
import { cn } from "@/lib/utils";

/**
 * The composer's add menu.
 *
 * One button for the three things you can put into a message besides typing:
 * a file from disk, an @-mention (agents, past chats, tabs), and a /-command or
 * skill. Typing the character still works; the menu exists so the affordances
 * are discoverable without knowing the syntax first.
 */
export function ComposerAddMenu() {
  const aui = useAui();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const text = useAuiState((s) => ((s.composer as unknown as { text?: string })?.text ?? "") as string);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const attach = async () => {
    setOpen(false);
    try {
      const files = await pickFiles({ multiple: true });
      for (const file of files) await aui.composer().addAttachment(file).catch(() => {});
    } catch {}
  };

  const insert = (token: string) => {
    setOpen(false);
    const next = `${text}${text && !text.endsWith(" ") ? " " : ""}${token}`;
    try {
      aui.composer().setText(next);
      requestAnimationFrame(() => {
        const editable = document.querySelector<HTMLElement>(
          "[data-slot='aui_composer-shell'] [contenteditable='true']",
        );
        editable?.focus();
      });
    } catch {}
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Add to the message"
        title="Add to the message"
        className={cn(
          "flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted-foreground/15 hover:text-foreground",
          open && "bg-muted-foreground/15 text-foreground",
        )}
      >
        <PlusIcon className="size-4.5 stroke-[1.5px]" />
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="Add to the message"
          className="absolute bottom-9 left-0 z-40 w-[232px] overflow-hidden rounded-xl border border-border bg-popover p-1 shadow-xl"
        >
          <MenuItem icon={<PaperclipIcon className="size-3.5" />} label="Attach a file" hint="From this computer" onClick={() => void attach()} />
          <MenuItem icon={<AtSignIcon className="size-3.5" />} label="Mention" hint="Agents, past chats, open tabs" onClick={() => insert("@")} />
          <MenuItem icon={<CommandIcon className="size-3.5" />} label="Command" hint="Skills and built-in commands" onClick={() => insert("/")} />
        </div>
      ) : null}
    </div>
  );
}

function MenuItem({
  icon,
  label,
  hint,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-foreground/6"
    >
      <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-muted/60 text-muted-foreground">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[12.5px] leading-tight">{label}</span>
        <span className="mt-0.5 block truncate text-[11px] leading-tight text-muted-foreground">{hint}</span>
      </span>
    </button>
  );
}
