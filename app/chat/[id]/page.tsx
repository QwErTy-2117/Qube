import { redirect } from "next/navigation";

/**
 * Qube has one continuous session, so a per-chat URL no longer means anything.
 * Old links and bookmarklets land on the conversation instead of a fragment.
 */
export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  await params;
  redirect("/");
}
