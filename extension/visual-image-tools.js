// AURÉVA inherited core — explicit, user-invoked Gemini visual analysis helpers.
(() => {
  'use strict';
  const MAX_IMAGE_BYTES = 2.5 * 1024 * 1024;
  const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

  function isSafePublicImageUrl(raw) {
    try {
      const url = new URL(String(raw || ''));
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return false;
      const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
      if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return false;
      if (host === '::1' || host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) return false;
      const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
      if (match) {
        const octets = match.slice(1).map(Number);
        if (octets.some(x => x > 255)) return false;
        const [a,b] = octets;
        if (a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return false;
      }
      return true;
    } catch { return false; }
  }

  async function readImageResponse(response) {
    if (!response?.ok) throw new Error(`The image could not be downloaded (HTTP ${response?.status || 'unknown'}).`);
    if (!isSafePublicImageUrl(response.url)) throw new Error('The image redirected to a private or unsupported address.');
    const mimeType = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_MIME.has(mimeType)) throw new Error('Gemini visual analysis supports JPEG, PNG and WebP images only.');
    const declared = Number(response.headers.get('content-length') || 0);
    if (declared > MAX_IMAGE_BYTES) throw new Error('This image is too large. Choose an image smaller than 2.5 MB.');
    if (!response.body?.getReader) {
      const buffer = await response.arrayBuffer();
      if (buffer.byteLength > MAX_IMAGE_BYTES) throw new Error('This image is too large. Choose an image smaller than 2.5 MB.');
      return { mimeType, buffer };
    }
    const reader = response.body.getReader();
    const parts = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_IMAGE_BYTES) {
          await reader.cancel();
          throw new Error('This image is too large. Choose an image smaller than 2.5 MB.');
        }
        parts.push(value);
      }
    } finally { try { reader.releaseLock(); } catch {} }
    const buffer = new Uint8Array(total);
    let offset = 0;
    for (const part of parts) { buffer.set(part, offset); offset += part.byteLength; }
    return { mimeType, buffer: buffer.buffer };
  }


  async function sanitizeAndDownscale(arrayBuffer, mimeType) {
    if (!ALLOWED_MIME.has(mimeType)) throw new Error('Unsupported image format.');
    if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas !== 'function') {
      throw new Error('This Chrome version cannot safely remove image metadata. Update Chrome before sending this image.');
    }
    const source = await createImageBitmap(new Blob([arrayBuffer], { type: mimeType }));
    try {
      const maxDimension = 1600;
      const scale = Math.min(1, maxDimension / Math.max(source.width, source.height));
      const width = Math.max(1, Math.round(source.width * scale));
      const height = Math.max(1, Math.round(source.height * scale));
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d', { alpha: true });
      if (!context) throw new Error('The image could not be prepared safely.');
      context.drawImage(source, 0, 0, width, height);
      // Re-encoding creates a fresh image and drops EXIF/XMP/IPTC metadata, including GPS fields.
      let blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.86 });
      if (blob.type !== 'image/webp') throw new Error('Chrome could not create a metadata-stripped image.');
      if (blob.size > MAX_IMAGE_BYTES) blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.72 });
      if (blob.size > MAX_IMAGE_BYTES) throw new Error('This image remains too large after safe resizing.');
      return { mimeType: 'image/webp', buffer: await blob.arrayBuffer(), width, height };
    } finally {
      source.close?.();
    }
  }

  function toBase64(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
    }
    return btoa(binary);
  }

  globalThis.AurevaVisualTools = Object.freeze({ MAX_IMAGE_BYTES, ALLOWED_MIME, isSafePublicImageUrl, readImageResponse, sanitizeAndDownscale, toBase64 });
})();
