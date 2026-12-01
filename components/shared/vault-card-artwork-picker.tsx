"use client";

import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CARD_ARTWORK_JPEG_PREFIX, CARD_ARTWORK_MAX_BYTES } from "@/lib/vault/card-artwork";

const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
const MAX_EDGE = 960;

async function prepareArtwork(file: File): Promise<string> {
  if (!ACCEPTED_TYPES.includes(file.type) || file.size > MAX_SOURCE_BYTES) {
    throw new Error("Choose a PNG, JPG or WebP file up to 10 MB.");
  }

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();

    const canvas = document.createElement("canvas");
    const scale = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Could not prepare the card artwork.");

    // Re-encode the pixels instead of saving the original file or its metadata.
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.88, 0.7, 0.5]) {
      const preview = canvas.toDataURL("image/jpeg", quality);
      if (!preview.startsWith(CARD_ARTWORK_JPEG_PREFIX)) break;
      const base64 = preview.slice(CARD_ARTWORK_JPEG_PREFIX.length);
      if (atob(base64).length <= CARD_ARTWORK_MAX_BYTES) return base64;
    }
    throw new Error("Could not resize the artwork. Try a smaller image.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function VaultCardArtworkPicker({
  src,
  disabled,
  onChange,
  onBusyChange,
}: {
  src: string | null;
  disabled: boolean;
  onChange: (artwork: string | null) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const inputId = useId();
  const mounted = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const select = async (file: File) => {
    setBusy(true);
    onBusyChange(true);
    setError(null);
    try {
      const artwork = await prepareArtwork(file);
      if (mounted.current) onChange(artwork);
    } catch (error) {
      if (mounted.current) {
        setError(error instanceof Error && !(error instanceof DOMException)
          ? error.message
          : "Could not open the image. Try another file.");
      }
    } finally {
      if (mounted.current) {
        setBusy(false);
        onBusyChange(false);
      }
    }
  };

  return (
    <div className="col-span-2 flex items-center gap-3 rounded-xl border border-border/60 bg-muted/10 p-3">
      {src && (
        <img
          src={src}
          alt="Card artwork preview"
          className="aspect-[1.586/1] w-20 shrink-0 rounded-md bg-neutral-950 object-contain sm:w-28"
        />
      )}
      <div className="min-w-0 flex-1 space-y-1.5">
        <Label htmlFor={inputId} className="text-xs font-semibold">Card artwork</Label>
        <Input
          id={inputId}
          type="file"
          accept={ACCEPTED_TYPES.join(",")}
          aria-describedby={`${inputId}-hint`}
          disabled={disabled || busy}
          className="h-9 rounded-xl text-xs file:me-2"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void select(file);
          }}
        />
        <p id={`${inputId}-hint`} className="text-[11px] text-muted-foreground">
          {busy ? "Preparing image…" : "Use issuer artwork or a photo with the card details covered. Stays on this device."}
        </p>
        {src && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={disabled || busy}
            onClick={() => { setError(null); onChange(null); }}
          >
            Remove artwork
          </Button>
        )}
        {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      </div>
    </div>
  );
}
