export type FilmFilterId = 'clean' | 'warm' | 'bw' | 'grain'

export const FILM_FILTER_OPTIONS: { id: FilmFilterId; label: string }[] = [
  { id: 'clean', label: 'Clean' },
  { id: 'warm', label: 'Warm Retro' },
  { id: 'bw', label: 'B&W Film' },
  { id: 'grain', label: 'Soft Grain' },
]

export function filmFilterCss(filter: FilmFilterId): string {
  switch (filter) {
    case 'warm':
      return 'sepia(0.24) saturate(1.18) contrast(1.07) brightness(1.04)'
    case 'bw':
      return 'grayscale(1) contrast(1.14) brightness(1.03)'
    case 'grain':
      return 'sepia(0.1) contrast(1.1) saturate(0.92) brightness(1.02)'
    default:
      return 'none'
  }
}

export function coverCropRect(
  srcW: number,
  srcH: number,
  destAspect: number,
): { sx: number; sy: number; sw: number; sh: number } {
  if (srcW < 1 || srcH < 1) {
    return { sx: 0, sy: 0, sw: Math.max(1, srcW), sh: Math.max(1, srcH) }
  }
  const srcAspect = srcW / srcH
  if (srcAspect > destAspect) {
    const sh = srcH
    const sw = srcH * destAspect
    return { sx: (srcW - sw) / 2, sy: 0, sw, sh }
  }
  const sw = srcW
  const sh = srcW / destAspect
  return { sx: 0, sy: (srcH - sh) / 2, sw, sh }
}

export function drawImageWithFilter(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  filter: FilmFilterId,
) {
  const previous = ctx.filter
  ctx.filter = filmFilterCss(filter)
  ctx.drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh)
  ctx.filter = previous
  if (filter === 'grain' || filter === 'warm') {
    addCanvasGrain(ctx, dx, dy, dw, dh, filter === 'grain' ? 0.14 : 0.07)
  }
}

export function drawImageCoverWithFilter(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource & { width?: number; height?: number },
  naturalWidth: number,
  naturalHeight: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  filter: FilmFilterId,
  destAspect: number,
) {
  const { sx, sy, sw, sh } = coverCropRect(naturalWidth, naturalHeight, destAspect)
  drawImageWithFilter(ctx, source, sx, sy, sw, sh, dx, dy, dw, dh, filter)
}

export function addCanvasGrain(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  strength = 0.1,
) {
  if (width <= 0 || height <= 0) return
  const imageData = ctx.getImageData(x, y, width, height)
  const data = imageData.data
  const amp = strength * 255
  for (let i = 0; i < data.length; i += 4) {
    const noise = (Math.random() - 0.5) * amp
    data[i] = clampByte(data[i] + noise)
    data[i + 1] = clampByte(data[i + 1] + noise)
    data[i + 2] = clampByte(data[i + 2] + noise)
  }
  ctx.putImageData(imageData, x, y)
}

function clampByte(value: number) {
  return Math.max(0, Math.min(255, value))
}