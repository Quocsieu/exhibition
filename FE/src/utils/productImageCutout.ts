/**
 * Client-side AI product background removal + bottom-edge trim helper.
 * Uses lazy dynamic import of @imgly/background-removal so the main 3D exhibition bundle stays lightweight.
 */

export interface ProductCutoutProgress {
  stage: 'loading_model' | 'removing' | 'trimming';
  percent: number;
}

/**
 * Finds the visible alpha bounding box of a PNG blob and renders it centered & flush to the bottom
 * of a clean square transparent PNG canvas so the product sits directly on the 3D booth table.
 */
async function trimBottomAndFitSquare(blob: Blob, targetSize = 512): Promise<string> {
  const bitmap = await createImageBitmap(blob);
  const srcW = bitmap.width;
  const srcH = bitmap.height;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const sCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!sCtx) {
    bitmap.close();
    throw new Error('Không thể khởi tạo canvas xử lý ảnh.');
  }
  sCtx.drawImage(bitmap, 0, 0);
  bitmap.close();

  const imgData = sCtx.getImageData(0, 0, srcW, srcH).data;
  const alphaThreshold = 24;
  let minX = srcW;
  let minY = srcH;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < srcH; y++) {
    const rowOffset = y * srcW * 4;
    for (let x = 0; x < srcW; x++) {
      if (imgData[rowOffset + x * 4 + 3] > alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = targetSize;
  outCanvas.height = targetSize;
  const oCtx = outCanvas.getContext('2d');
  if (!oCtx) {
    throw new Error('Không thể khởi tạo canvas xuất ảnh.');
  }
  oCtx.clearRect(0, 0, targetSize, targetSize);

  if (maxX < minX || maxY < minY) {
    // Fallback if image was completely transparent
    oCtx.drawImage(srcCanvas, 0, 0, targetSize, targetSize);
    return outCanvas.toDataURL('image/png');
  }

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const sidePad = Math.round(targetSize * 0.06);
  const bottomPad = Math.round(targetSize * 0.015);
  const maxDrawW = targetSize - sidePad * 2;
  const maxDrawH = targetSize - sidePad - bottomPad;
  const scale = Math.min(maxDrawW / cropW, maxDrawH / cropH);
  const drawW = Math.round(cropW * scale);
  const drawH = Math.round(cropH * scale);
  const destX = Math.round((targetSize - drawW) / 2);
  // Flush to bottom edge (tiny bottomPad) so the product stands directly on the red table
  const destY = targetSize - bottomPad - drawH;

  oCtx.imageSmoothingEnabled = true;
  oCtx.imageSmoothingQuality = 'high';
  oCtx.drawImage(srcCanvas, minX, minY, cropW, cropH, destX, destY, drawW, drawH);

  return outCanvas.toDataURL('image/png');
}

/**
 * Quickly samples corner pixels to check whether an image is already a transparent cutout PNG
 * so bulk background-removal can skip already-processed products.
 */
export async function isImageAlreadyTransparent(imageUrl: string): Promise<boolean> {
  try {
    const resp = await fetch(imageUrl, { mode: 'cors' });
    if (!resp.ok) return false;
    const blob = await resp.blob();
    if (!blob.type.includes('png') && !blob.type.includes('webp')) return false;
    const bitmap = await createImageBitmap(blob);
    const sample = 24;
    const c = document.createElement('canvas');
    c.width = sample;
    c.height = sample;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      bitmap.close();
      return false;
    }
    ctx.drawImage(bitmap, 0, 0, sample, sample);
    bitmap.close();
    const coords = [
      [1, 1],
      [sample - 2, 1],
      [1, sample - 2],
      [sample - 2, sample - 2],
    ];
    let transparentCount = 0;
    for (const [x, y] of coords) {
      const data = ctx.getImageData(x, y, 1, 1).data;
      if (data[3] < 200) transparentCount++;
    }
    return transparentCount >= 2;
  } catch {
    return false;
  }
}

/**
 * Fetches an image URL (with CORS), removes its background locally via @imgly/background-removal,
 * trims transparent padding so its base touches the bottom edge, and returns a PNG data URL.
 */
export async function removeProductImageBackground(
  imageUrl: string,
  onProgress?: (p: ProductCutoutProgress) => void
): Promise<string> {
  onProgress?.({ stage: 'loading_model', percent: 5 });

  // Fetch as blob first to avoid tainted canvas errors and support relative /api/v28/product-images/* URLs
  const resp = await fetch(imageUrl, { mode: 'cors' });
  if (!resp.ok) {
    throw new Error(`Không tải được ảnh gốc (HTTP ${resp.status}).`);
  }
  const sourceBlob = await resp.blob();

  const { removeBackground } = await import('@imgly/background-removal');

  onProgress?.({ stage: 'removing', percent: 25 });
  const cutoutBlob = await removeBackground(sourceBlob, {
    output: { format: 'image/png', quality: 0.92 },
    progress: (key: string, current: number, total: number) => {
      if (!onProgress || total <= 0) return;
      const ratio = Math.min(1, Math.max(0, current / total));
      if (key.includes('fetch')) {
        onProgress({ stage: 'loading_model', percent: Math.round(5 + ratio * 40) });
      } else {
        onProgress({ stage: 'removing', percent: Math.round(45 + ratio * 40) });
      }
    },
  });

  onProgress?.({ stage: 'trimming', percent: 90 });
  const pngDataUrl = await trimBottomAndFitSquare(cutoutBlob, 512);
  onProgress?.({ stage: 'trimming', percent: 100 });
  return pngDataUrl;
}
