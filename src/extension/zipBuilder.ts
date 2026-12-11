import JSZip from 'jszip';
import { buildExtensionFiles, ExtensionConfig } from './extensionFiles';

// Generates crisp PNG icons via HTML5 Canvas so Chrome loads unpacked extension cleanly
async function renderIconPngBlob(size: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  const r = Math.round(size * 0.2);
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.lineTo(size - r, 0);
  ctx.quadraticCurveTo(size, 0, size, r);
  ctx.lineTo(size, size - r);
  ctx.quadraticCurveTo(size, size, size - r, size);
  ctx.lineTo(r, size);
  ctx.quadraticCurveTo(0, size, 0, size - r);
  ctx.lineTo(0, r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.closePath();
  ctx.fill();

  // Subtle emerald border
  ctx.strokeStyle = '#10B981';
  ctx.lineWidth = Math.max(1, size * 0.06);
  ctx.stroke();

  // Diagonal tactical arrow inside icon
  ctx.strokeStyle = '#10B981';
  ctx.lineWidth = Math.max(2, size * 0.12);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(size * 0.28, size * 0.72);
  ctx.lineTo(size * 0.68, size * 0.32);
  ctx.stroke();

  // Arrow head
  ctx.fillStyle = '#10B981';
  ctx.beginPath();
  ctx.moveTo(size * 0.74, size * 0.26);
  ctx.lineTo(size * 0.48, size * 0.30);
  ctx.lineTo(size * 0.70, size * 0.52);
  ctx.closePath();
  ctx.fill();

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode icon PNG'));
    }, 'image/png');
  });
}

export async function downloadExtensionZip(config: ExtensionConfig): Promise<void> {
  const zip = new JSZip();
  const files = buildExtensionFiles(config);

  for (const file of files) {
    zip.file(file.path, file.content);
  }

  const iconSizes = [16, 48, 128];
  for (const sz of iconSizes) {
    const blob = await renderIconPngBlob(sz);
    zip.file(`icons/icon${sz}.png`, blob);
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(zipBlob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'chesspilot-extension.zip';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
