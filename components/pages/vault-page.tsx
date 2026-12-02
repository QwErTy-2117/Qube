"use client";

import { VaultTab } from "@/components/shared/vault-tab";
import { PageFrame } from "./page-frame";

/** Vault — cards, logins and contact details, kept on this machine. */
export function VaultPage() {
  return (
    <PageFrame
      title="Vault"
      description="Cards, logins and contact details Qube may use for you. Everything stays encrypted on this computer."
    >
      <VaultTab />
    </PageFrame>
  );
}
