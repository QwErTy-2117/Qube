"use client";

/**
 * Shared browser screencast frame decoding (extracted from BrowserPanel so
 * the dock preview and the expanded agent-browser view render the exact
 * same live stream).
 */

import type { PageViewport } from "@/lib/browser/view-coords";

/** base64 JPEG (CDP screencast) → bytes for createImageBitmap. */
function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> | null {
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Decode one screencast JPEG and paint it on the canvas. Off-main-thread
 * decode via createImageBitmap (OpenBot's approach). The canvas keeps the
 * bitmap's own pixel size and is CSS-fitted with object-fit, so the
 * contain-fit mapping in view-coords stays exact.
 */
export async function drawFrameToCanvas(canvas: HTMLCanvasElement | null, jpg: string): Promise<void> {
  if (!canvas) return;
  const bytes = base64ToBytes(jpg);
  if (!bytes) return;
  const blob = new Blob([bytes], { type: "image/jpeg" });
  let bitmap: ImageBitmap | HTMLImageElement;
  if (typeof createImageBitmap === "function") {
    bitmap = await createImageBitmap(blob);
  } else {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      bitmap = img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  try {
    const width = bitmap instanceof HTMLImageElement ? bitmap.naturalWidth : bitmap.width;
    const height = bitmap instanceof HTMLImageElement ? bitmap.naturalHeight : bitmap.height;
    if (width > 0 && height > 0 && (canvas.width !== width || canvas.height !== height)) {
      canvas.width = width;
      canvas.height = height;
    }
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
  } finally {
    if (typeof ImageBitmap !== "undefined" && bitmap instanceof ImageBitmap) bitmap.close();
  }
}

export type { PageViewport };
