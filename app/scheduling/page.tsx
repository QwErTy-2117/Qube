"use client";

/**
 * Scheduling — dedicated page (independent of Goals).
 *
 * WHEN the agent should do something. Contains the calendar and all
 * scheduled-work management, adapted from Qube's proven scheduling tab with
 * the OpenBot page treatment (header, surface, empty states). Runs are
 * executed by secondary sessions, never blocking the main chat.
 */

import type { FC } from "react";
import { SchedulingTab } from "@/components/shared/scheduling-tab";
import { PageHeader } from "@/components/shell/page-header";

const SchedulingPage: FC = () => {
  return (
    <div className="mx-auto flex h-full w-full max-w-4xl flex-col overflow-hidden">
      <PageHeader
        title="Scheduling"
        subtitle="When Qube works for you — schedules, reminders and recurring runs"
        backHref="/"
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6">
        <SchedulingTab />
      </div>
    </div>
  );
};

export default SchedulingPage;
