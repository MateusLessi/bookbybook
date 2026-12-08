import { sniffImage } from '../../domain/image';

const MAX_SIDE = 800;

/**
 * Re-encodes a cover chosen by the user: at most 800 px per side, JPEG.
 * Re-encoding also drops EXIF metadata (e.g. GPS location of a photo).
 * If the browser cannot decode it, the original goes through unchanged and
 * the use case decides (it accepts only JPEG/PNG/WebP by content).
 */
export async function prepareCover(file: Blob): Promise<Blob> {
  const type = sniffImage(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
  if (!type) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const out = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', 0.85);
    });
    return out && out.size > 0 ? out : file;
  } catch {
    return file;
  }
}
