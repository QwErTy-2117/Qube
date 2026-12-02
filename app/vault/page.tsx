"use client";

/**
 * Vault — dedicated page (compact sidebar item). Same functionality as the
 * previous vault tab, presented as a full page with OpenBot's page header.
 */

import type { FC } from "react";
import { VaultTab } from "@/components/shared/vault-tab";
import { PageHeader } from "@/components/shell/page-header";

const VaultPage: FC = () => {
  return (
    <div className="mx-auto flex h-full w-full max-w-4xl flex-col overflow-hidden">
      <PageHeader title="Vault" subtitle="Saved people, cards and sensitive details" backHref="/" />
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6">
        <VaultTab />
      </div>
    </div>
  );
};

export default VaultPage;
