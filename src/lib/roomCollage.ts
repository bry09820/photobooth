import { type FilmFilterId, drawImageWithFilter, filmFilterCss } from '@/lib/filmFilters'

export type RoomShotFrames = Record<string, string>

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    if (!url.startsWith('data:') && !url.startsWith('blob:')) img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('load failed'))
    img.src = url
  })
}

/** Mini-collage of all room participants for one shot slot. */
export async function compositeRoomShotCollage(
  framesByUser: RoomShotFrames,
  filter: FilmFilterId = 'clean',
  aspect = 1.5,
): Promise<string> {
  const urls = Object.values(framesByUser).filter(Boolean)
  if (!urls.length) return ''

  const count = urls.length
  const cols = count <= 1 ? 1 : count <= 2 ? 2 : count <= 4 ? 2 : 2
  const rows = Math.ceil(count / cols)

  const cellW = 240
  const cellH = Math.round(cellW / aspect)
  const gap = 4
  const width = cols * cellW + (cols - 1) * gap
  const height = rows * cellH + (rows - 1) * gap

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return urls[0] ?? ''

  ctx.fillStyle = '#1a181c'
  ctx.fillRect(0, 0, width, height)

  const images = await Promise.all(
    urls.map(url =>
      loadImage(url).catch(() => null),
    ),
  )

  images.forEach((img, index) => {
    if (!img) return
    const col = index % cols
    const row = Math.floor(index / cols)
    const x = col * (cellW + gap)
    const y = row * (cellH + gap)
    drawImageWithFilter(ctx, img, 0, 0, img.naturalWidth, img.naturalHeight, x, y, cellW, cellH, filter)
  })

  ctx.strokeStyle = '#30252b44'
  ctx.lineWidth = 1
  for (let c = 1; c < cols; c++) {
    const x = c * cellW + (c - 0.5) * gap
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
    ctx.stroke()
  }

  return canvas.toDataURL('image/jpeg', 0.9)
}

/** Lightweight thumbnail for live-room broadcast fallback (~160px wide). */
export function captureVideoThumbnail(
  video: HTMLVideoElement,
  maxWidth = 160,
  quality = 0.45,
  aspect = 1.5,
): string {
  const vw = video.videoWidth
  const vh = video.videoHeight
  if (!vw || !vh) return ''

  let sw: number
  let sh: number
  if (vw / vh > aspect) {
    sh = vh
    sw = vh * aspect
  } else {
    sw = vw
    sh = vw / aspect
  }
  const sx = (vw - sw) / 2
  const sy = (vh - sh) / 2
  const outW = maxWidth
  const outH = Math.round(outW / aspect)
  const canvas = document.createElement('canvas')
  canvas.width = outW
  canvas.height = outH
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  try {
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH)
  } catch {
    return ''
  }
  return canvas.toDataURL('image/jpeg', quality)
}

export function compressDataUrlJpeg(dataUrl: string, maxWidth: number, quality: number): Promise<string> {
  return new Promise(resolve => {
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(1, maxWidth / Math.max(img.naturalWidth, 1))
      const w = Math.max(1, Math.round(img.naturalWidth * scale))
      const h = Math.max(1, Math.round(img.naturalHeight * scale))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        resolve(dataUrl)
        return
      }
      ctx.filter = filmFilterCss('clean')
      ctx.drawImage(img, 0, 0, w, h)
      resolve(canvas.toDataURL('image/jpeg', quality))
    }
    img.onerror = () => resolve(dataUrl)
    img.src = dataUrl
  })
}