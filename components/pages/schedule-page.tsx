"use client";

import { SchedulingTab } from "@/components/shared/scheduling-tab";
import { PageFrame } from "./page-frame";

/**
 * Schedule — routines, reminders and the calendar. Same editor Qube already
 * had, now a page instead of a popup.
 */
export function SchedulePage() {
  return (
    <PageFrame
      title="Schedule"
      description="Routines and reminders. They run in the background while Qube is open, and only speak up when something changed."
    >
      <SchedulingTab />
    </PageFrame>
  );
}
