"use client";

import { PageHeader } from "@/components/shell/page-header";
import { RoutineCalendar } from "@/components/scheduling/routine-calendar";

export default function SchedulingPage() {
  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--qube-canvas)]">
      <PageHeader title="Scheduling" subtitle="Recurring and one-time work Qube runs for you in the background" />
      <div className="flex min-h-0 flex-1 flex-col px-6 pb-6">
        <RoutineCalendar />
      </div>
    </div>
  );
}
