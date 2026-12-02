"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckIcon, PencilIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Custom MCP servers.
 *
 * A server is a command Qube can start: `npx`, a script, a local binary, with
 * arguments and environment variables. The list is mirrored to
 * `/api/mcp/sync` (which the harness reads) and to localStorage (so the page
 * paints before the request returns).
 *
 * Everything is inline — a row expands into the form, delete asks in place —
 * because this is a page section, not a modal.
 */

interface McpServer {
  id: string;
  name: string;
  command: string;
  args: string[];
  env: Record<string, string>;
}

const STORAGE_KEY = "qube-custom-mcp-servers";

/** Quote-aware split: "a b" stays one argument, empty input means none. */
export function parseMcpArgs(input: string): string[] {
  const out: string[] = [];
  if (!input.trim()) return out;
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(input)) !== null) out.push(match[1] ?? match[2] ?? match[3]);
  return out;
}

/** `KEY=value` lines to a record; malformed lines are skipped. */
export function parseMcpEnv(input: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of input.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return out;
}

function envToText(env: Record<string, string>): string {
  return Object.entries(env)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
}

export function McpSection() {
  const [servers, setServers] = useState<McpServer[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [command, setCommand] = useState("");
  const [args, setArgs] = useState("");
  const [env, setEnv] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/mcp/sync");
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.servers) && data.servers.length > 0) {
            setServers(data.servers);
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(data.servers));
            } catch {}
            setLoaded(true);
            return;
          }
        }
      } catch {}
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) setServers(JSON.parse(stored));
      } catch {}
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(servers));
    } catch {}
    fetch("/api/mcp/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ servers }),
    }).catch(() => {});
  }, [servers, loaded]);

  const resetForm = useCallback(() => {
    setEditingId(null);
    setFormOpen(false);
    setName("");
    setCommand("");
    setArgs("");
    setEnv("");
  }, []);

  const save = () => {
    const trimmedName = name.trim();
    const trimmedCommand = command.trim();
    if (!trimmedName || !trimmedCommand) return;
    const next = {
      name: trimmedName,
      command: trimmedCommand,
      args: parseMcpArgs(args),
      env: parseMcpEnv(env),
    };
    setServers((prev) =>
      editingId
        ? prev.map((server) => (server.id === editingId ? { ...server, ...next } : server))
        : [...prev, { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, ...next }],
    );
    setSaved(true);
    setTimeout(() => {
      setSaved(false);
      resetForm();
    }, 700);
  };

  return (
    <>
      {formOpen ? (
        <div className="rounded-xl border border-border/70 p-3">
          <div className="flex flex-col gap-2.5">
            <Field label="Name">
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="My database"
                className={INPUT}
              />
            </Field>
            <Field label="Command">
              <input
                value={command}
                onChange={(event) => setCommand(event.target.value)}
                placeholder="npx"
                className={INPUT}
              />
            </Field>
            <Field label="Arguments" hint="Quotes keep a value together.">
              <input
                value={args}
                onChange={(event) => setArgs(event.target.value)}
                placeholder="-y @modelcontextprotocol/server-filesystem /path"
                className={INPUT}
              />
            </Field>
            <Field label="Environment" hint="KEY=VALUE, one per line.">
              <textarea
                value={env}
                onChange={(event) => setEnv(event.target.value)}
                rows={3}
                placeholder="API_KEY=…"
                className={cn(INPUT, "resize-none py-2")}
              />
            </Field>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            {editingId ? (
              <button
                type="button"
                onClick={() => setDeleteId(editingId)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] text-destructive transition-colors hover:bg-destructive/8"
              >
                <Trash2Icon className="size-3.5" />
                Delete
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetForm}
                aria-label="Cancel"
                className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground"
              >
                <XIcon className="size-4" />
              </button>
              <button
                type="button"
                onClick={save}
                disabled={!name.trim() || !command.trim()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-foreground px-3 text-[12.5px] font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {saved ? <CheckIcon className="size-3.5" /> : null}
                {editingId ? "Save" : "Add server"}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {servers.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border/50 px-3 py-4 text-center text-[12px] text-muted-foreground">
              No custom MCP servers yet.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {servers.map((server) => (
                <li
                  key={server.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border/70 p-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium">{server.name}</p>
                    <p className="truncate font-mono text-[11.5px] text-muted-foreground">
                      {server.command} {server.args.join(" ")}
                    </p>
                    {Object.keys(server.env).length > 0 ? (
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground/70">
                        {Object.keys(server.env).length} environment variable(s)
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(server.id);
                        setName(server.name);
                        setCommand(server.command);
                        setArgs(server.args.join(" "));
                        setEnv(envToText(server.env));
                        setFormOpen(true);
                      }}
                      aria-label={`Edit ${server.name}`}
                      title="Edit"
                      className="flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/6 hover:text-foreground"
                    >
                      <PencilIcon className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteId(server.id)}
                      aria-label={`Remove ${server.name}`}
                      title="Remove"
                      className="flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/8 hover:text-destructive"
                    >
                      <Trash2Icon className="size-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <button
            type="button"
            onClick={() => {
              resetForm();
              setFormOpen(true);
            }}
            className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-[12.5px] transition-colors hover:bg-foreground/6"
          >
            <PlusIcon className="size-3.5" />
            Add a server
          </button>
        </>
      )}

      {deleteId ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2">
          <p className="text-[12.5px] text-foreground">Remove this server?</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDeleteId(null)}
              className="h-7 rounded-md px-2 text-[12px] text-muted-foreground transition-colors hover:bg-foreground/6"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setServers((prev) => prev.filter((server) => server.id !== deleteId));
                setDeleteId(null);
                resetForm();
              }}
              className="h-7 rounded-md bg-destructive px-2 text-[12px] font-medium text-white transition-opacity hover:opacity-90"
            >
              Remove
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

const INPUT =
  "h-9 w-full rounded-lg border border-border bg-background px-2.5 text-[12.5px] outline-none focus:border-foreground/30";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[12px] font-medium">{label}</span>
      {children}
      {hint ? <span className="text-[11px] text-muted-foreground">{hint}</span> : null}
    </label>
  );
}
