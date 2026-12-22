import {
  ALLOWED_IMAGE_MIME_TYPES,
  AllowedImageMimeType,
  hasExifOrXmpMetadata,
  MAX_RAW_IMAGE_BYTES,
  validateImageHeader,
} from './reportLogic';

export type PreparedImageResult =
  | {
      ok: true;
      dataUrl: string;
      mimeType: 'image/jpeg' | 'image/webp';
      width: number;
      height: number;
      byteSize: number;
      metadataStripped: boolean;
    }
  | {
      ok: false;
      error: string;
    };

const MAX_IMAGE_DIMENSION = 1280;
const INITIAL_QUALITY = 0.78;
const FALLBACK_QUALITY = 0.62;
const TARGET_MAX_ENCODED_BYTES = 450 * 1024;

interface DecodedImageSource {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

async function decodeImageSafely(
  bytes: Uint8Array,
  mimeType: AllowedImageMimeType
): Promise<DecodedImageSource> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mimeType });

  if (typeof globalThis.createImageBitmap === 'function') {
    const bitmap = await globalThis.createImageBitmap(blob);
    if (bitmap.width <= 0 || bitmap.height <= 0) {
      bitmap.close();
      throw new Error('Image has invalid dimensions.');
    }
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    };
  }

  const objectUrl = URL.createObjectURL(blob);
  return new Promise<DecodedImageSource>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Image has invalid dimensions.'));
        return;
      }
      resolve({
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Browser could not decode image content.'));
    };
    img.src = objectUrl;
  });
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const base64 = dataUrl.slice(commaIdx + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx === -1 ? dataUrl : dataUrl.slice(commaIdx + 1);
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function computeTargetDimensions(width: number, height: number): { width: number; height: number } {
  const largest = Math.max(width, height);
  if (largest <= MAX_IMAGE_DIMENSION) {
    return { width, height };
  }
  const scale = MAX_IMAGE_DIMENSION / largest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export async function prepareReportImage(file: File): Promise<PreparedImageResult> {
  if (!file) {
    return { ok: false, error: 'No image file was selected.' };
  }

  const lowerName = file.name.toLowerCase();
  if (file.type === 'image/svg+xml' || lowerName.endsWith('.svg') || lowerName.endsWith('.svgz')) {
    return {
      ok: false,
      error: 'SVG files are not supported. Please upload a JPG, PNG, or WebP photograph.',
    };
  }

  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type as AllowedImageMimeType)) {
    return {
      ok: false,
      error: 'Unsupported image format. Please choose a JPG, PNG, or WebP photograph.',
    };
  }

  if (file.size === 0) {
    return {
      ok: false,
      error: 'That file appears to be empty. Please choose a valid photograph.',
    };
  }

  if (file.size > MAX_RAW_IMAGE_BYTES) {
    return {
      ok: false,
      error: 'That file is larger than 5 MB. Please select a smaller photograph.',
    };
  }

  let bytes: Uint8Array;
  try {
    const buffer = await file.arrayBuffer();
    bytes = new Uint8Array(buffer);
  } catch {
    return {
      ok: false,
      error: 'We could not read that image file. Please try another photograph.',
    };
  }

  const headerCheck = validateImageHeader(bytes, file.type);
  if (!headerCheck.valid || !headerCheck.detectedMimeType) {
    return {
      ok: false,
      error:
        headerCheck.error ??
        'This file does not appear to be a valid JPG, PNG, or WebP image.',
    };
  }

  let decoded: DecodedImageSource | null = null;
  try {
    decoded = await decodeImageSafely(bytes, headerCheck.detectedMimeType);
  } catch {
    return {
      ok: false,
      error:
        'This image appears corrupted or unreadable. Please choose another JPG, PNG, or WebP photograph.',
    };
  }

  try {
    const target = computeTargetDimensions(decoded.width, decoded.height);
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        ok: false,
        error: 'Your browser could not process this image for storage. Please try again.',
      };
    }

    // Fill with white before drawing JPEG so transparent PNG/WebP areas stay clean.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.drawImage(decoded.source, 0, 0, target.width, target.height);

    let outputMime: 'image/jpeg' | 'image/webp' = 'image/jpeg';
    let dataUrl = canvas.toDataURL(outputMime, INITIAL_QUALITY);

    if (!dataUrl.startsWith('data:image/jpeg')) {
      outputMime = 'image/webp';
      dataUrl = canvas.toDataURL(outputMime, INITIAL_QUALITY);
    }

    if (!dataUrl.startsWith('data:image/jpeg') && !dataUrl.startsWith('data:image/webp')) {
      return {
        ok: false,
        error: 'Could not re-encode this image safely. Please choose a different photograph.',
      };
    }

    let byteSize = estimateDataUrlBytes(dataUrl);
    if (byteSize > TARGET_MAX_ENCODED_BYTES) {
      const tighter = canvas.toDataURL(outputMime, FALLBACK_QUALITY);
      const tighterSize = estimateDataUrlBytes(tighter);
      if (tighterSize > 0 && tighterSize < byteSize) {
        dataUrl = tighter;
        byteSize = tighterSize;
      }
    }

    const encodedBytes = dataUrlToBytes(dataUrl);
    const metadataStripped = !hasExifOrXmpMetadata(encodedBytes);

    return {
      ok: true,
      dataUrl,
      mimeType: outputMime,
      width: target.width,
      height: target.height,
      byteSize,
      metadataStripped,
    };
  } catch {
    return {
      ok: false,
      error: 'Unable to optimize this photograph in your browser. Please try a different image.',
    };
  } finally {
    decoded.cleanup();
  }
}
