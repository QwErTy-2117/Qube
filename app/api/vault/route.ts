import { NextResponse } from "next/server";

import {
  deleteVaultItem,
  listVault,
  revealVaultSecret,
  saveVaultItem,
} from "@/lib/vault/store";
import {
  VaultItemNotFoundError,
  VaultUnreadableError,
  VaultValidationError,
  parseVaultSaveInput,
  type VaultSecretField,
} from "@/lib/vault/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

function errorResponse(error: unknown): NextResponse {
  if (error instanceof VaultValidationError) {
    return NextResponse.json(
      { ok: false, error: error.message },
      { status: 400, headers: NO_STORE },
    );
  }
  if (error instanceof VaultItemNotFoundError) {
    return NextResponse.json(
      { ok: false, error: "Vault item not found." },
      { status: 404, headers: NO_STORE },
    );
  }
  if (error instanceof VaultUnreadableError) {
    return NextResponse.json(
      { ok: false, error: error.message, code: "vault_unreadable" },
      { status: 409, headers: NO_STORE },
    );
  }
  console.error("[Vault] request failed:", error);
  return NextResponse.json(
    { ok: false, error: "The vault request failed." },
    { status: 500, headers: NO_STORE },
  );
}

export async function GET() {
  try {
    const state = await listVault();
    return NextResponse.json(state, { headers: NO_STORE });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    const parsed = (await req.json()) as unknown;
    if (!parsed || typeof parsed !== "object") {
      throw new VaultValidationError("A JSON body is required.");
    }
    body = parsed as Record<string, unknown>;
  } catch (error) {
    return errorResponse(
      error instanceof VaultValidationError
        ? error
        : new VaultValidationError("A JSON body is required."),
    );
  }

  try {
    switch (body.action) {
      case "save": {
        const item = parseVaultSaveInput(body.item);
        const saved = await saveVaultItem(item);
        return NextResponse.json(
          { ok: true, item: saved },
          { headers: NO_STORE },
        );
      }
      case "delete": {
        if (typeof body.id !== "string" || body.id.trim() === "") {
          throw new VaultValidationError("An item id is required.");
        }
        await deleteVaultItem(body.id);
        return NextResponse.json({ ok: true }, { headers: NO_STORE });
      }
      case "reveal": {
        if (typeof body.id !== "string" || body.id.trim() === "") {
          throw new VaultValidationError("An item id is required.");
        }
        const field = body.field;
        if (
          field !== "password" &&
          field !== "twoStepKey" &&
          field !== "number" &&
          field !== "securityCode" &&
          field !== "key"
        ) {
          throw new VaultValidationError("Unknown secret field.");
        }
        const value = await revealVaultSecret(body.id, field as VaultSecretField);
        return NextResponse.json(
          { ok: true, value },
          { headers: NO_STORE },
        );
      }
      default:
        throw new VaultValidationError("Unknown vault action.");
    }
  } catch (error) {
    return errorResponse(error);
  }
}
