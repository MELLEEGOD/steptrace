import type { DeviceTier } from '../types/steptrace';

export async function resizeImage(source: Blob | HTMLVideoElement, tier: DeviceTier): Promise<Blob> {
  const bitmap = source instanceof Blob ? await createImageBitmap(source) : null;
  try {
    const width = bitmap?.width ?? (source as HTMLVideoElement).videoWidth;
    const height = bitmap?.height ?? (source as HTMLVideoElement).videoHeight;
    if (!width || !height) throw new Error('No image frame is available.');
    const scale = Math.min(1, (tier === 'high' ? 1280 : 768) / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Image processing is unavailable.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap ?? source as HTMLVideoElement, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      result => result ? resolve(result) : reject(new Error('Could not resize the image.')), 'image/jpeg', 0.92,
    ));
  } finally {
    bitmap?.close();
  }
}
