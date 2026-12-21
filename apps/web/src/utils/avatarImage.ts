const MAX_RAW_FILE_BYTES = 10 * 1024 * 1024; // 10 MB before client resize
const TARGET_SIZE_PX = 128;
const MAX_DATA_URL_CHARS = 28_000;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('读取图片失败'));
    };
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.readAsDataURL(file);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('无法解析该图片文件，请更换 JPG / PNG / WebP 图片'));
    img.src = src;
  });
}

/**
 * Validates, center-crops to 1:1, resizes to 128x128, and compresses an uploaded image
 * into a compact WebP/JPEG data URL (<= 28 KB) suitable for both HTTP persistence and P2P sync.
 */
export async function processAvatarFile(file: File): Promise<string> {
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('请选择图片文件（支持 JPG / PNG / WebP / GIF）');
  }
  if (file.type === 'image/svg+xml') {
    throw new Error('出于安全限制，暂不支持 SVG 文件，请上传 JPG / PNG / WebP 图片');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('原始图片不能超过 10 MB');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadHtmlImage(rawDataUrl);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (srcW < 1 || srcH < 1) {
    throw new Error('图片尺寸无效');
  }

  const side = Math.min(srcW, srcH);
  const sx = Math.floor((srcW - side) / 2);
  const sy = Math.floor((srcH - side) / 2);

  const canvas = document.createElement('canvas');
  canvas.width = TARGET_SIZE_PX;
  canvas.height = TARGET_SIZE_PX;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('当前浏览器不支持 Canvas 图片处理');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, TARGET_SIZE_PX, TARGET_SIZE_PX);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, TARGET_SIZE_PX, TARGET_SIZE_PX);

  const formats: Array<{ mime: 'image/webp' | 'image/jpeg'; qualities: number[] }> = [
    { mime: 'image/webp', qualities: [0.84, 0.72, 0.58, 0.45] },
    { mime: 'image/jpeg', qualities: [0.82, 0.68, 0.54, 0.4] },
  ];

  for (const fmt of formats) {
    for (const q of fmt.qualities) {
      const out = canvas.toDataURL(fmt.mime, q);
      if (out.startsWith(`data:${fmt.mime};base64,`) && out.length <= MAX_DATA_URL_CHARS) {
        return out;
      }
    }
  }

  // Last-resort smaller 96x96 JPEG to guarantee size budget
  const smallCanvas = document.createElement('canvas');
  smallCanvas.width = 96;
  smallCanvas.height = 96;
  const smallCtx = smallCanvas.getContext('2d');
  if (smallCtx) {
    smallCtx.imageSmoothingEnabled = true;
    smallCtx.imageSmoothingQuality = 'high';
    smallCtx.drawImage(canvas, 0, 0, 96, 96);
    const out = smallCanvas.toDataURL('image/jpeg', 0.65);
    if (out.startsWith('data:image/jpeg;base64,') && out.length <= MAX_DATA_URL_CHARS) {
      return out;
    }
  }

  throw new Error('图片压缩后仍过大，请换一张简洁些的图片');
}
