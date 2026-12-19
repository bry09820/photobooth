import {
  type FilmFilterId,
  addCanvasGrain,
  drawImageCoverWithFilter,
  filmFilterCss,
} from '@/lib/filmFilters'

export const STRIP_PHOTO_ASPECT = 1.5
export const STRIP_EXPORT_SCALE = 2

export type BoothPhoto = { url: string; alt: string }

export type PhotoboothLayout = 'strip' | 'collage'

export type PhotoboothTemplate = {
  id: string
  name: string
  layout: PhotoboothLayout
  shotCount: 3 | 4
  stripBg: string
  borderColor: string
  textColor: string
  accentColor: string
  defaultCaption: string
  grainOpacity: number
}

export const PHOTOBOOTH_TEMPLATES: PhotoboothTemplate[] = [
  {
    id: 'pastel-retro',
    name: 'Pastel Retro',
    layout: 'strip',
    shotCount: 3,
    stripBg: '#fff3df',
    borderColor: '#30252b',
    textColor: '#30252b',
    accentColor: '#94415a',
    defaultCaption: 'little things, big love',
    grainOpacity: 0.24,
  },
  {
    id: 'monochrome',
    name: 'Monochrome',
    layout: 'strip',
    shotCount: 3,
    stripBg: '#ffffff',
    borderColor: '#1a1a1a',
    textColor: '#1a1a1a',
    accentColor: '#4a4a4a',
    defaultCaption: 'captured moments',
    grainOpacity: 0.08,
  },
  {
    id: 'black-gold',
    name: 'Black & Gold',
    layout: 'strip',
    shotCount: 3,
    stripBg: '#1c1b1f',
    borderColor: '#c9a227',
    textColor: '#f5e6b8',
    accentColor: '#d4af37',
    defaultCaption: 'golden hour',
    grainOpacity: 0.14,
  },
  {
    id: 'holiday-red',
    name: 'Holiday Red',
    layout: 'strip',
    shotCount: 3,
    stripBg: '#fff8ef',
    borderColor: '#7a1228',
    textColor: '#3d1218',
    accentColor: '#9e1b32',
    defaultCaption: 'season’s greetings',
    grainOpacity: 0.18,
  },
  {
    id: 'four-collage',
    name: '4-Shot Collage',
    layout: 'collage',
    shotCount: 4,
    stripBg: '#fff3df',
    borderColor: '#30252b',
    textColor: '#30252b',
    accentColor: '#94415a',
    defaultCaption: 'four little frames',
    grainOpacity: 0.2,
  },
]

export function getPhotoboothTemplate(id: string): PhotoboothTemplate {
  return PHOTOBOOTH_TEMPLATES.find(template => template.id === id) ?? PHOTOBOOTH_TEMPLATES[0]
}

export type CameraErrorInfo = { reason: string; hint: string }

const IN_APP_BROWSER_RE =
  /FBAN|FBAV|FB_IAB|MessengerForiOS|Instagram|Twitter|Snapchat|TikTok|musical_ly|BytedanceWebview|LinkedInApp|Line\/|MicroMessenger|WeChat/i

export type InAppBrowserKind = 'facebook' | 'instagram' | 'messenger' | 'tiktok' | 'other'

export function isInAppSocialBrowser(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  if (IN_APP_BROWSER_RE.test(ua)) return true
  if (/iPhone|iPad|iPod|Android/i.test(ua) && /; wv\)|WebView/i.test(ua)) return true
  return false
}

export function detectInAppBrowserKind(): InAppBrowserKind | null {
  if (!isInAppSocialBrowser()) return null
  const ua = navigator.userAgent
  if (/Messenger|FB_IAB/i.test(ua)) return 'messenger'
  if (/Instagram/i.test(ua)) return 'instagram'
  if (/TikTok|musical_ly|BytedanceWebview/i.test(ua)) return 'tiktok'
  if (/FBAN|FBAV|Facebook/i.test(ua)) return 'facebook'
  return 'other'
}

export function isLikelyIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false
  return (
    /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  )
}

export function inAppBrowserOpenHint(): string {
  return isLikelyIosDevice()
    ? 'Copy this link, then paste it into Safari to use your camera.'
    : 'Copy this link, then paste it into Chrome to use your camera.'
}

export function cameraErrorIsRetryable(error: unknown): boolean {
  if (error === 'no-device') return true
  if (error instanceof DOMException) {
    return (
      error.name === 'NotAllowedError' ||
      error.name === 'PermissionDeniedError' ||
      error.name === 'NotFoundError' ||
      error.name === 'NotReadableError' ||
      error.name === 'TrackStartError' ||
      error.name === 'OverconstrainedError'
    )
  }
  return false
}

export function cameraRetryLabel(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
      return 'Allow camera in settings, then tap Retry Camera.'
    }
    if (error.name === 'NotFoundError') return 'Plug in a camera or choose another device, then retry.'
    if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
      return 'Close other apps using the camera, then tap Retry Camera.'
    }
  }
  return 'Retry Camera'
}

export async function copyTextToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return
  }
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.left = '-9999px'
  document.body.append(textarea)
  textarea.select()
  document.execCommand('copy')
  textarea.remove()
}

const VIRTUAL_CAMERA_LABEL_RE = /droidcam|obs|virtual|snap\s*camera|mmhmm/i
const BUILT_IN_CAMERA_LABEL_RE = /integrated|built-?in|facetime|hd webcam|internal|laptop|ir camera|acer/i
const REAR_CAMERA_LABEL_RE = /back|rear|environment|wide|ultra/i

const FLEX_VIDEO_SIZE = {
  width: { ideal: 720, max: 1920 },
  height: { ideal: 720, max: 1920 },
} satisfies MediaTrackConstraints

export function isVirtualCameraLabel(label: string) {
  return VIRTUAL_CAMERA_LABEL_RE.test(label)
}

export function isVirtualCameraDevice(device: MediaDeviceInfo) {
  return isVirtualCameraLabel(device.label)
}

export function cleanVideoInputLabel(raw: string): string {
  return raw.replace(/\s*\([^)]*\)\s*$/, '').trim()
}

export function videoInputLabel(device: MediaDeviceInfo, index: number) {
  const trimmed = cleanVideoInputLabel(device.label.trim())
  return trimmed || `Camera ${index + 1}`
}

export type CameraFacingHint = 'front' | 'back' | 'unknown'

export function cameraFacingHint(device: MediaDeviceInfo): CameraFacingHint {
  const label = device.label
  if (REAR_CAMERA_LABEL_RE.test(label)) return 'back'
  if (/front|user|selfie|facetime/i.test(label)) return 'front'
  if (BUILT_IN_CAMERA_LABEL_RE.test(label)) return 'front'
  return 'unknown'
}

export function pickCameraForFacing(
  devices: MediaDeviceInfo[],
  facing: 'front' | 'back',
  currentDeviceId?: string,
): string | null {
  const physical = devices.filter(device => !isVirtualCameraDevice(device))
  if (!physical.length) return null

  const opposite = facing === 'front' ? 'back' : 'front'
  const ranked = physical.filter(device => device.deviceId !== currentDeviceId)
  const matchFacing = ranked.find(device => cameraFacingHint(device) === facing)
  if (matchFacing) return matchFacing.deviceId

  const fallback = ranked.find(device => cameraFacingHint(device) !== opposite)
  return fallback?.deviceId ?? ranked[0]?.deviceId ?? null
}

export async function listVideoInputs(): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return []
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices.filter(device => device.kind === 'videoinput')
}

export function pickPreferredVideoDeviceId(inputs: MediaDeviceInfo[]): string {
  if (!inputs.length) return ''

  const physical = inputs.filter(device => !isVirtualCameraDevice(device))
  if (!physical.length) return ''

  const labeled = physical.filter(device => device.label.trim())
  const pool = labeled.length ? labeled : physical
  const builtIn = pool.find(device => BUILT_IN_CAMERA_LABEL_RE.test(device.label))
  return (builtIn ?? pool[0]).deviceId
}

export function resolveCameraDeviceId(
  requestedId: string,
  inputs: MediaDeviceInfo[],
  userExplicitPick: boolean,
): string {
  const preferred = pickPreferredVideoDeviceId(inputs)
  if (!requestedId) return preferred

  const requested = inputs.find(device => device.deviceId === requestedId)
  if (!requested) return preferred || requestedId

  if (isVirtualCameraDevice(requested)) {
    if (userExplicitPick) return requestedId
    return preferred || ''
  }

  if (userExplicitPick) return requestedId
  return preferred || requestedId
}

export function cameraConstraintsForDevice(deviceId: string): MediaStreamConstraints {
  if (!deviceId) {
    return {
      video: { facingMode: { ideal: 'user' }, ...FLEX_VIDEO_SIZE },
      audio: false,
    }
  }
  return {
    video: {
      deviceId: { ideal: deviceId },
      ...FLEX_VIDEO_SIZE,
    },
    audio: false,
  }
}

export function hasUsableCameraDeviceId(deviceId: string | undefined | null): deviceId is string {
  return Boolean(deviceId?.trim())
}

/** Resolve a camera id for getUserMedia without failing when labels/ids are not enumerated yet. */
export function prepareCameraDeviceId(
  requestedId: string,
  inputs: MediaDeviceInfo[],
  userExplicitPick: boolean,
): string {
  const resolved = resolveCameraDeviceId(requestedId, inputs, userExplicitPick)
  if (!hasUsableCameraDeviceId(resolved)) return ''

  const device = inputs.find(entry => entry.deviceId === resolved)
  if (!device) {
    const preferred = pickPreferredVideoDeviceId(inputs)
    return hasUsableCameraDeviceId(preferred) ? preferred : ''
  }

  if (isVirtualCameraDevice(device)) {
    if (userExplicitPick) {
      throw new DOMException(
        'Virtual cameras (DroidCam, OBS, etc.) are blocked. Choose a built-in webcam.',
        'NotAllowedError',
      )
    }
    const preferred = pickPreferredVideoDeviceId(inputs)
    return hasUsableCameraDeviceId(preferred) ? preferred : ''
  }

  return resolved
}

/** @deprecated Use {@link prepareCameraDeviceId} — empty ids are valid before permission is granted. */
export function requirePhysicalDeviceId(deviceId: string, inputs: MediaDeviceInfo[]): string {
  const id = prepareCameraDeviceId(deviceId, inputs, Boolean(deviceId))
  if (!id) {
    throw new DOMException('No physical camera is available.', 'NotFoundError')
  }
  return id
}

const RETRYABLE_CAMERA_ERROR_NAMES = new Set(['NotFoundError', 'OverconstrainedError'])

function isRetryableCameraError(error: unknown): boolean {
  return error instanceof DOMException && RETRYABLE_CAMERA_ERROR_NAMES.has(error.name)
}

export function formatDomException(error: DOMException): string {
  const message = error.message.trim()
  return message ? `${error.name}: ${message}` : error.name
}

export type ActiveVideoTrackInfo = { deviceId: string; label: string }

export function activeVideoTrackInfo(stream: MediaStream | null | undefined): ActiveVideoTrackInfo | null {
  const track = stream?.getVideoTracks()[0]
  if (!track) return null
  const settings = track.getSettings()
  return {
    deviceId: settings.deviceId ?? '',
    label: track.label.trim(),
  }
}

/** Dropdown lists physical cameras, but includes the active device when it is virtual or unexpected. */
export function videoInputsForCameraSelect(inputs: MediaDeviceInfo[], selectedDeviceId: string): MediaDeviceInfo[] {
  const physical = inputs.filter(device => !isVirtualCameraDevice(device))
  if (!hasUsableCameraDeviceId(selectedDeviceId)) return physical
  if (physical.some(device => device.deviceId === selectedDeviceId)) return physical
  const selected = inputs.find(device => device.deviceId === selectedDeviceId)
  return selected ? [...physical, selected] : physical
}

export function describeCameraDeviceMismatch(
  requestedDeviceId: string,
  requestedLabel: string,
  active: ActiveVideoTrackInfo,
  userExplicitPick: boolean,
): CameraErrorInfo {
  const activeName = active.label || active.deviceId || 'another camera'
  const requestedName =
    requestedLabel.trim() || requestedDeviceId || 'the camera you chose'
  return {
    reason: `Browser opened "${activeName}" (${active.deviceId || 'unknown id'}) instead of "${requestedName}".`,
    hint: userExplicitPick
      ? 'Close apps using the wrong camera, pick the device again, or refresh the page.'
      : 'Constraint fallback picked a different camera. Choose the webcam you want from the list.',
  }
}

/**
 * Request camera access with progressively looser constraints when the browser
 * cannot satisfy device/size/facing requirements.
 */
export async function openCameraStream(
  deviceId?: string,
  options?: { preferExactDevice?: boolean; requireExactDevice?: boolean },
): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new DOMException('Camera API is not available.', 'NotSupportedError')
  }

  const attempts: MediaStreamConstraints[] = []

  if (hasUsableCameraDeviceId(deviceId)) {
    if (options?.requireExactDevice || options?.preferExactDevice) {
      attempts.push({
        video: { deviceId: { exact: deviceId }, ...FLEX_VIDEO_SIZE },
        audio: false,
      })
      attempts.push({ video: { deviceId: { exact: deviceId } }, audio: false })
    }
    if (!options?.requireExactDevice) {
      attempts.push({
        video: { deviceId: { ideal: deviceId }, ...FLEX_VIDEO_SIZE },
        audio: false,
      })
      attempts.push({ video: { deviceId: { ideal: deviceId } }, audio: false })
    }
  }

  if (options?.requireExactDevice) {
    if (!attempts.length) {
      throw new DOMException('No camera device selected.', 'NotFoundError')
    }
  } else {
    attempts.push({ video: { facingMode: 'user' }, audio: false })
    attempts.push({ video: true, audio: false })
  }

  let lastError: unknown
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints)
    } catch (error) {
      lastError = error
      if (isRetryableCameraError(error)) continue
      throw error
    }
  }

  if (lastError instanceof DOMException) throw lastError
  throw new DOMException('No camera was found.', 'NotFoundError')
}

/** Opens the requested device when possible, with constraint fallbacks for mobile/desktop quirks. */
export async function openExactCameraStream(deviceId: string): Promise<MediaStream> {
  return openCameraStream(hasUsableCameraDeviceId(deviceId) ? deviceId : undefined, {
    preferExactDevice: hasUsableCameraDeviceId(deviceId),
  })
}

function cameraErrorHint(error: unknown, inputsKnown: boolean): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
      return 'In browser settings, allow camera access for this site, then refresh.'
    }
    if (error.name === 'NotFoundError') {
      return inputsKnown
        ? 'Plug in a webcam or use Upload 3 photos / sample keepsakes below.'
        : 'Use Upload 3 photos or sample keepsakes below.'
    }
    if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
      return 'Close other apps using the camera (Zoom, DroidCam, etc.) and try again.'
    }
    if (error.name === 'OverconstrainedError') {
      return 'Pick a different camera from the list, or restart the booth.'
    }
  }
  return 'Reload in Safari or Chrome over HTTPS, or use the upload fallback.'
}

export function describeCameraError(error: unknown): CameraErrorInfo {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return {
      reason: 'Camera access needs a secure HTTPS page (or localhost).',
      hint: 'Open this booth in Safari or Chrome using https:// — not plain http://.',
    }
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    return {
      reason: 'This browser does not expose camera APIs.',
      hint: 'Try the latest Safari or Chrome on a phone or laptop.',
    }
  }

  const inputsKnown = typeof navigator.mediaDevices.enumerateDevices === 'function'

  if (error === 'no-device') {
    return {
      reason: 'NotFoundError: No camera device available',
      hint: cameraErrorHint(new DOMException('', 'NotFoundError'), inputsKnown),
    }
  }

  if (error instanceof DOMException) {
    return {
      reason: formatDomException(error),
      hint: cameraErrorHint(error, inputsKnown),
    }
  }

  if (error instanceof Error && error.message) {
    return {
      reason: error.message,
      hint: cameraErrorHint(error, inputsKnown),
    }
  }

  return {
    reason: 'Something went wrong starting the camera.',
    hint: 'Open in Safari or Chrome over HTTPS, allow camera access, or upload photos instead.',
  }
}

export function streamUsesFrontCamera(stream: MediaStream | null | undefined): boolean {
  const track = stream?.getVideoTracks()[0]
  if (!track) return true

  const facing = track.getSettings().facingMode
  if (facing === 'environment') return false
  if (facing === 'user') return true

  const label = track.label.toLowerCase()
  if (REAR_CAMERA_LABEL_RE.test(label)) return false
  return true
}

export function stopMediaStream(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach(track => track.stop())
}

const VIDEO_READY_TIMEOUT_MS = 1500

export function waitForVideoDimensions(video: HTMLVideoElement, timeoutMs = VIDEO_READY_TIMEOUT_MS): Promise<boolean> {
  if (video.videoWidth > 0 && video.videoHeight > 0) return Promise.resolve(true)

  return new Promise(resolve => {
    const finish = (ready: boolean) => {
      window.clearTimeout(timer)
      video.removeEventListener('loadedmetadata', onReady)
      video.removeEventListener('resize', onReady)
      resolve(ready)
    }
    const onReady = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) finish(true)
    }
    const timer = window.setTimeout(() => finish(video.videoWidth > 0 && video.videoHeight > 0), timeoutMs)
    video.addEventListener('loadedmetadata', onReady)
    video.addEventListener('resize', onReady)
  })
}

export function createFallbackFrame(filter: FilmFilterId = 'clean'): string {
  const width = 720
  const height = Math.round(width / STRIP_PHOTO_ASPECT)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  ctx.fillStyle = '#2a2624'
  ctx.fillRect(0, 0, width, height)

  const previousFilter = ctx.filter
  ctx.filter = filmFilterCss(filter)
  ctx.fillStyle = '#3f3834'
  ctx.fillRect(0, 0, width, height)
  ctx.filter = previousFilter

  if (filter === 'grain' || filter === 'warm') addCanvasGrain(ctx, 0, 0, width, height, 0.1)

  return canvas.toDataURL('image/jpeg', 0.88)
}

export function captureVideoFrameSafe(
  video: HTMLVideoElement,
  mirror = true,
  filter: FilmFilterId = 'clean',
): string {
  try {
    const frame = captureVideoFrame(video, mirror, filter)
    return frame || createFallbackFrame(filter)
  } catch {
    return createFallbackFrame(filter)
  }
}

export function captureVideoFrame(
  video: HTMLVideoElement,
  mirror = true,
  filter: FilmFilterId = 'clean',
): string {
  const vw = video.videoWidth
  const vh = video.videoHeight
  if (!vw || !vh) return ''

  const targetAspect = STRIP_PHOTO_ASPECT
  let sw: number
  let sh: number
  if (vw / vh > targetAspect) {
    sh = vh
    sw = vh * targetAspect
  } else {
    sw = vw
    sh = vw / targetAspect
  }
  const sx = (vw - sw) / 2
  const sy = (vh - sh) / 2

  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(sw))
  canvas.height = Math.max(1, Math.round(sh))
  if (canvas.width < 2 || canvas.height < 2) return createFallbackFrame(filter)
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  if (mirror) {
    ctx.translate(canvas.width, 0)
    ctx.scale(-1, 1)
  }

  const previousFilter = ctx.filter
  ctx.filter = filmFilterCss(filter)
  try {
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
  } catch {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.filter = previousFilter
    return createFallbackFrame(filter)
  }
  ctx.filter = previousFilter
  ctx.setTransform(1, 0, 0, 1, 0, 0)

  if (filter === 'grain') addCanvasGrain(ctx, 0, 0, canvas.width, canvas.height, 0.16)
  else if (filter === 'warm') addCanvasGrain(ctx, 0, 0, canvas.width, canvas.height, 0.06)

  return canvas.toDataURL('image/jpeg', 0.92)
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const isDataOrBlob = url.startsWith('data:') || url.startsWith('blob:')
    if (!isDataOrBlob) img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (img.naturalWidth < 1 || img.naturalHeight < 1) {
        reject(new Error('Image has no dimensions'))
        return
      }
      resolve(img)
    }
    img.onerror = () => reject(new Error('Failed to load image'))
    img.src = url
  })
}

async function loadImageForExport(url: string): Promise<HTMLImageElement> {
  try {
    return await loadImage(url)
  } catch {
    return loadImage(createFallbackFrame('clean'))
  }
}

function drawExportPlaceholder(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  filter: FilmFilterId,
) {
  const previousFilter = ctx.filter
  ctx.filter = filmFilterCss(filter)
  ctx.fillStyle = '#4a413c'
  ctx.fillRect(x, y, w, h)
  ctx.filter = previousFilter
}

export async function renderKeepsakeToPng(
  photos: BoothPhoto[],
  date: string,
  caption: string,
  filter: FilmFilterId = 'clean',
  template: PhotoboothTemplate = PHOTOBOOTH_TEMPLATES[0],
): Promise<Blob> {
  const scale = STRIP_EXPORT_SCALE
  const frameW = 360
  const pad = 14
  const gap = 8
  const border = 1.5
  const footerH = 52
  const slice = photos.slice(0, template.shotCount)

  if (!slice.length) throw new Error('No photos to export')

  const images = await Promise.all(slice.map(photo => loadImageForExport(photo.url)))

  let contentH: number
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')

  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'

  if (template.layout === 'collage') {
    const photoW = (frameW - pad * 2 - gap) / 2
    const photoH = photoW / STRIP_PHOTO_ASPECT
    const gridH = photoH * 2 + gap
    contentH = pad * 2 + gridH + footerH

    const exportW = Math.max(1, Math.round(frameW * scale))
    const exportH = Math.max(1, Math.round(contentH * scale))
    if (exportW < 2 || exportH < 2) throw new Error('Invalid export dimensions')
    canvas.width = exportW
    canvas.height = exportH
    ctx.scale(scale, scale)

    ctx.fillStyle = template.stripBg
    ctx.fillRect(0, 0, frameW, contentH)
    ctx.strokeStyle = template.borderColor
    ctx.lineWidth = border
    ctx.strokeRect(border / 2, border / 2, frameW - border, contentH - border)

    let gridY = pad
    for (let i = 0; i < images.length; i++) {
      const col = i % 2
      const row = Math.floor(i / 2)
      const x = pad + col * (photoW + gap)
      const y = gridY + row * (photoH + gap)
      const img = images[i]
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        drawImageCoverWithFilter(
          ctx,
          img,
          img.naturalWidth,
          img.naturalHeight,
          x,
          y,
          photoW,
          photoH,
          filter,
          STRIP_PHOTO_ASPECT,
        )
      } else {
        drawExportPlaceholder(ctx, x, y, photoW, photoH, filter)
      }
    }

    if (template.grainOpacity > 0) {
      addCanvasGrain(ctx, border, border, frameW - border * 2, contentH - border * 2, template.grainOpacity * 0.22)
    }

    const footerY = pad + gridH + 4
    ctx.fillStyle = template.textColor
    ctx.textAlign = 'center'
    ctx.font = '600 22px Caveat, "Segoe Print", cursive'
    ctx.fillText(caption, frameW / 2, footerY + 18)
    ctx.font = '500 11px "DM Mono", "Courier New", monospace'
    ctx.fillStyle = template.accentColor
    ctx.fillText(date.toUpperCase(), frameW / 2, footerY + 38)
  } else {
    const photoW = frameW - pad * 2
    const photoH = photoW / STRIP_PHOTO_ASPECT
    contentH = pad * 2 + images.length * photoH + (images.length - 1) * gap + footerH

    const exportW = Math.max(1, Math.round(frameW * scale))
    const exportH = Math.max(1, Math.round(contentH * scale))
    if (exportW < 2 || exportH < 2) throw new Error('Invalid export dimensions')
    canvas.width = exportW
    canvas.height = exportH
    ctx.scale(scale, scale)

    ctx.fillStyle = template.stripBg
    ctx.fillRect(0, 0, frameW, contentH)
    ctx.strokeStyle = template.borderColor
    ctx.lineWidth = border
    ctx.strokeRect(border / 2, border / 2, frameW - border, contentH - border)

    let y = pad
    for (const img of images) {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        drawImageCoverWithFilter(
          ctx,
          img,
          img.naturalWidth,
          img.naturalHeight,
          pad,
          y,
          photoW,
          photoH,
          filter,
          STRIP_PHOTO_ASPECT,
        )
      } else {
        drawExportPlaceholder(ctx, pad, y, photoW, photoH, filter)
      }
      y += photoH + gap
    }

    if (template.grainOpacity > 0) {
      addCanvasGrain(ctx, border, border, frameW - border * 2, contentH - border * 2, template.grainOpacity * 0.22)
    }

    y += 4
    ctx.fillStyle = template.textColor
    ctx.textAlign = 'center'
    ctx.font = '600 22px Caveat, "Segoe Print", cursive'
    ctx.fillText(caption, frameW / 2, y + 18)
    ctx.font = '500 11px "DM Mono", "Courier New", monospace'
    ctx.fillStyle = template.accentColor
    ctx.fillText(date.toUpperCase(), frameW / 2, y + 38)
  }

  if (canvas.width < 1 || canvas.height < 1) throw new Error('Invalid export dimensions')

  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('Export failed'))), 'image/png')
    } catch (error) {
      reject(error instanceof Error ? error : new Error('Export failed'))
    }
  })
}

/** @deprecated Use renderKeepsakeToPng */
export async function renderStripToPng(
  photos: BoothPhoto[],
  date: string,
  caption: string,
  filter: FilmFilterId = 'clean',
): Promise<Blob> {
  return renderKeepsakeToPng(photos, date, caption, filter, PHOTOBOOTH_TEMPLATES[0])
}

export async function shareOrDownloadPng(blob: Blob, filename: string) {
  if (!blob.size) throw new Error('Empty export')

  const file = new File([blob], filename, { type: 'image/png' })
  const url = URL.createObjectURL(blob)

  const tryRevoke = (delayMs = 60_000) => {
    window.setTimeout(() => URL.revokeObjectURL(url), delayMs)
  }

  if (typeof navigator.share === 'function') {
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Keepsake photo strip' })
        tryRevoke()
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          tryRevoke()
          return
        }
      }
    }

    try {
      await navigator.share({ title: 'Keepsake photo strip', text: 'Your photobooth keepsake', url })
      tryRevoke()
      return
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        tryRevoke()
        return
      }
    }
  }

  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()

  const isIos =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

  if (isIos) {
    const preview = window.open(url, '_blank')
    if (!preview) window.location.assign(url)
    tryRevoke()
    return
  }

  URL.revokeObjectURL(url)
}

export function readFilesAsDataUrls(files: FileList | File[], maxCount = 3): Promise<BoothPhoto[]> {
  const list = Array.from(files).slice(0, maxCount)
  return Promise.all(
    list.map(
      (file, i) =>
        new Promise<BoothPhoto>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () =>
            resolve({ url: String(reader.result), alt: file.name || `Uploaded photo ${i + 1}` })
          reader.onerror = () => reject(reader.error)
          reader.readAsDataURL(file)
        }),
    ),
  )
}