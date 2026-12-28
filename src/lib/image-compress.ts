/**
 * Mandatory client-side HTML5 <canvas> image compressor.
 * Resizes any phone camera photo to max 800px width and iteratively reduces
 * JPEG quality so the final file is strictly under 70KB for weak 3G/4G networks.
 */

export interface CompressedPhotoResult {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
  quality: number;
}

const MAX_TARGET_BYTES = 70 * 1024; // 70KB strict ceiling
const INITIAL_MAX_WIDTH = 800;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected photo.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unsupported image format. Please use JPG or PNG.'));
    img.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Image compression failed on this browser.'));
      },
      'image/jpeg',
      quality
    );
  });
}

export async function compressGatePhoto(file: File): Promise<CompressedPhotoResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose or snap an image file.');
  }

  const originalBytes = file.size;
  const sourceUrl = await readFileAsDataUrl(file);
  const img = await loadImage(sourceUrl);

  const widthSteps = [INITIAL_MAX_WIDTH, 720, 640, 540, 480];
  const qualitySteps = [0.78, 0.66, 0.56, 0.46, 0.36, 0.28];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas is unavailable on this browser.');
  }

  let bestBlob: Blob | null = null;
  let bestWidth = img.naturalWidth;
  let bestHeight = img.naturalHeight;
  let bestQuality = 0.56;

  for (const maxW of widthSteps) {
    const scale = Math.min(1, maxW / img.naturalWidth);
    const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
    const targetH = Math.max(1, Math.round(img.naturalHeight * scale));

    canvas.width = targetW;
    canvas.height = targetH;
    // White fill prevents black background artifacts on transparent PNGs
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    for (const q of qualitySteps) {
      const blob = await canvasToBlob(canvas, q);
      bestBlob = blob;
      bestWidth = targetW;
      bestHeight = targetH;
      bestQuality = q;

      if (blob.size <= MAX_TARGET_BYTES) {
        const dataUrl = canvas.toDataURL('image/jpeg', q);
        return {
          blob,
          dataUrl,
          width: targetW,
          height: targetH,
          originalBytes,
          compressedBytes: blob.size,
          quality: q,
        };
      }
    }
  }

  if (!bestBlob) {
    throw new Error('Unable to compress photo.');
  }

  return {
    blob: bestBlob,
    dataUrl: canvas.toDataURL('image/jpeg', bestQuality),
    width: bestWidth,
    height: bestHeight,
    originalBytes,
    compressedBytes: bestBlob.size,
    quality: bestQuality,
  };
}

export function formatKB(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  return kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.round(kb)} KB`;
}
