import type { ImageAttachment } from '../llm/types';

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * Fetches a Reddit post image from the background service worker and downscales
 * it via OffscreenCanvas so the longest edge is <= maxDimension (default 768px).
 * Returns null gracefully if fetch or decode fails.
 */
export async function fetchAndDownscaleImage(
  url: string,
  maxDimension = 768,
  signal?: AbortSignal,
): Promise<ImageAttachment | null> {
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith('image/')) return null;

    if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') {
      const buf = await blob.arrayBuffer();
      return { mimeType: blob.type || 'image/jpeg', base64: arrayBufferToBase64(buf) };
    }

    const bitmap = await createImageBitmap(blob);
    try {
      const longest = Math.max(bitmap.width, bitmap.height);
      const scale = longest > maxDimension ? maxDimension / longest : 1;
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));

      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(bitmap, 0, 0, width, height);

      const outBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.75 });
      const buf = await outBlob.arrayBuffer();
      return { mimeType: 'image/jpeg', base64: arrayBufferToBase64(buf) };
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
}
