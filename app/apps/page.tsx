"use client";

/**
 * Apps — dedicated marketplace page (renamed from Connectors).
 *
 * OpenBot's marketplace treatment: full page with header, search, app tiles
 * and per-app detail/connect flows. Integrations run through Composio
 * (with Qube's own GitHub implementation); Telegram/WhatsApp and the rest
 * of the OpenBot app set are part of the marketplace list.
 */

import type { FC } from "react";
import { ConnectorsTab } from "@/components/shared/connectors-tab";
import { PageHeader } from "@/components/shell/page-header";

const AppsPage: FC = () => {
  return (
    <div className="mx-auto flex h-full w-full max-w-4xl flex-col overflow-hidden">
      <PageHeader title="Apps" subtitle="Everything Qube can connect to and act through" backHref="/" />
      <div className="min-h-0 flex-1 overflow-hidden px-3 pb-6">
        <ConnectorsTab />
      </div>
    </div>
  );
};

export default AppsPage;
