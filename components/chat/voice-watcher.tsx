"use client";

import { useEffect, useRef } from "react";
import { useAuiState } from "@assistant-ui/react";

import {
  DEFAULT_VOICE_PREFERENCES,
  PREFERENCE_KEYS,
  parseVoicePreferences,
  readPreference,
  type VoicePreferences,
} from "@/lib/settings/preferences";

/**
 * Reads completed replies out loud when the user asks for it.
 *
 * Voice is a plain back-and-forth here: nothing is attached to the message, no
 * audio card appears in the transcript, and the text stays exactly as it was.
 * Speaking happens once per finished message — never for history when the app
 * opens, and never for a turn that is still streaming.
 */
export function VoiceWatcher() {
  const messages = useAuiState((s) => s.thread.messages);
  const preferences = useRef<VoicePreferences>(DEFAULT_VOICE_PREFERENCES);
  const spoken = useRef<Set<string>>(new Set());
  const primed = useRef(false);

  useEffect(() => {
    const load = () => {
      preferences.current = readPreference(
        PREFERENCE_KEYS.voice,
        parseVoicePreferences,
        DEFAULT_VOICE_PREFERENCES,
      );
    };
    load();
    window.addEventListener("qube-voice-changed", load);
    return () => window.removeEventListener("qube-voice-changed", load);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

    // Everything already in the transcript is history: mark it read so opening
    // the app never starts talking.
    if (!primed.current) {
      for (const message of messages) spoken.current.add(message.id);
      primed.current = true;
      return;
    }

    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant") return;
    if (spoken.current.has(last.id)) return;
    if ((last as any).status?.type === "running") return;

    const text = (((last as any).content ?? (last as any).parts ?? []) as any[])
      .filter((part) => part?.type === "text" && typeof part.text === "string")
      .map((part) => part.text as string)
      .join("\n")
      .trim();
    if (!text) return;

    spoken.current.add(last.id);
    if (spoken.current.size > 500) spoken.current = new Set([...spoken.current].slice(-200));

    const prefs = preferences.current;
    if (!prefs.speakReplies) return;

    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text.slice(0, 4000));
      utterance.rate = prefs.rate;
      if (prefs.voice) {
        const voice = synth.getVoices().find((candidate) => candidate.name === prefs.voice);
        if (voice) utterance.voice = voice;
      }
      synth.speak(utterance);
    } catch {}
  }, [messages]);

  return null;
}
