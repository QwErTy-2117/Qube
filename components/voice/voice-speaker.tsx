"use client";

/**
 * Voice — read agent replies aloud.
 *
 * Qube keeps the existing back-and-forth voice interaction (dictation in
 * the composer) and adds spoken replies: when "Read replies aloud" is on,
 * finished assistant messages are spoken via the platform's local speech
 * synthesis (no audio attachment bubbles — audio is played, not displayed,
 * matching a natural spoken conversation).
 */

import { useEffect, useRef, useState, type FC } from "react";
import { useAuiState } from "@assistant-ui/react";
import { Volume2Icon, VolumeXIcon } from "lucide-react";
import { TooltipIconButton } from "@/components/assistant-ui/tooltip-icon-button";

const STORE_KEY = "qube-read-aloud";

function readPref(): boolean {
  try {
    return localStorage.getItem(STORE_KEY) === "true";
  } catch {
    return false;
  }
}

function stripForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " Code block omitted. ")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
    .replace(/[#*_>`~|-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function speak(text: string) {
  try {
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    const clean = stripForSpeech(text).slice(0, 1200);
    if (!clean) return;
    const utter = new SpeechSynthesisUtterance(clean);
    utter.rate = 1.05;
    utter.pitch = 1;
    synth.speak(utter);
  } catch {}
}

export const VoiceSpeaker: FC<{ threadId?: string }> = () => {
  const [enabled, setEnabled] = useState(false);
  const messages = useAuiState((s) => s.thread.messages);
  const spokenRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setEnabled(readPref());
    const onChange = () => setEnabled(readPref());
    window.addEventListener("qube-read-aloud-changed", onChange);
    return () => window.removeEventListener("qube-read-aloud-changed", onChange);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    // Speak the latest COMPLETED assistant message once.
    const last = messages[messages.length - 1] as any;
    if (!last || last.role !== "assistant") return;
    if ((last as any).status?.type === "running") return;
    if (spokenRef.current.has(last.id)) return;
    spokenRef.current.add(last.id);
    const parts: any[] = last.content || last.parts || [];
    const text = parts
      .filter((p) => p?.type === "text" && typeof p.text === "string")
      .map((p) => p.text)
      .join(" ");
    if (text) speak(text);
  }, [messages, enabled]);

  if (!enabled) return null;
  return (
    <button
      aria-label="Stop reading aloud"
      title="Reading replies aloud — click to stop"
      onClick={() => {
        try {
          window.speechSynthesis?.cancel();
        } catch {}
        try {
          localStorage.setItem(STORE_KEY, "false");
        } catch {}
        window.dispatchEvent(new Event("qube-read-aloud-changed"));
      }}
      className="absolute bottom-2 right-3 z-20 flex size-7 items-center justify-center rounded-full bg-[var(--qube-control)] text-muted-foreground shadow-sm transition hover:text-foreground"
    >
      <Volume2Icon className="size-3.5" />
    </button>
  );
};

/** Toggle used by Settings → General ("Read replies aloud"). */
export function setReadAloudPref(v: boolean) {
  try {
    localStorage.setItem(STORE_KEY, String(v));
  } catch {}
  window.dispatchEvent(new Event("qube-read-aloud-changed"));
}

export const ReadAloudToggle: FC = () => {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(readPref()), []);
  return (
    <TooltipIconButton
      tooltip={on ? "Read replies aloud: on" : "Read replies aloud: off"}
      onClick={() => {
        setReadAloudPref(!on);
        setOn(!on);
      }}
      className={on ? "text-[var(--qube-accent)]" : ""}
    >
      {on ? <Volume2Icon className="size-4" /> : <VolumeXIcon className="size-4" />}
    </TooltipIconButton>
  );
};
