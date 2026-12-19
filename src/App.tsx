import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BoothAudio } from '@/lib/boothAudio'
import { FILM_FILTER_OPTIONS, type FilmFilterId, filmFilterCss } from '@/lib/filmFilters'
import {
  type BoothPhoto,
  type CameraErrorInfo,
  captureVideoFrameSafe,
  createFallbackFrame,
  copyTextToClipboard,
  cameraErrorIsRetryable,
  cameraRetryLabel,
  describeCameraError,
  detectInAppBrowserKind,
  inAppBrowserOpenHint,
  isInAppSocialBrowser,
  isLikelyIosDevice,
  isVirtualCameraDevice,
  listVideoInputs,
  activeVideoTrackInfo,
  describeCameraDeviceMismatch,
  hasUsableCameraDeviceId,
  openCameraStream,
  cameraFacingHint,
  pickCameraForFacing,
  pickPreferredVideoDeviceId,
  prepareCameraDeviceId,
  videoInputsForCameraSelect,
  getPhotoboothTemplate,
  PHOTOBOOTH_TEMPLATES,
  type PhotoboothTemplate,
  readFilesAsDataUrls,
  renderKeepsakeToPng,
  shareOrDownloadPng,
  stopMediaStream,
  streamUsesFrontCamera,
  videoInputLabel,
  waitForVideoDimensions,
} from '@/lib/photobooth'
import { fetchPhotoboothStripById, saveStripAndGetShareUrl } from '@/lib/saveStripShare'
import { isSupabaseConfigured, type PhotoboothStripRecord } from '@/lib/supabase'
/** Edit shell branding, UI copy, default keepsake text, and sample photos here. */
const BOOTH = {
  brand: 'the little photobooth',
  edition: 'THE KEEPSAKE SERIES',
  number: 'NO. 001',
  marquee: 'THE KEEPSAKE BOOTH',
  boothLabel: 'PHOTO',
  boothNumber: '01',
  coinLabel: '25¢',
  photoSlot: 'PHOTOS',
  aside: 'little moments,\nbig feelings.',
  footer: 'MADE TO BE KEPT',
  keepsake: {
    nameplate: 'For You',
    stripCaption: 'little things, big love',
    dateStamp: '',
    noteTo: 'a note for you',
    noteBody: 'Here’s to the little things that turn into the big things. I hope you keep this one.',
    noteFrom: 'with love, always',
  },
  ui: {
    start: 'START',
    intro: 'Step inside for a little surprise.',
    countdown: 'GET READY!',
    printing: 'Printing…',
    printHint: 'Good things take a moment.',
    takePrint: 'Tap the strip to take it',
    customizeTitle: 'Edit your design',
    customizeHint: 'Tweak the frame before it prints.',
    printStrip: 'PRINT STRIP',
    retakeCustomize: 'Retake all shots',
    retakeShot: (n: number) => `Retake shot ${n}`,
    reveal: 'A LITTLE SOMETHING FOR YOU',
    revealHint: 'Tap either card to bring it forward.',
    retake: 'Start over',
    retakeLast: 'Retake last shot',
    restartShots: (total: number) => `Restart ${total} shots`,
    downloadStrip: 'Download keepsake',
    saveShareLink: 'Save & Share Link',
    savingShare: 'Saving...',
    linkCopied: 'Link copied!',
    saveShareFailed: "Couldn't save — try again",
    saveShareSuccess: 'Link saved — copied to clipboard',
    sharedStripTitle: 'A little keepsake',
    sharedStripCta: 'Make your own',
    templateLabel: 'Template',
    editKeepsake: 'Edit keepsake',
    doneEditing: 'Done editing',
    cameraLoading: 'Opening the booth mirror…',
    shotOf: (n: number, total: number) => `Shot ${n} of ${total}`,
    cameraErrorTitle: "We couldn't reach your camera",
    cameraErrorBody: (total: number) => `You can still upload ${total} photos or use our sample keepsakes.`,
    uploadPhotos: (total: number) => `Upload ${total} photos`,
    useSamples: 'Use sample photos',
    cameraSelect: 'Camera',
    filterSelect: 'Filter',
    soundOn: 'Booth sounds on',
    soundOff: 'Booth sounds off',
    captureNow: 'CAPTURE NOW',
    startSequence: (total: number) => `Start ${total}-shot sequence`,
    snapNow: 'Snap now',
    cancelCapture: 'Cancel',
    streamErrorTitle: 'Could not switch camera',
    openInBrowserHint: 'Open this link in Safari or Chrome to use your camera.',
    inAppBrowserTitle: 'Open in your browser to use the camera',
    inAppBrowserBody:
      'Messenger, Instagram, Facebook, TikTok, and other in-app browsers block camera access. Copy the link below and open it in a full browser.',
    openInSafari: 'Then open in Safari',
    openInChrome: 'Then open in Chrome',
    copyPageLink: 'Copy link',
    retryCamera: 'Retry Camera',
    shareKeepsake: 'Share',
    mirrorOn: 'Mirror on',
    mirrorOff: 'Mirror off',
    countdownInstant: 'Instant',
    countdown3s: '3s',
    countdown5s: '5s',
    cameraFront: 'Front',
    cameraBack: 'Back',
  },
  samplePhotos: [
    { url: `${import.meta.env.BASE_URL}photos/flower.webp`, alt: 'Pink ranunculus against a cloudy blue sky' },
    { url: `${import.meta.env.BASE_URL}photos/cherries.webp`, alt: 'Red cherries on a cream picnic cloth' },
    { url: `${import.meta.env.BASE_URL}photos/seaside.webp`, alt: 'A heart drawn in sand by the sea' },
  ] satisfies BoothPhoto[],
}

const SAMPLE_PHOTOS_FOUR: BoothPhoto[] = [...BOOTH.samplePhotos, BOOTH.samplePhotos[0]]

function fallbackPhotosForTemplate(template: PhotoboothTemplate): BoothPhoto[] {
  return template.shotCount === 4 ? SAMPLE_PHOTOS_FOUR : BOOTH.samplePhotos.slice(0, 3)
}

function fitPhotosToTemplate(captures: BoothPhoto[], template: PhotoboothTemplate): BoothPhoto[] {
  const need = template.shotCount
  if (!captures.length) return fallbackPhotosForTemplate(template)
  const fitted: BoothPhoto[] = captures.slice(0, need)
  if (fitted.length >= need) return fitted
  const padFrom = captures[captures.length - 1]
  while (fitted.length < need) {
    fitted.push({ url: padFrom.url, alt: `Booth photo ${fitted.length + 1}` })
  }
  return fitted
}

function displayPhotosForTemplate(template: PhotoboothTemplate, session: BoothPhoto[]): BoothPhoto[] {
  if (session.length === 0) return fallbackPhotosForTemplate(template)
  return fitPhotosToTemplate(session, template)
}

type KeepsakeCopy = typeof BOOTH.keepsake

const states = ['intro', 'capture', 'customize', 'tray', 'reveal'] as const
type Stage = (typeof states)[number]

const tapBtn =
  'tap-target min-h-11 cursor-pointer touch-manipulation select-none [-webkit-tap-highlight-color:transparent]'

function CameraGlyph({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 7.5h2.2l1.1-1.7a1 1 0 0 1 .85-.5h4.7a1 1 0 0 1 .85.5l1.1 1.7H16.5A1.5 1.5 0 0 1 18 9v5.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 2 14.5V9a1.5 1.5 0 0 1 1.5-1.5Z" />
      <circle cx="10" cy="11" r="2.6" />
    </svg>
  )
}

function CameraSelect({
  devices,
  value,
  onChange,
  variant = 'light',
  compact = false,
}: {
  devices: MediaDeviceInfo[]
  value: string
  onChange: (deviceId: string) => void
  variant?: 'light' | 'dark' | 'intro'
  compact?: boolean
}) {
  if (devices.length === 0) return null

  const shell =
    variant === 'dark'
      ? 'border-paper/35 bg-[#1a191c]/85 text-paper backdrop-blur-sm'
      : variant === 'intro'
        ? 'w-full max-w-full border-ink/15 bg-paper/65 text-[#4a5f6d]'
        : 'border-ink/25 bg-paper/90 text-ink backdrop-blur-sm'

  const pad = compact
    ? 'h-8 gap-1.5 overflow-hidden rounded-md px-2.5 sm:h-9'
    : variant === 'intro'
      ? 'min-h-[40px] gap-1.5 rounded-full px-2 py-1'
      : 'min-h-[40px] gap-2 rounded-md px-2.5 py-1.5'

  const selectClass = compact
    ? 'tap-target h-full min-w-0 flex-1 cursor-pointer overflow-hidden border-0 bg-transparent font-mono text-[16px] text-ellipsis whitespace-nowrap outline-none sm:text-xs'
    : 'tap-target min-h-[40px] w-full min-w-0 flex-1 cursor-pointer truncate border-0 bg-transparent font-mono text-[16px] outline-none sm:text-xs'

  return (
    <label className={`flex w-full min-w-0 items-center border ${pad} ${shell}`}>
      {variant === 'intro'
        ? <CameraGlyph className="size-3.5 shrink-0 opacity-70" />
        : <span className="shrink-0 truncate font-mono text-[10px] font-semibold tracking-[.14em] uppercase opacity-80">{BOOTH.ui.cameraSelect}</span>}
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className={`${selectClass} ${variant === 'intro' ? 'opacity-90' : ''}`}
        aria-label={BOOTH.ui.cameraSelect}
      >
        {devices.map((device, index) => (
          <option key={device.deviceId} value={device.deviceId} className="truncate text-ink">
            {videoInputLabel(device, index)}
          </option>
        ))}
      </select>
    </label>
  )
}

function FilterSelect({
  value,
  onChange,
  compact = false,
}: {
  value: FilmFilterId
  onChange: (id: FilmFilterId) => void
  compact?: boolean
}) {
  const shell = compact
    ? 'h-8 gap-1 overflow-hidden px-2.5 text-xs sm:h-9'
    : 'min-h-[40px] gap-1.5 px-2 py-1.5'

  const selectClass = compact
    ? 'tap-target h-full min-w-0 flex-1 cursor-pointer overflow-hidden border-0 bg-transparent font-mono text-[16px] text-ellipsis whitespace-nowrap outline-none sm:text-xs'
    : 'tap-target min-h-[40px] w-full min-w-0 flex-1 cursor-pointer truncate border-0 bg-transparent font-mono text-[16px] outline-none sm:text-xs'

  return (
    <label
      className={`flex w-full min-w-0 items-center rounded-md border border-paper/35 bg-[#1a191c]/85 text-paper backdrop-blur-sm ${shell}`}
    >
      <span className="shrink-0 truncate font-mono text-[10px] font-semibold tracking-[.14em] uppercase opacity-80">{BOOTH.ui.filterSelect}</span>
      <select
        value={value}
        onChange={e => onChange(e.target.value as FilmFilterId)}
        className={selectClass}
        aria-label={BOOTH.ui.filterSelect}
      >
        {FILM_FILTER_OPTIONS.map(option => (
          <option key={option.id} value={option.id} className="truncate text-ink">
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}

type CountdownMode = 'instant' | '3s' | '5s'

function CountdownModeToggle({
  value,
  onChange,
}: {
  value: CountdownMode
  onChange: (mode: CountdownMode) => void
}) {
  const options: { id: CountdownMode; label: string }[] = [
    { id: 'instant', label: BOOTH.ui.countdownInstant },
    { id: '3s', label: BOOTH.ui.countdown3s },
    { id: '5s', label: BOOTH.ui.countdown5s },
  ]
  return (
    <div
      className="flex shrink-0 items-center gap-0.5 rounded-full border border-paper/35 bg-[#1a191c]/75 p-0.5"
      role="group"
      aria-label="Countdown delay"
    >
      {options.map(option => (
        <button
          key={option.id}
          type="button"
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
          className={`tap-target rounded-full px-2 py-1 font-mono text-[9px] tracking-[.1em] uppercase sm:text-[10px] ${
            value === option.id ? 'bg-paper text-ink' : 'text-paper/75'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

function MirrorToggle({ mirror, onToggle }: { mirror: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={mirror}
      aria-label={mirror ? BOOTH.ui.mirrorOn : BOOTH.ui.mirrorOff}
      className={`tap-target rounded-full border px-2.5 py-1 font-mono text-[9px] tracking-[.12em] uppercase sm:text-[10px] ${
        mirror ? 'border-paper/50 bg-paper/15 text-paper' : 'border-paper/25 text-paper/65'
      }`}
    >
      Mirror
    </button>
  )
}

function IntroCameraControls({
  devices,
  value,
  onPickFacing,
  onSelectDevice,
}: {
  devices: MediaDeviceInfo[]
  value: string
  onPickFacing: (facing: 'front' | 'back') => void
  onSelectDevice: (id: string) => void
}) {
  if (!devices.length) return null
  const active = devices.find(device => device.deviceId === value)
  const facing = active ? cameraFacingHint(active) : 'unknown'

  if (devices.length === 1) {
    return (
      <p className="w-full text-center font-mono text-[10px] tracking-wide text-[#4a6575]/90">
        {videoInputLabel(devices[0]!, 0)}
      </p>
    )
  }
  return (
    <div className="flex w-full flex-col items-center gap-2">
      <div className="flex w-full max-w-[14rem] gap-1.5">
        <button
          type="button"
          onClick={() => onPickFacing('front')}
          className={`tap-target min-h-9 flex-1 rounded-full border font-mono text-[10px] tracking-[.12em] uppercase ${
            facing === 'front'
              ? 'border-ink/30 bg-paper text-ink'
              : 'border-ink/15 bg-paper/55 text-[#4a6575]'
          }`}
        >
          {BOOTH.ui.cameraFront}
        </button>
        <button
          type="button"
          onClick={() => onPickFacing('back')}
          className={`tap-target min-h-9 flex-1 rounded-full border font-mono text-[10px] tracking-[.12em] uppercase ${
            facing === 'back'
              ? 'border-ink/30 bg-paper text-ink'
              : 'border-ink/15 bg-paper/55 text-[#4a6575]'
          }`}
        >
          {BOOTH.ui.cameraBack}
        </button>
      </div>
      <div className="hidden w-full md:block">
        <CameraSelect devices={devices} value={value} onChange={onSelectDevice} variant="intro" />
      </div>
    </div>
  )
}

function SoundToggle({ muted, onToggle }: { muted: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={!muted}
      aria-label={muted ? BOOTH.ui.soundOff : BOOTH.ui.soundOn}
      className={`tap-target grid size-8 shrink-0 place-items-center rounded-md border-[1.5px] border-ink/25 bg-paper/80 text-ink sm:size-9 ${muted ? 'opacity-55' : ''}`}
    >
      <svg aria-hidden="true" className="size-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
        {muted ? (
          <>
            <path d="M4 8v4h3l4 3V5L7 8H4Z" strokeLinejoin="round" />
            <path d="m13 8 4 4m0-4-4 4" strokeLinecap="round" />
          </>
        ) : (
          <>
            <path d="M4 8v4h3l4 3V5L7 8H4Z" strokeLinejoin="round" />
            <path d="M14 7.5a4.5 4.5 0 0 1 0 5" strokeLinecap="round" />
          </>
        )}
      </svg>
    </button>
  )
}

function Heart({ className = '' }: { className?: string }) {
  return <svg aria-hidden="true" className={className} viewBox="0 0 20 20" fill="none"><path d="M10 16.8 3.4 10.4C-.3 6.6 5.2 1.1 8.9 4.8l1.1 1 1.1-1c3.7-3.7 9.2 1.8 5.5 5.6Z" fill="currentColor" strokeLinejoin="round" /></svg>
}

function Arrow({ back = false }: { back?: boolean }) {
  return <svg aria-hidden="true" className={`size-[19px] ${back ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12h15m-5-5 5 5-5 5" /></svg>
}

function BoothArt({ nameplate, className = 'z-10 block h-full w-full overflow-visible' }: { nameplate: string; className?: string }) {
  return (
    <svg role="img" aria-label="Illustrated cream and pink photobooth with boots peeking out below the curtain" viewBox="0 0 420 455" className={className} fill="none">
      <defs>
        <pattern id="curtain-stripes" width="30" height="240" patternUnits="userSpaceOnUse">
          <path d="M0 0h30v240H0z" fill="#ed99b0" />
          <path d="M4 0h9v240H4z" fill="#f8b2c5" />
          <path d="M23 0h7v240h-7z" fill="#d77e99" />
          <path d="M28 0v240" stroke="#9e4c65" strokeWidth=".85" />
        </pattern>
        <pattern id="side-lines" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 4 4 0" stroke="#9e4c65" strokeOpacity=".18" strokeWidth="1" /></pattern>
        <clipPath id="doorway"><path d="M87 146h153v240H87z" /></clipPath>
      </defs>
      <ellipse cx="215" cy="420" rx="156" ry="18" fill="#839aab" opacity=".28" />
      <g stroke="#354858" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M28 108c8 0 12-4 12-13 0 9 4 13 12 13-8 0-12 4-12 13 0-9-4-13-12-13Z" fill="#fff6de" />
        <path d="M367 223c6 0 9-3 9-10 0 7 3 10 9 10-6 0-9 3-9 10 0-7-3-10-9-10Z" fill="#fff6de" />
        <path d="M43 258h8m-4-4v8m312-118h9m-4.5-4.5v9" />
        <circle cx="358" cy="257" r="2" fill="#f8c3d2" />
        <circle cx="57" cy="135" r="2" fill="#f8c3d2" />
      </g>
      <g stroke="#292428" strokeWidth="1.65" strokeLinejoin="round">
        <path d="M304 48 338 63v341l-34 17Z" fill="#e49bb1" />
        <path d="M313 139 329 146v240l-16 8Z" fill="url(#side-lines)" />
        <path d="M304 48 338 63v68l-34-10Z" fill="#f4b9c7" />
        <path d="M315 70 328 75v43l-13-4Z" fill="#e9a4b7" />
        <path d="M71 49q0-7 7-7h218q8 0 8 8v371H71Z" fill="#fcf0d9" />
        <path d="M75 125h225v269H75z" fill="#f9e7ca" stroke="none" />
        <path d="M80 140h166v252H80z" fill="#db929f" />
        <path d="M87 146h153v240H87z" fill="#412f37" />
        <path d="M87 361h153v25H87z" fill="#785462" />
        <g clipPath="url(#doorway)">
          <g className="booth-boots-sway origin-[168px_353px]">
            <path d="m125 340 18 4-4 21q1 4 9 7 5 2 5 8l-1 3h-34q-3-2-2-6Z" fill="#74434d" />
            <path d="m158 343 17-3 6 26q2 5 11 5 8 0 9 8l-1 4h-36q-3-1-3-5Z" fill="#925461" />
            <path d="M116 379h37m9 0h39m-74-14 9 2m31 0 10-2" stroke="#f7b8c2" strokeWidth="1.15" />
          </g>
          <path
            className="booth-curtain-part"
            d="M87 149h153v193q-8 5-16 0-7 6-15 1-7 5-15 0-8 5-15 0-8 6-16 0-8 5-15 0-8 5-15 0-8 5-15 0-8 5-16 0-8 4-15 0Z"
            fill="url(#curtain-stripes)"
          />
          <path d="M87 150h153v9H87z" fill="#aa6376" />
          <path d="M87 151h153" stroke="#fbc5ce" strokeWidth="1" />
        </g>
        <path d="M246 132h48v260h-48z" fill="#f4dcbc" />
        <rect x="252" y="162" width="36" height="57" rx="3" fill="#fff1d6" />
        <rect x="257" y="168" width="26" height="21" rx="2" fill="#e8adba" />
        <circle cx="270" cy="199" r="4" fill="#a6c8af" />
        <path d="M263 210h14" strokeLinecap="round" />
        <rect x="251" y="267" width="38" height="26" rx="3" fill="#d58e9f" />
        <rect x="256" y="273" width="28" height="6" rx="1" fill="#392b32" />
        <path d="M255 352h30v25h-30z" fill="#f9e7ca" />
        <path d="M260 358h20m-20 6h20m-20 6h20" stroke="#8a6868" strokeWidth="1.1" strokeLinecap="round" />
        <path d="M71 394h233v27H71z" fill="#edacba" />
        <path d="M71 401h233m0 0 34-13" />
        <path d="M85 409h10m185 0h10" strokeLinecap="round" />
        <rect x="65" y="52" width="244" height="74" rx="5" fill="#e7a0b3" />
        <rect x="73" y="59" width="228" height="60" rx="3" fill="#fff1d8" />
        <rect x="78" y="64" width="218" height="50" rx="1" stroke="#9c5465" strokeWidth=".8" />
        <path d="m96 84 1.5 3.5L101 89l-3.5 1.5L96 94l-1.5-3.5L91 89l3.5-1.5Zm182 0 1.5 3.5L283 89l-3.5 1.5L278 94l-1.5-3.5L273 89l3.5-1.5Z" fill="#d77e99" strokeWidth="1" />
      </g>
      <g fill="#292428" textAnchor="middle">
        <text x="187" y="101" className="font-display" fontStyle="italic" fontSize={nameplate.length > 12 ? 23 : 38}>{nameplate}</text>
        <text x="270" y="182" className="font-mono" fontSize="10" fontWeight="600">{BOOTH.coinLabel}</text>
        <text x="270" y="257" className="font-mono" fontSize="7" fontWeight="600" letterSpacing=".65">{BOOTH.photoSlot}</text>
        <text x="187" y="414" className="font-mono" fontSize="8" fontWeight="600" letterSpacing="2.2">{BOOTH.boothLabel} • {BOOTH.boothNumber}</text>
      </g>
    </svg>
  )
}

function Photo({ url, alt, filter = 'clean' }: BoothPhoto & { filter?: FilmFilterId }) {
  const [failed, setFailed] = useState(false)
  return failed
    ? <div role="img" aria-label={`${alt} (image unavailable)`} className="grid h-full w-full place-items-center bg-petal"><Heart className="size-6 text-rose" /></div>
    : (
      <img
        src={url}
        alt={alt}
        onError={() => setFailed(true)}
        style={{ filter: filmFilterCss(filter) }}
        className="block h-full w-full object-cover"
      />
    )
}

function PhotoSlot({ children }: { children: ReactNode }) {
  return <div className="aspect-[1.5] w-full min-h-0 shrink-0 overflow-hidden">{children}</div>
}

function KeepsakeFrame({
  date,
  photos,
  caption,
  template,
  filmFilter = 'clean',
}: {
  date: string
  photos: BoothPhoto[]
  caption: string
  template: PhotoboothTemplate
  filmFilter?: FilmFilterId
}) {
  const slice = photos.slice(0, template.shotCount)
  const grainClass = template.grainOpacity > 0 ? 'grain' : ''
  const photoKey = (photo: BoothPhoto, index: number) => `${index}:${photo.url}`

  return (
    <div
      className={`relative grid min-h-0 gap-2 overflow-hidden border-[1.5px] p-3 shadow-[3px_4px_0_#33262b24] ${grainClass}`}
      style={{
        backgroundColor: template.stripBg,
        borderColor: template.borderColor,
        color: template.textColor,
      }}
    >
      {template.layout === 'collage' ? (
        <div className="grid min-h-0 grid-cols-2 gap-2">
          {slice.map((photo, index) => (
            <PhotoSlot key={photoKey(photo, index)}>
              <Photo {...photo} filter={filmFilter} />
            </PhotoSlot>
          ))}
        </div>
      ) : (
        <div className="grid min-h-0 gap-2">
          {slice.map((photo, index) => (
            <PhotoSlot key={photoKey(photo, index)}>
              <Photo {...photo} filter={filmFilter} />
            </PhotoSlot>
          ))}
        </div>
      )}
      <div className="relative grid shrink-0 gap-0.5 text-center">
        <p className="line-clamp-2 font-note text-xl leading-tight">{caption}</p>
        <p className="font-mono text-xs uppercase tracking-wide" style={{ color: template.accentColor }}>
          {date}
        </p>
      </div>
    </div>
  )
}

function FilterPills({
  value,
  onChange,
  variant = 'pills',
}: {
  value: FilmFilterId
  onChange: (id: FilmFilterId) => void
  variant?: 'pills' | 'grid'
}) {
  const labelClass =
    variant === 'grid'
      ? 'font-mono text-[9px] font-semibold tracking-[.16em] text-muted uppercase'
      : 'text-center font-mono text-[9px] font-semibold tracking-[.16em] text-muted uppercase'

  const buttonClass = (active: boolean) =>
    variant === 'grid'
      ? `grid h-10 min-h-10 w-full place-items-center rounded-md border px-1.5 py-1 text-center font-mono text-[9px] leading-tight tracking-wide transition-colors sm:text-[10px] ${active ? 'border-ink bg-petal text-ink shadow-[2px_2px_0_#32272b33]' : 'border-ink/20 bg-paper/80 text-muted hover:border-ink/35'} ${tapBtn}`
      : `rounded-full border px-2 py-1 font-mono text-[9px] tracking-wide transition-colors sm:text-[10px] ${active ? 'border-ink bg-petal text-ink shadow-[1px_2px_0_#32272b33]' : 'border-ink/20 bg-paper/80 text-muted hover:border-ink/35'} ${tapBtn}`

  return (
    <div className={`grid w-full ${variant === 'grid' ? 'gap-1.5' : 'gap-2'}`}>
      <span className={labelClass}>{BOOTH.ui.filterSelect}</span>
      <div
        className={
          variant === 'grid'
            ? 'grid grid-cols-2 gap-2 auto-rows-[2.5rem] sm:grid-cols-4'
            : 'flex flex-wrap justify-center gap-1'
        }
        role="group"
        aria-label={BOOTH.ui.filterSelect}
      >
        {FILM_FILTER_OPTIONS.map(option => {
          const active = value === option.id
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.id)}
              className={buttonClass(active)}
            >
              <span className="line-clamp-2 w-full overflow-hidden text-ellipsis">{option.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function TemplatePicker({
  selectedId,
  onSelect,
  variant = 'intro',
}: {
  selectedId: string
  onSelect: (id: string) => void
  variant?: 'intro' | 'customize'
}) {
  const labelClass =
    variant === 'intro'
      ? 'font-mono text-[9px] font-semibold tracking-[.16em] text-[#4a5f6d]/85 uppercase'
      : 'font-mono text-[9px] font-semibold tracking-[.16em] text-muted uppercase'

  const thumb = (template: PhotoboothTemplate) => (
    <span
      className="grid h-5 w-9 shrink-0 overflow-hidden rounded-sm border"
      style={{ borderColor: template.borderColor, background: template.stripBg }}
      aria-hidden="true"
    >
      {template.layout === 'collage' ? (
        <span className="grid h-full grid-cols-2 grid-rows-2 gap-px p-px">
          {[0, 1, 2, 3].map(slot => (
            <span key={slot} className="bg-ink/20" />
          ))}
        </span>
      ) : (
        <span className="flex h-full flex-col gap-px p-px">
          {[0, 1, 2].map(slot => (
            <span key={slot} className="min-h-0 flex-1 bg-ink/20" />
          ))}
        </span>
      )}
    </span>
  )

  if (variant === 'customize') {
    return (
      <div className="grid w-full gap-1.5">
        <span className={labelClass}>{BOOTH.ui.templateLabel}</span>
        <div
          className="grid grid-cols-2 gap-2 auto-rows-[3.75rem] sm:grid-cols-4"
          role="listbox"
          aria-label={BOOTH.ui.templateLabel}
        >
          {PHOTOBOOTH_TEMPLATES.map(template => {
            const active = selectedId === template.id
            return (
              <button
                key={template.id}
                type="button"
                role="option"
                aria-selected={active}
                aria-label={template.name}
                onClick={() => onSelect(template.id)}
                className={`grid h-full min-h-[3.75rem] w-full grid-rows-[auto_1fr] place-items-center gap-0.5 rounded-md border px-1.5 py-1.5 text-center transition-[box-shadow,background-color] ${active ? 'border-ink bg-paper shadow-[2px_2px_0_#32272b]' : 'border-ink/20 bg-paper/65 hover:bg-paper/90'} ${tapBtn}`}
              >
                {thumb(template)}
                <span className="line-clamp-2 w-full overflow-hidden font-mono text-[9px] leading-tight tracking-wide sm:text-[10px]">
                  {template.name}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div className="grid w-full justify-items-center gap-1.5">
      <span className={labelClass}>{BOOTH.ui.templateLabel}</span>
      <div
        className="flex w-full max-w-[19rem] justify-center gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="listbox"
        aria-label={BOOTH.ui.templateLabel}
      >
        {PHOTOBOOTH_TEMPLATES.map(template => {
          const active = selectedId === template.id
          return (
            <button
              key={template.id}
              type="button"
              role="option"
              aria-selected={active}
              aria-label={template.name}
              onClick={() => onSelect(template.id)}
              className={`flex shrink-0 flex-col items-center gap-0.5 rounded-full border px-2 py-1 transition-[box-shadow,background-color] ${active ? 'border-ink bg-paper shadow-[2px_2px_0_#32272b]' : 'border-ink/20 bg-paper/65 hover:bg-paper/90'} ${tapBtn}`}
            >
              {thumb(template)}
              <span className="max-w-[4.75rem] truncate font-mono text-[8px] tracking-wide">{template.name}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function BoothToast({ message, variant = 'success' }: { message: string; variant?: 'success' | 'error' }) {
  return (
    <div
      role="status"
      className={`pointer-events-none fixed bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] left-1/2 z-[60] max-w-[min(92vw,20rem)] -translate-x-1/2 rounded-md border-[1.5px] px-3 py-2 text-center font-mono text-[11px] tracking-[.06em] shadow-[3px_4px_0_#33262b22] md:bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] sm:text-xs ${
        variant === 'error' ? 'border-rose/60 bg-paper text-rose' : 'border-ink/35 bg-paper/95 text-ink'
      }`}
    >
      {message}
    </div>
  )
}

function CaptureGrainOverlay() {
  return (
    <>
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 h-full w-full opacity-30" xmlns="http://www.w3.org/2000/svg">
        <filter id="tv-noise"><feTurbulence type="fractalNoise" baseFrequency=".83" numOctaves="3" stitchTiles="stitch" /><feColorMatrix type="saturate" values="0" /></filter>
        <rect width="100%" height="100%" filter="url(#tv-noise)" />
      </svg>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 bg-[repeating-linear-gradient(transparent_0px,transparent_2px,#09080c55_3px,#09080c55_4px)]" />
    </>
  )
}

function App() {
  const [stage, setStage] = useState<Stage>('intro')
  const [count, setCount] = useState<number | null>(null)
  const [shotIndex, setShotIndex] = useState(0)
  const [ready, setReady] = useState(false)
  const [front, setFront] = useState<'strip' | 'note'>('strip')
  const [date, setDate] = useState('')
  const [sessionPhotos, setSessionPhotos] = useState<BoothPhoto[]>(BOOTH.samplePhotos)
  const [cameraFallback, setCameraFallback] = useState(false)
  const [cameraErrorInfo, setCameraErrorInfo] = useState<CameraErrorInfo | null>(null)
  const [cameraReady, setCameraReady] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([])
  const [selectedDeviceId, setSelectedDeviceId] = useState('')
  const [mirrorPreview, setMirrorPreview] = useState(true)
  const [filmFilter, setFilmFilter] = useState<FilmFilterId>('clean')
  const [shutterWhite, setShutterWhite] = useState(false)
  const [keepsake, setKeepsake] = useState<KeepsakeCopy>(() => ({ ...BOOTH.keepsake }))
  const [editKeepsake, setEditKeepsake] = useState(false)
  const [soundMuted, setSoundMuted] = useState(true)
  const [countdownMode, setCountdownMode] = useState<CountdownMode>('3s')
  const [streamError, setStreamError] = useState<CameraErrorInfo | null>(null)
  const [templateId, setTemplateId] = useState(PHOTOBOOTH_TEMPLATES[0].id)
  const [shareSaveStatus, setShareSaveStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle')
  const [cameraRetryNonce, setCameraRetryNonce] = useState(0)
  const [toast, setToast] = useState<{ message: string; variant: 'success' | 'error' } | null>(null)
  const [sharedStrip, setSharedStrip] = useState<PhotoboothStripRecord | null>(null)
  const [inAppBrowser] = useState(() => isInAppSocialBrowser())
  const [copyLinkBusy, setCopyLinkBusy] = useState(false)
  const toastTimerRef = useRef<number | null>(null)

  const activeTemplate = getPhotoboothTemplate(templateId)
  const shotCount = activeTemplate.shotCount
  const lastShotIndex = shotCount - 1

  const start = useRef<HTMLButtonElement>(null)
  const trayStrip = useRef<HTMLButtonElement>(null)
  const customizePanel = useRef<HTMLDivElement>(null)
  const reveal = useRef<HTMLButtonElement>(null)
  const capture = useRef<HTMLDivElement>(null)
  const status = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const uploadInput = useRef<HTMLInputElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const played = useRef(false)
  const shotIndexRef = useRef(0)
  const retakeSlotIndexRef = useRef<number | null>(null)
  const lastCameraErrorRef = useRef<unknown>(null)
  const captureRunIdRef = useRef(0)
  const userPickedDeviceRef = useRef(false)
  const mirrorPreviewRef = useRef(true)
  const mirrorUserOverrideRef = useRef(false)
  const filmFilterRef = useRef<FilmFilterId>('clean')
  const countdownModeRef = useRef<CountdownMode>('3s')
  const boothAudio = useRef(new BoothAudio())
  const autoSequenceRef = useRef(false)
  const countdownCleanupRef = useRef<(() => void) | null>(null)
  const shotCountdownActiveRef = useRef(false)
  const shotCountRef = useRef(shotCount)
  const templateIdRef = useRef(templateId)

  shotIndexRef.current = shotIndex
  shotCountRef.current = shotCount
  templateIdRef.current = templateId
  countdownModeRef.current = countdownMode

  function clearCountdownTimers() {
    countdownCleanupRef.current?.()
    countdownCleanupRef.current = null
    shotCountdownActiveRef.current = false
  }

  async function refreshVideoDevices(updateSelection = true) {
    const inputs = await listVideoInputs()
    setVideoDevices(inputs)
    if (!inputs.length || !updateSelection) return

    const live = activeVideoTrackInfo(streamRef.current)
    if (live?.deviceId && inputs.some(device => device.deviceId === live.deviceId)) {
      setSelectedDeviceId(live.deviceId)
      return
    }

    setSelectedDeviceId(current => {
      if (userPickedDeviceRef.current && current && inputs.some(device => device.deviceId === current)) {
        const picked = inputs.find(device => device.deviceId === current)
        if (picked && !isVirtualCameraDevice(picked)) return current
      }
      const preferred = pickPreferredVideoDeviceId(inputs)
      return preferred || current
    })
  }

  function deviceLabel(deviceId: string, inputs: MediaDeviceInfo[]) {
    const device = inputs.find(entry => entry.deviceId === deviceId)
    return device ? videoInputLabel(device, inputs.indexOf(device)) : ''
  }

  function syncSelectionAndMismatchWarning(
    stream: MediaStream,
    inputs: MediaDeviceInfo[],
    requestedDeviceId: string,
    explicitPick: boolean,
  ) {
    const active = activeVideoTrackInfo(stream)
    if (!active) return

    if (hasUsableCameraDeviceId(active.deviceId)) {
      setSelectedDeviceId(active.deviceId)
    }

    const requestedUsable = hasUsableCameraDeviceId(requestedDeviceId)
    if (!requestedUsable || !hasUsableCameraDeviceId(active.deviceId) || active.deviceId === requestedDeviceId) {
      setStreamError(null)
      return
    }

    const requestedLabel = deviceLabel(requestedDeviceId, inputs)
    const mismatch = describeCameraDeviceMismatch(requestedDeviceId, requestedLabel, active, explicitPick)
    setStreamError(mismatch)
  }

  function selectCameraDevice(deviceId: string) {
    const device = videoDevices.find(entry => entry.deviceId === deviceId)
    if (device && isVirtualCameraDevice(device)) return
    userPickedDeviceRef.current = true
    setSelectedDeviceId(deviceId)
  }

  function pickIntroCameraFacing(facing: 'front' | 'back') {
    const devices = videoInputsForCameraSelect(videoDevices, selectedDeviceId)
    const nextId = pickCameraForFacing(devices, facing, selectedDeviceId)
    if (nextId) selectCameraDevice(nextId)
  }

  function toggleMirrorPreview() {
    mirrorUserOverrideRef.current = true
    setMirrorPreview(current => {
      const next = !current
      mirrorPreviewRef.current = next
      return next
    })
  }

  function triggerShutterFlash() {
    setShutterWhite(true)
    boothAudio.current.playShutter()
    window.setTimeout(() => setShutterWhite(false), 140)
  }

  function selectTemplate(id: string, options?: { resetCaption?: boolean }) {
    const template = getPhotoboothTemplate(id)
    setTemplateId(id)
    if (options?.resetCaption ?? stage === 'intro') {
      setKeepsake(k => ({ ...k, stripCaption: template.defaultCaption }))
    }
  }

  function beginShotCountdown() {
    if (!cameraReady || shotIndexRef.current > lastShotIndex || shotCountdownActiveRef.current) return

    clearCountdownTimers()
    shotCountdownActiveRef.current = true
    const runId = (captureRunIdRef.current += 1)
    let cancelled = false
    const timerIds: number[] = []
    const mode = countdownModeRef.current
    const stepMs = 800

    const schedule = (fn: () => void, delayMs: number) => {
      const id = window.setTimeout(() => {
        if (cancelled || runId !== captureRunIdRef.current) return
        fn()
      }, delayMs)
      timerIds.push(id)
    }

    const startTimers = () => {
      if (mode === 'instant') {
        setCount(null)
        triggerShutterFlash()
        schedule(() => commitShot(runId), 160)
        return
      }

      const steps = mode === '5s' ? [5, 4, 3, 2, 1] : [3, 2, 1]
      setCount(steps[0]!)
      setShutterWhite(false)
      steps.slice(1).forEach((tick, index) => {
        schedule(() => setCount(tick), stepMs * (index + 1))
      })
      const lastTickAt = stepMs * (steps.length - 1)
      schedule(() => triggerShutterFlash(), lastTickAt + 680)
      schedule(() => {
        setCount(0)
        commitShot(runId)
      }, lastTickAt + 1080)
    }

    void (async () => {
      const video = videoRef.current
      if (video) await waitForVideoDimensions(video, 1500)
      if (cancelled || runId !== captureRunIdRef.current) return
      startTimers()
    })()

    countdownCleanupRef.current = () => {
      cancelled = true
      timerIds.forEach(id => window.clearTimeout(id))
    }
  }

  function userCaptureNow() {
    autoSequenceRef.current = false
    beginShotCountdown()
  }

  function startAutoShotSequence() {
    autoSequenceRef.current = true
    beginShotCountdown()
  }

  function commitShot(runId: number) {
    if (runId !== captureRunIdRef.current) return
    shotCountdownActiveRef.current = false
    const idx = shotIndexRef.current
    const video = videoRef.current
    const frame = video
      ? captureVideoFrameSafe(video, mirrorPreviewRef.current, filmFilterRef.current)
      : createFallbackFrame(filmFilterRef.current)

    const need = shotCountRef.current
    const last = need - 1
    const retakeSlot = retakeSlotIndexRef.current
    setSessionPhotos(prev => {
      if (!frame) return prev
      if (retakeSlot !== null) {
        const next = [...prev]
        while (next.length < need) {
          next.push({ url: frame, alt: `Booth photo ${next.length + 1}` })
        }
        next[retakeSlot] = { url: frame, alt: `Booth photo ${retakeSlot + 1}` }
        retakeSlotIndexRef.current = null
        autoSequenceRef.current = false
        queueMicrotask(() => goToCustomizeWithPhotos(next.slice(0, need)))
        return next
      }
      const next = [...prev, { url: frame, alt: `Booth photo ${idx + 1}` }]
      if (idx >= last) {
        const template = getPhotoboothTemplate(templateIdRef.current)
        const forPrint = next.length >= need ? next.slice(0, need) : fallbackPhotosForTemplate(template)
        queueMicrotask(() => goToCustomizeWithPhotos(forPrint))
      }
      return next
    })
    if (retakeSlot !== null) {
      setCount(null)
      return
    }
    if (idx < last) {
      const next = idx + 1
      shotIndexRef.current = next
      setShotIndex(next)
      setCount(null)
      if (autoSequenceRef.current) queueMicrotask(() => beginShotCountdown())
    } else {
      autoSequenceRef.current = false
    }
  }

  function snapNowDuringCountdown() {
    clearCountdownTimers()
    captureRunIdRef.current += 1
    const runId = captureRunIdRef.current
    setCount(null)
    triggerShutterFlash()
    window.setTimeout(() => commitShot(runId), 120)
  }

  function cancelCaptureSession() {
    captureRunIdRef.current += 1
    autoSequenceRef.current = false
    clearCountdownTimers()
    retakeSlotIndexRef.current = null
    releaseCamera()
    setCount(null)
    setShutterWhite(false)
    setShotIndex(0)
    setSessionPhotos([])
    setStage('intro')
  }

  function releaseCamera() {
    stopMediaStream(streamRef.current)
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setCameraReady(false)
  }

  function goToCustomizeWithPhotos(photos: BoothPhoto[]) {
    releaseCamera()
    setSessionPhotos(photos)
    setReady(false)
    setDate(d =>
      d ||
      keepsake.dateStamp ||
      new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date()),
    )
    setStage('customize')
  }

  function proceedToTray() {
    setReady(false)
    setStage('tray')
  }

  function retakeFromCustomize() {
    captureRunIdRef.current += 1
    autoSequenceRef.current = false
    clearCountdownTimers()
    retakeSlotIndexRef.current = null
    shotIndexRef.current = 0
    setSessionPhotos([])
    setShotIndex(0)
    setCount(null)
    setShutterWhite(false)
    setReady(false)
    setCameraFallback(false)
    setStreamError(null)
    setStage('capture')
  }

  function retakeOneShot(slotIndex: number) {
    if (slotIndex < 0 || slotIndex >= shotCount) return
    captureRunIdRef.current += 1
    autoSequenceRef.current = false
    clearCountdownTimers()
    retakeSlotIndexRef.current = slotIndex
    shotIndexRef.current = slotIndex
    setShotIndex(slotIndex)
    setCount(null)
    setShutterWhite(false)
    setReady(false)
    setStreamError(null)
    if (inAppBrowser) {
      lastCameraErrorRef.current = 'in-app-browser'
      setCameraErrorInfo({
        reason: 'Camera is blocked inside this in-app browser.',
        hint: inAppBrowserOpenHint(),
      })
      setCameraFallback(true)
    } else {
      lastCameraErrorRef.current = null
      setCameraErrorInfo(null)
      setCameraFallback(false)
    }
    setStage('capture')
  }

  function retryCamera() {
    if (inAppBrowser) return
    releaseCamera()
    lastCameraErrorRef.current = null
    setStreamError(null)
    setCameraErrorInfo(null)
    setCameraFallback(false)
    setCameraReady(false)
    setCameraRetryNonce(n => n + 1)
  }

  function resetToIntro() {
    releaseCamera()
    captureRunIdRef.current += 1
    userPickedDeviceRef.current = false
    mirrorUserOverrideRef.current = false
    setMirrorPreview(true)
    mirrorPreviewRef.current = true
    setCameraFallback(false)
    setUploadError('')
    setShotIndex(0)
    setCount(null)
    setReady(false)
    setFront('strip')
    setSessionPhotos(BOOTH.samplePhotos)
    setKeepsake({
      ...BOOTH.keepsake,
      stripCaption: getPhotoboothTemplate(templateId).defaultCaption,
    })
    setEditKeepsake(false)
    setCameraErrorInfo(null)
    setFilmFilter('clean')
    setShutterWhite(false)
    setStreamError(null)
    setStage('intro')
  }

  function retakeLastShot() {
    if (!sessionPhotos.length) return
    captureRunIdRef.current += 1
    autoSequenceRef.current = false
    clearCountdownTimers()
    setSessionPhotos(prev => prev.slice(0, -1))
    setShotIndex(index => Math.max(0, index - 1))
    setCount(null)
    setShutterWhite(false)
  }

  function restartCaptureRun() {
    captureRunIdRef.current += 1
    autoSequenceRef.current = false
    clearCountdownTimers()
    shotIndexRef.current = 0
    setSessionPhotos([])
    setShotIndex(0)
    setCount(null)
    setShutterWhite(false)
  }

  function bringFront(next: 'strip' | 'note') {
    if (next !== front) boothAudio.current.playCardFlip()
    setFront(next)
  }

  function toggleSound() {
    boothAudio.current.prime()
    const muted = boothAudio.current.toggleMuted()
    setSoundMuted(muted)
  }

  useEffect(() => {
    filmFilterRef.current = filmFilter
  }, [filmFilter])

  useEffect(() => {
    boothAudio.current.setMuted(soundMuted)
  }, [soundMuted])

  useEffect(() => () => releaseCamera(), [])

  useEffect(() => {
    if (cameraFallback) releaseCamera()
  }, [cameraFallback])

  function showToast(message: string, variant: 'success' | 'error' = 'success') {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    setToast({ message, variant })
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600)
  }

  useEffect(() => {
    const stripId = new URLSearchParams(window.location.search).get('strip')
    if (!stripId || !isSupabaseConfigured()) return
    void fetchPhotoboothStripById(stripId)
      .then(row => {
        if (row) setSharedStrip(row)
      })
      .catch(() => {
        showToast(BOOTH.ui.saveShareFailed, 'error')
      })
  }, [])

  useEffect(
    () => () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    },
    [],
  )

  function dismissSharedStrip() {
    setSharedStrip(null)
    const url = new URL(window.location.href)
    url.searchParams.delete('strip')
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
  }

  useEffect(() => {
    void refreshVideoDevices()
    const media = navigator.mediaDevices
    if (!media) return
    const onDeviceChange = () => { void refreshVideoDevices() }
    media.addEventListener('devicechange', onDeviceChange)
    return () => media.removeEventListener('devicechange', onDeviceChange)
  }, [])

  useEffect(() => {
    if (stage !== 'capture' || cameraFallback) return

    let cancelled = false
    const hadLiveStream = Boolean(streamRef.current)

    const startCamera = async () => {
      if (typeof window !== 'undefined' && !window.isSecureContext) {
        setCameraErrorInfo(describeCameraError(null))
        setCameraFallback(true)
        return
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraErrorInfo(describeCameraError(new Error('unsupported')))
        setCameraFallback(true)
        return
      }

      stopMediaStream(streamRef.current)
      streamRef.current = null
      const video = videoRef.current
      if (video) video.srcObject = null

      const inputs = await listVideoInputs()
      if (cancelled) return
      setVideoDevices(inputs)

      let targetDeviceId: string
      try {
        targetDeviceId = prepareCameraDeviceId(
          selectedDeviceId,
          inputs,
          userPickedDeviceRef.current,
        )
      } catch (error) {
        if (!cancelled) {
          lastCameraErrorRef.current = error
          setCameraErrorInfo(describeCameraError(error))
          setCameraFallback(true)
        }
        return
      }

      const explicitPick = userPickedDeviceRef.current && hasUsableCameraDeviceId(targetDeviceId)

      try {
        const stream = await openCameraStream(targetDeviceId, {
          requireExactDevice: explicitPick,
        })
        if (cancelled) {
          stopMediaStream(stream)
          return
        }

        streamRef.current = stream
        if (!mirrorUserOverrideRef.current) {
          const mirror = streamUsesFrontCamera(stream)
          mirrorPreviewRef.current = mirror
          setMirrorPreview(mirror)
        }

        if (video) {
          video.srcObject = stream
          video.muted = true
          try {
            await video.play()
          } catch {
            /* autoplay may be blocked until user gesture; preview can stay paused briefly */
          }
          await waitForVideoDimensions(video, 1500)
        }

        const refreshedInputs = await listVideoInputs()
        if (!cancelled) {
          setVideoDevices(refreshedInputs)
          syncSelectionAndMismatchWarning(stream, refreshedInputs, targetDeviceId, explicitPick)
        }

        setCameraReady(true)
      } catch (error) {
        if (cancelled) return
        lastCameraErrorRef.current = error
        const info = describeCameraError(error)
        if (!hadLiveStream) {
          setCameraErrorInfo(info)
          setCameraFallback(true)
        } else {
          setStreamError(info)
          setCameraReady(false)
        }
      }
    }
    void startCamera()

    return () => {
      cancelled = true
      stopMediaStream(streamRef.current)
      streamRef.current = null
      const activeVideo = videoRef.current
      if (activeVideo) activeVideo.srcObject = null
      setCameraReady(false)
    }
  }, [stage, cameraFallback, selectedDeviceId, cameraRetryNonce])

  useEffect(() => {
    if (stage === 'customize' || stage === 'tray' || stage === 'reveal') releaseCamera()
  }, [stage])

  useEffect(() => {
    if (stage !== 'capture') clearCountdownTimers()
  }, [stage])

  useEffect(() => {
    if (stage === 'capture') {
      capture.current?.focus()
    }
    if (stage === 'customize') customizePanel.current?.focus()
    if (stage === 'tray') {
      status.current?.focus()
      boothAudio.current.startPrintWhir()
      const timer = setTimeout(() => {
        boothAudio.current.stopPrintWhir()
        setReady(true)
      }, 2500)
      return () => {
        clearTimeout(timer)
        boothAudio.current.stopPrintWhir()
      }
    }
    if (stage === 'reveal') reveal.current?.focus()
    if (stage === 'intro' && played.current) start.current?.focus()
  }, [stage])

  useEffect(() => { if (ready && stage === 'tray') trayStrip.current?.focus({ preventScroll: true }) }, [ready, stage])

  function begin() {
    played.current = true
    captureRunIdRef.current += 1
    autoSequenceRef.current = false
    clearCountdownTimers()
    userPickedDeviceRef.current = false
    mirrorUserOverrideRef.current = false
    retakeSlotIndexRef.current = null
    shotIndexRef.current = 0
    void listVideoInputs().then(inputs => {
      const preferred = pickPreferredVideoDeviceId(inputs)
      if (preferred) setSelectedDeviceId(preferred)
    })
    setShotIndex(0)
    setCount(null)
    setStreamError(null)
    setReady(false)
    setFront('strip')
    setSessionPhotos([])
    setUploadError('')
    setCameraReady(false)
    setShutterWhite(false)
    boothAudio.current.prime()
    if (inAppBrowser) {
      lastCameraErrorRef.current = 'in-app-browser'
      const kind = detectInAppBrowserKind()
      const appLabel =
        kind === 'instagram'
          ? 'Instagram'
          : kind === 'messenger'
            ? 'Messenger'
            : kind === 'tiktok'
              ? 'TikTok'
              : kind === 'facebook'
                ? 'Facebook'
                : 'This in-app browser'
      setCameraErrorInfo({
        reason: `${appLabel} blocks camera access (getUserMedia).`,
        hint: inAppBrowserOpenHint(),
      })
      setCameraFallback(true)
    } else {
      lastCameraErrorRef.current = null
      setCameraErrorInfo(null)
      setCameraFallback(false)
    }
    setDate(
      keepsake.dateStamp ||
        new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date()),
    )
    setStage('capture')
  }

  async function handleUpload(files: FileList | null) {
    if (!files?.length) return
    if (files.length < shotCount) {
      setUploadError(`Please choose exactly ${shotCount} photos.`)
      return
    }
    try {
      const photos = await readFilesAsDataUrls(files, shotCount)
      if (photos.length < shotCount) {
        setUploadError(`Please choose exactly ${shotCount} photos.`)
        return
      }
      setUploadError('')
      goToCustomizeWithPhotos(photos.slice(0, shotCount))
    } catch {
      setUploadError('Something went wrong reading those files. Try again?')
    }
  }

  function useSamplePhotos() {
    goToCustomizeWithPhotos([...fallbackPhotosForTemplate(activeTemplate)])
  }

  async function exportKeepsakeBlob() {
    return renderKeepsakeToPng(
      keepsakePhotos,
      date,
      keepsake.stripCaption,
      filmFilter,
      activeTemplate,
    )
  }

  async function downloadStrip() {
    try {
      const blob = await exportKeepsakeBlob()
      const filename = `keepsake-${activeTemplate.id}-${date.replace(/\s+/g, '-').toLowerCase()}.png`
      await shareOrDownloadPng(blob, filename)
    } catch {
      showToast(BOOTH.ui.saveShareFailed, 'error')
    }
  }

  async function shareKeepsake() {
    try {
      boothAudio.current.prime()
      const blob = await exportKeepsakeBlob()
      const filename = `keepsake-${activeTemplate.id}-${date.replace(/\s+/g, '-').toLowerCase()}.png`
      await shareOrDownloadPng(blob, filename)
    } catch {
      showToast(BOOTH.ui.saveShareFailed, 'error')
    }
  }

  async function saveAndShareLink() {
    if (shareSaveStatus === 'saving') return
    if (!isSupabaseConfigured()) {
      showToast(BOOTH.ui.saveShareFailed, 'error')
      return
    }
    setShareSaveStatus('saving')
    try {
      const blob = await exportKeepsakeBlob()
      const shareUrl = await saveStripAndGetShareUrl(blob, {
        templateId: activeTemplate.id,
        templateName: activeTemplate.name,
        layout: activeTemplate.layout,
        shotCount: activeTemplate.shotCount,
        caption: keepsake.stripCaption,
        filmFilter,
        dateStamp: date,
      })
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl)
      } else {
        const textarea = document.createElement('textarea')
        textarea.value = shareUrl
        textarea.setAttribute('readonly', '')
        textarea.style.position = 'fixed'
        textarea.style.left = '-9999px'
        document.body.append(textarea)
        textarea.select()
        document.execCommand('copy')
        textarea.remove()
      }
      setShareSaveStatus('success')
      showToast(BOOTH.ui.saveShareSuccess)
      window.setTimeout(() => setShareSaveStatus('idle'), 2800)
    } catch {
      setShareSaveStatus('error')
      showToast(BOOTH.ui.saveShareFailed, 'error')
      window.setTimeout(() => setShareSaveStatus('idle'), 3200)
    }
  }

  const keepsakePhotos = displayPhotosForTemplate(activeTemplate, sessionPhotos)
  const cameraSelectDevices = videoInputsForCameraSelect(videoDevices, selectedDeviceId)
  const printStripWidth =
    activeTemplate.layout === 'collage'
      ? 'w-[clamp(104px,calc((100dvh-290px)*0.38),200px)] sm:w-[clamp(140px,calc((100dvh-355px)*0.48),200px)]'
      : 'w-[clamp(96px,calc((100dvh-290px)*0.34),181px)] sm:w-[clamp(130px,calc((100dvh-355px)*0.43),181px)]'
  const showInAppBrowserCard = inAppBrowser && cameraFallback
  const showCameraRetry =
    !inAppBrowser && cameraFallback && cameraErrorIsRetryable(lastCameraErrorRef.current)
  const openBrowserTail = isLikelyIosDevice() ? BOOTH.ui.openInSafari : BOOTH.ui.openInChrome

  async function copyCurrentPageLink() {
    if (copyLinkBusy) return
    setCopyLinkBusy(true)
    try {
      await copyTextToClipboard(window.location.href)
      showToast(BOOTH.ui.linkCopied)
    } catch {
      showToast(BOOTH.ui.saveShareFailed, 'error')
    } finally {
      setCopyLinkBusy(false)
    }
  }

  const wideBoothStage = stage === 'customize' || stage === 'reveal'

  return (
    <main className="relative isolate mx-auto flex min-h-[100dvh] w-full max-w-[1600px] flex-1 flex-col overflow-x-hidden px-0 lg:px-8">
      {toast && <BoothToast message={toast.message} variant={toast.variant} />}
      {sharedStrip && (
        <div className="fixed inset-0 z-[55] grid place-items-center bg-ink/40 px-4 backdrop-blur-[2px]">
          <div
            className="grain relative grid w-full max-w-sm gap-3 rounded-[14px] border-[1.5px] border-ink bg-[#f8dce4] p-4 shadow-[6px_7px_0_#ead1d1] sm:p-5"
            role="dialog"
            aria-labelledby="shared-strip-title"
          >
            <p id="shared-strip-title" className="text-center font-mono text-xs tracking-[.12em] text-muted uppercase">
              {BOOTH.ui.sharedStripTitle}
            </p>
            <img
              src={sharedStrip.image_url}
              alt={sharedStrip.caption?.trim() || 'Shared photobooth keepsake'}
              className="mx-auto max-h-[min(52dvh,420px)] w-auto max-w-full border-[1.5px] border-ink object-contain shadow-[3px_4px_0_#33262b24]"
            />
            {(sharedStrip.caption || sharedStrip.date_stamp) && (
              <p className="text-center font-note text-lg leading-tight text-ink">
                {sharedStrip.caption}
                {sharedStrip.date_stamp ? (
                  <span className="mt-1 block font-mono text-[10px] tracking-wide text-muted uppercase">{sharedStrip.date_stamp}</span>
                ) : null}
              </p>
            )}
            <button
              type="button"
              onClick={dismissSharedStrip}
              className={`mx-auto min-h-10 font-mono text-xs text-ink underline decoration-rose/55 underline-offset-4 hover:decoration-rose sm:text-sm ${tapBtn}`}
            >
              {BOOTH.ui.sharedStripCta}
            </button>
          </div>
        </div>
      )}
      <header className="mx-auto hidden h-14 w-full max-w-[1320px] shrink-0 items-center justify-between gap-2 border-b border-ink/20 px-3 md:flex md:h-18 md:gap-3 md:px-0">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-[7px] border-[1.5px] border-ink bg-petal"><Heart className="size-[17px] text-ink" /></span>
          <h1 className="font-display text-[21px] leading-none tracking-[-.04em] md:text-[26px]">{BOOTH.brand}<span className="text-rose">.</span></h1>
        </div>
        <div className="flex items-center gap-2">
          <SoundToggle muted={soundMuted} onToggle={toggleSound} />
          <span className="hidden font-mono text-sm tracking-[.12em] text-muted lg:block">{BOOTH.edition} <span className="ml-2 text-rose">✦</span></span>
          <span className="shrink-0 font-mono text-xs tracking-wide text-muted lg:hidden">{BOOTH.number}</span>
        </div>
      </header>

      <div className="relative mx-auto flex w-full min-h-0 flex-1 items-stretch justify-center max-md:min-h-[100dvh] max-md:py-0 md:items-center md:py-3 xl:py-5">
        <aside aria-hidden="true" className="absolute top-[43%] right-[calc(50%+295px)] hidden w-37 -rotate-9 text-center text-rose lg:block">
          <p className="whitespace-pre-line font-note text-[32px] leading-[.86]">{BOOTH.aside}</p>
          <svg viewBox="0 0 94 38" className="mt-3 ml-14 w-23 rotate-9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 4c18 30 57 35 86 15m-14-2 14 2-6 12" /></svg>
        </aside>
        <aside aria-hidden="true" className="absolute bottom-[12%] left-[calc(50%+305px)] hidden text-muted lg:block">
          <div className="mb-2 text-xl text-rose">✧</div>
          <p className="border-t border-ink/30 pt-2 font-mono text-sm tracking-[.1em]">{BOOTH.number}</p>
        </aside>

        <section
          aria-label={BOOTH.brand}
          className={`flex w-full min-h-0 flex-col overflow-hidden bg-paper max-md:max-w-none max-md:min-h-[100dvh] max-md:h-[100dvh] max-md:max-h-none max-md:rounded-none max-md:border-0 max-md:shadow-none md:max-w-[560px] md:rounded-[21px] md:border-[1.5px] md:border-ink md:shadow-[6px_7px_0_#ead1d1] md:h-[clamp(520px,calc(100dvh-7rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px)),820px)] md:max-h-[min(820px,calc(100dvh-6.75rem))] lg:max-w-[640px] xl:h-[clamp(540px,calc(100dvh-10rem),820px)] ${wideBoothStage ? 'xl:max-w-4xl xl:max-h-[min(820px,calc(100dvh-7rem))]' : 'xl:max-w-[520px] xl:max-h-[746px]'}`}
        >
          <div className="grid h-10 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 border-b-[1.5px] border-ink bg-petal px-3 max-md:h-9 md:h-12 md:px-4">
            <div className="flex gap-1.5" aria-hidden="true">
              {['bg-[#d97f9b]', 'bg-paper', 'bg-[#afcbb9]'].map(color => <span key={color} className={`size-2 rounded-full border border-ink ${color}`} />)}
            </div>
            <span className="font-mono text-xs font-semibold tracking-[.07em] uppercase sm:text-sm">{BOOTH.brand}</span>
            <div className="flex items-center justify-self-end gap-2">
              <div className="md:hidden">
                <SoundToggle muted={soundMuted} onToggle={toggleSound} />
              </div>
              <span aria-label={`Step ${states.indexOf(stage) + 1} of 5`} className="shrink-0 whitespace-nowrap font-mono text-xs tabular-nums text-muted sm:text-sm">0{states.indexOf(stage) + 1}<span aria-hidden="true"> / 05</span></span>
            </div>
          </div>

          {stage === 'intro' && (
            <div className="grain relative isolate flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-y-contain scroll-touch bg-skybooth">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[min(5.25rem,17%)] border-t border-[#91a8b6] bg-[#bfd3df] sm:h-[min(5.75rem,15%)]"
              />
              <div className="stage-safe-x relative z-10 mx-auto flex w-full min-h-0 flex-1 flex-col items-center justify-center gap-3 max-md:gap-3.5 max-md:py-2 max-md:pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] md:gap-4 md:px-5 md:py-4 md:pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
                <p className="flex shrink-0 items-center gap-2.5 text-center font-mono text-[15px] font-medium tracking-[.10em] text-[#364b58] max-md:px-1 md:text-sm">
                  <span aria-hidden="true" className="sparkle-twinkle text-rose">
                    ✦
                  </span>
                  {BOOTH.marquee}
                  <span aria-hidden="true" className="sparkle-twinkle sparkle-twinkle-delay text-rose">
                    ✦
                  </span>
                </p>
                <div className="group/booth booth-sway-wrap relative w-full max-w-[min(100%,420px)] shrink-0 max-md:max-w-[min(100%,400px)]">
                  <div aria-hidden="true" className="booth-curtain-shimmer" />
                  <BoothArt
                    nameplate={keepsake.nameplate}
                    className="booth-sway-art z-10 block h-auto w-full max-h-[min(42dvh,310px)] overflow-visible md:max-h-[min(40dvh,320px)]"
                  />
                </div>
                <div className="mx-auto flex w-full max-w-[320px] flex-col items-center justify-center gap-3">
                  <button
                    ref={start}
                    type="button"
                    onClick={begin}
                    className={`booth-start-btn group relative flex h-12 w-full shrink-0 items-center justify-center rounded-md border-[1.5px] border-ink bg-paper px-10 text-ink shadow-[3px_4px_0_#32272b] transition-[transform,box-shadow,background-color] duration-150 ease-out hover:translate-y-[-2px] hover:bg-[#fff9ed] hover:shadow-[4px_5px_0_#32272b] active:translate-y-[3px] active:shadow-[1px_1px_0_#32272b] max-md:h-[3.25rem] md:h-13 md:max-w-[14rem] ${tapBtn}`}
                  >
                    <span
                      className="indicator absolute top-1/2 left-4 size-2.5 -translate-y-1/2 rounded-full border border-ink"
                      aria-hidden="true"
                    />
                  <span className="font-mono text-base font-semibold tracking-[.18em] max-md:text-[17px]">{BOOTH.ui.start}</span>
                  <span className="absolute top-1/2 right-4 -translate-y-1/2 transition-transform group-hover:translate-x-0.5">
                    <Arrow />
                  </span>
                </button>
                <p className="w-full shrink-0 text-center font-mono text-sm leading-snug text-[#344957] max-md:text-[15px]">{BOOTH.ui.intro}</p>
                  {cameraSelectDevices.length > 0 && (
                    <IntroCameraControls
                      devices={cameraSelectDevices}
                      value={selectedDeviceId}
                      onPickFacing={pickIntroCameraFacing}
                      onSelectDevice={selectCameraDevice}
                    />
                  )}
                </div>
              </div>
            </div>
          )}

          {stage === 'capture' && cameraFallback && <div ref={capture} tabIndex={-1} className="grain stage-safe-x relative isolate flex min-h-0 flex-1 flex-col items-center justify-center gap-5 bg-[#222025] py-4 text-paper outline-none md:px-6">
            <div className="relative z-10 grid max-w-sm justify-items-center gap-3 text-center">
              <Heart className="size-8 text-petal" />
              <h2 className="font-display text-2xl">{BOOTH.ui.cameraErrorTitle}</h2>
              {cameraErrorInfo && (
                <div className="grid gap-1.5 rounded-md border border-petal/40 bg-paper/10 px-3 py-2.5 text-left">
                  <p className="font-mono text-sm text-paper">{cameraErrorInfo.reason}</p>
                  <p className="font-mono text-xs text-paper/75">{cameraErrorInfo.hint}</p>
                </div>
              )}
              <p className="font-mono text-xs text-paper/70">{BOOTH.ui.cameraErrorBody(shotCount)}</p>
              {showInAppBrowserCard && (
                <div className="grid w-full gap-2 rounded-md border border-petal/45 bg-paper/12 px-3 py-3 text-left">
                  <p className="font-display text-lg leading-tight text-paper">{BOOTH.ui.inAppBrowserTitle}</p>
                  <p className="font-mono text-[11px] leading-snug text-paper/85">{BOOTH.ui.inAppBrowserBody}</p>
                  <button
                    type="button"
                    disabled={copyLinkBusy}
                    onClick={() => { void copyCurrentPageLink() }}
                    className={`w-full rounded-md border-[1.5px] border-paper bg-paper px-3 py-2.5 font-mono text-xs font-semibold tracking-wide text-ink shadow-[2px_3px_0_#32272b55] disabled:opacity-55 ${tapBtn}`}
                  >
                    {copyLinkBusy ? BOOTH.ui.savingShare : BOOTH.ui.copyPageLink}
                  </button>
                  <p className="font-mono text-[10px] leading-snug text-petal">{openBrowserTail}</p>
                </div>
              )}
              {showCameraRetry && (
                <button
                  type="button"
                  onClick={retryCamera}
                  className={`rounded-md border-[1.5px] border-paper bg-paper/95 px-4 py-2.5 font-mono text-sm font-semibold text-ink shadow-[3px_4px_0_#32272b] ${tapBtn}`}
                >
                  {BOOTH.ui.retryCamera}
                </button>
              )}
              {showCameraRetry ? (
                <p className="max-w-xs font-mono text-[10px] leading-snug text-paper/65">
                  {cameraRetryLabel(lastCameraErrorRef.current)}
                </p>
              ) : null}
              {uploadError && <p role="alert" className="font-mono text-sm text-petal">{uploadError}</p>}
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <button type="button" onClick={() => uploadInput.current?.click()} className={`rounded-md border-[1.5px] border-paper bg-paper px-4 py-2.5 font-mono text-sm font-semibold tracking-wide text-ink shadow-[3px_4px_0_#32272b] transition-[translate] hover:-translate-y-0.5 ${tapBtn}`}>
                  {BOOTH.ui.uploadPhotos(shotCount)}
                </button>
                <button type="button" onClick={useSamplePhotos} className={`rounded-md border border-paper/50 px-4 py-2.5 font-mono text-sm text-paper underline decoration-petal/60 underline-offset-4 hover:decoration-petal ${tapBtn}`}>
                  {BOOTH.ui.useSamples}
                </button>
              </div>
              <input ref={uploadInput} type="file" accept="image/*" multiple className="sr-only" onChange={e => { void handleUpload(e.target.files); e.target.value = '' }} />
            </div>
          </div>}

          {stage === 'capture' && !cameraFallback && <div ref={capture} tabIndex={-1} aria-label={BOOTH.ui.countdown} className={`relative isolate grid min-h-0 flex-1 place-items-center overflow-x-hidden overflow-y-hidden text-paper outline-none ${count === 0 ? 'bg-black' : 'bg-[#222025]'}`}>
            <div className="stage-safe-x absolute top-0 right-0 left-0 z-40 overflow-x-hidden py-2">
              <div className="flex w-full flex-col gap-2">
                <div className="flex w-full items-center justify-between gap-2">
                  <div className="w-[150px] min-w-0 shrink-0 sm:w-[175px]">
                    <FilterSelect value={filmFilter} onChange={setFilmFilter} compact />
                  </div>
                  {cameraSelectDevices.length > 0 && (
                    <div className="min-w-0 flex-1 max-w-[260px]">
                      <CameraSelect
                        devices={cameraSelectDevices}
                        value={selectedDeviceId}
                        onChange={selectCameraDevice}
                        variant="dark"
                        compact
                      />
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <CountdownModeToggle
                    value={countdownMode}
                    onChange={mode => setCountdownMode(mode)}
                  />
                  <MirrorToggle mirror={mirrorPreview} onToggle={toggleMirrorPreview} />
                  <SoundToggle muted={soundMuted} onToggle={toggleSound} />
                </div>
              </div>
            </div>
            {streamError && (
              <div className="stage-safe-x pointer-events-none absolute top-16 right-0 left-0 z-40 sm:top-[4.25rem]">
                <div role="alert" className="pointer-events-auto rounded-md border border-petal/50 bg-[#1a191c]/90 px-3 py-2 text-left">
                  <p className="font-mono text-[10px] font-semibold tracking-[.14em] text-petal uppercase">{BOOTH.ui.streamErrorTitle}</p>
                  <p className="mt-1 font-mono text-xs text-paper">{streamError.reason}</p>
                  <p className="mt-0.5 font-mono text-[10px] text-paper/75">{streamError.hint}</p>
                  <button
                    type="button"
                    onClick={retryCamera}
                    className={`mt-2 rounded-full border border-paper/40 px-3 py-1 font-mono text-[10px] tracking-[.12em] text-paper uppercase ${tapBtn}`}
                  >
                    {BOOTH.ui.retryCamera}
                  </button>
                </div>
              </div>
            )}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              disablePictureInPicture
              preload="auto"
              style={{ filter: filmFilterCss(filmFilter) }}
              className={`absolute inset-0 h-full w-full object-cover ${mirrorPreview ? 'scale-x-[-1]' : ''} ${cameraReady ? 'opacity-100' : 'opacity-0'}`}
            />
            {!cameraReady && (
              <p className="relative z-10 font-mono text-sm tracking-[.18em]">{BOOTH.ui.cameraLoading}</p>
            )}
            {cameraReady && <CaptureGrainOverlay />}
            {shutterWhite && <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[35] bg-white opacity-[0.92]" />}
            {cameraReady && count !== null && count > 0 && (
              <div className="relative z-30 flex w-full max-w-sm flex-col items-center gap-5 px-4 text-center">
                <p className="font-mono text-sm tracking-[.22em]">{BOOTH.ui.shotOf(shotIndex + 1, shotCount)}</p>
                <p className="font-mono text-xs tracking-[.28em] text-paper/70">{BOOTH.ui.countdown}</p>
                <div className="grid size-45 place-items-center rounded-full border border-paper/55 ring-1 ring-paper/30 ring-offset-10 ring-offset-transparent sm:size-56" aria-hidden="true">
                  <span className="font-display text-[116px] leading-none tabular-nums sm:text-[148px]">{count}</span>
                </div>
              </div>
            )}
            {cameraReady && count === 0 && <span className="sr-only" role="status">Shutter</span>}
            {cameraReady && count === null && shotIndex <= lastShotIndex && (
              <div className="relative z-30 flex w-full max-w-sm flex-col items-center gap-4 px-4 text-center">
                <p className="font-mono text-sm tracking-[.22em]">{BOOTH.ui.shotOf(shotIndex + 1, shotCount)}</p>
                <div className="grid w-full justify-items-center gap-3">
                  <button
                    type="button"
                    onClick={userCaptureNow}
                    className={`w-full max-w-[16rem] rounded-md border-[1.5px] border-paper bg-paper px-6 py-3 font-mono text-sm font-semibold tracking-[.2em] text-ink uppercase shadow-[3px_4px_0_#32272b] ${tapBtn}`}
                  >
                    {BOOTH.ui.captureNow}
                  </button>
                  <button
                    type="button"
                    onClick={startAutoShotSequence}
                    className={`max-w-[16rem] font-mono text-[10px] tracking-[.16em] text-paper/80 uppercase underline decoration-paper/40 underline-offset-4 ${tapBtn}`}
                  >
                    {BOOTH.ui.startSequence(shotCount)}
                  </button>
                </div>
              </div>
            )}
            {cameraReady && (
              <div className="absolute right-3 bottom-3 left-3 z-40 flex flex-wrap items-center justify-center gap-2 pb-[max(0px,env(safe-area-inset-bottom,0px))]">
                {count !== null && (
                  <button type="button" onClick={snapNowDuringCountdown} className={`rounded-full border border-paper/50 bg-paper px-3 py-2 font-mono text-[10px] font-semibold tracking-[.12em] text-ink uppercase ${tapBtn}`}>
                    {BOOTH.ui.snapNow}
                  </button>
                )}
                <button type="button" onClick={cancelCaptureSession} className={`rounded-full border border-paper/40 bg-[#1a191c]/80 px-3 py-2 font-mono text-[10px] tracking-[.12em] uppercase ${tapBtn}`}>
                  {BOOTH.ui.cancelCapture}
                </button>
                {count === null && sessionPhotos.length > 0 && (
                  <button type="button" onClick={retakeLastShot} className={`rounded-full border border-paper/40 bg-[#1a191c]/80 px-3 py-2 font-mono text-[10px] tracking-[.12em] uppercase ${tapBtn}`}>
                    {BOOTH.ui.retakeLast}
                  </button>
                )}
                {count === null && (sessionPhotos.length > 0 || shotIndex > 0) && (
                  <button type="button" onClick={restartCaptureRun} className={`rounded-full border border-paper/40 bg-[#1a191c]/80 px-3 py-2 font-mono text-[10px] tracking-[.12em] uppercase ${tapBtn}`}>
                    {BOOTH.ui.restartShots(shotCount)}
                  </button>
                )}
              </div>
            )}
          </div>}

          {stage === 'customize' && (
            <div
              ref={customizePanel}
              tabIndex={-1}
              className="grain stage-safe-x relative isolate flex min-h-0 flex-1 flex-col overflow-hidden bg-[#efe6dc] py-4 outline-none md:px-7 md:py-5"
            >
              <header className="mb-3 shrink-0 text-center md:text-left">
                <h2 className="font-display text-xl leading-tight sm:text-2xl">{BOOTH.ui.customizeTitle}</h2>
                <p className="mt-0.5 font-mono text-[10px] tracking-[.08em] text-muted sm:text-xs">{BOOTH.ui.customizeHint}</p>
              </header>

              <div className="min-h-0 flex-1 max-md:scroll-touch md:overflow-hidden">
                <div className="flex min-h-0 flex-col gap-4 md:h-full md:flex-row md:items-start md:gap-8">
                  <div className="flex w-full shrink-0 justify-center md:w-[min(260px,32%)] md:shrink-0 md:pt-1">
                    <div
                      className="flex w-full max-w-[240px] items-center justify-center rounded-xl border border-ink/10 bg-ink/[0.035] px-3 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.55)] sm:px-4 sm:py-4"
                      aria-label="Photo strip preview"
                    >
                      <div className="flex max-h-[42dvh] w-full items-center justify-center overflow-visible md:max-h-none">
                        <div
                          className={
                            activeTemplate.layout === 'collage'
                              ? 'w-[9.5rem] max-w-full shrink-0'
                              : 'w-[8.25rem] max-w-full shrink-0 sm:w-[8.5rem]'
                          }
                        >
                          <KeepsakeFrame
                            date={date}
                            photos={keepsakePhotos}
                            caption={keepsake.stripCaption}
                            template={activeTemplate}
                            filmFilter={filmFilter}
                          />
                        </div>
                      </div>
                    </div>
                    <div
                      className="flex w-full max-w-[240px] flex-wrap justify-center gap-1.5"
                      role="group"
                      aria-label="Retake individual shots"
                    >
                      {Array.from({ length: shotCount }, (_, index) => (
                        <button
                          key={`retake-${index}`}
                          type="button"
                          onClick={() => retakeOneShot(index)}
                          className={`tap-target rounded-full border border-ink/20 bg-paper/90 px-2.5 py-1 font-mono text-[9px] tracking-[.1em] text-ink uppercase hover:border-rose/45 hover:bg-petal/35 sm:text-[10px]`}
                        >
                          {BOOTH.ui.retakeShot(index + 1)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid min-h-0 w-full min-w-0 flex-1 gap-3.5 pb-1 md:gap-4 md:overflow-y-auto md:overscroll-y-contain md:pr-1 md:scroll-touch">
                    <TemplatePicker
                      selectedId={templateId}
                      onSelect={id => selectTemplate(id, { resetCaption: true })}
                      variant="customize"
                    />
                    <FilterPills value={filmFilter} onChange={setFilmFilter} variant="grid" />
                    <label className="grid w-full gap-1">
                      <span className="font-mono text-[9px] font-semibold tracking-[.16em] text-muted uppercase">Caption</span>
                      <input
                        value={keepsake.stripCaption}
                        onChange={e => setKeepsake(k => ({ ...k, stripCaption: e.target.value }))}
                        className={`tap-target h-10 w-full rounded-md border border-ink/20 bg-paper px-3 font-note text-base text-ink outline-none focus:border-ink/45 ${tapBtn}`}
                        maxLength={48}
                      />
                    </label>
                  </div>
                </div>
              </div>

              <footer className="mt-3 flex shrink-0 items-center justify-between gap-4 border-t border-ink/15 pt-3 pb-[max(0px,env(safe-area-inset-bottom,0px))]">
                <button
                  type="button"
                  onClick={retakeFromCustomize}
                  className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 font-mono text-xs text-ink underline decoration-rose/55 underline-offset-4 hover:decoration-rose sm:text-sm ${tapBtn}`}
                >
                  <Arrow back />
                  {BOOTH.ui.retakeCustomize}
                </button>
                <button
                  type="button"
                  onClick={proceedToTray}
                  className={`grid min-h-10 shrink-0 grid-cols-[1fr_auto] items-center gap-2 rounded-md border-[1.5px] border-ink bg-paper px-3.5 font-mono text-sm font-semibold tracking-[.12em] text-ink shadow-[3px_4px_0_#32272b] transition-[translate] hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-[1px_1px_0_#32272b] sm:min-w-[10rem] sm:px-4 ${tapBtn}`}
                >
                  {BOOTH.ui.printStrip}
                  <Arrow />
                </button>
              </footer>
            </div>
          )}

          {stage === 'tray' && <div className="grain stage-safe-x relative isolate flex min-h-0 flex-1 flex-col items-center bg-[#f9dce3] pt-6 md:px-5 md:pt-13">
            <div ref={status} tabIndex={-1} role="status" className="relative mb-5 flex min-h-7 items-center gap-2 text-center font-mono text-sm text-muted outline-none sm:mb-7">
              {!ready && <span aria-hidden="true" className="indicator size-2 rounded-full border border-ink" />}
              {ready ? BOOTH.ui.takePrint : BOOTH.ui.printing}
            </div>
            <div className="relative isolate flex w-full max-w-72 flex-1 flex-col items-center">
              <div aria-hidden="true" className="relative z-10 h-3.5 w-full shrink-0 rounded-full border-[1.5px] border-ink bg-[#372832] shadow-[0_3px_0_#cd91a5,inset_0_3px_0_#20181e]" />
              <div className="relative -mt-1 flex w-full flex-1 justify-center overflow-hidden px-4 pb-4">
                {ready ? <button ref={trayStrip} type="button" aria-label={BOOTH.ui.takePrint} onClick={() => setStage('reveal')} className={`my-1 block ${printStripWidth} min-w-0 shrink-0 self-start text-left will-change-transform animate-[print_850ms_both] transition-transform hover:scale-[1.035] ${tapBtn}`}>
                  <KeepsakeFrame date={date} photos={keepsakePhotos} caption={keepsake.stripCaption} template={activeTemplate} filmFilter={filmFilter} />
                </button> : <p className="mt-19 text-center font-note text-2xl text-rose">{BOOTH.ui.printHint}</p>}
              </div>
            </div>
          </div>}

          {stage === 'reveal' && (
            <div className="grain stage-safe-x scroll-touch relative isolate flex min-h-0 flex-1 flex-col gap-2 overflow-x-hidden overflow-y-auto bg-[#f8dce4] py-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] md:gap-3 md:px-7 md:py-4 md:pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
              <header className="grid shrink-0 justify-items-center gap-1.5 pt-0.5 text-center">
                <p className="font-mono text-[11px] tracking-[.085em] text-muted sm:text-xs">{BOOTH.ui.reveal}</p>
                <button
                  type="button"
                  onClick={() => setEditKeepsake(open => !open)}
                  className={`min-h-9 px-1 font-mono text-[10px] tracking-[.14em] text-rose uppercase underline decoration-rose/45 underline-offset-4 sm:min-h-10 sm:text-xs ${tapBtn}`}
                >
                  {editKeepsake ? BOOTH.ui.doneEditing : BOOTH.ui.editKeepsake}
                </button>
              </header>

              {editKeepsake ? (
                <div className="mx-auto grid w-full min-w-0 max-w-lg flex-1 gap-5 pb-2">
                  <div className="grid gap-3 rounded-xl border-[1.5px] border-ink/25 bg-paper/95 p-4 sm:gap-4 sm:p-5">
                    <label className="grid gap-1.5 font-mono text-[10px] uppercase tracking-wide text-muted">
                      Nameplate
                      <input
                        value={keepsake.nameplate}
                        onChange={e => setKeepsake(k => ({ ...k, nameplate: e.target.value }))}
                        className="tap-target h-11 w-full rounded-md border border-ink/20 bg-paper px-3 font-note text-base text-ink outline-none focus:border-ink/45"
                      />
                    </label>
                    <label className="grid gap-1.5 font-mono text-[10px] uppercase tracking-wide text-muted">
                      Strip caption
                      <input
                        value={keepsake.stripCaption}
                        onChange={e => setKeepsake(k => ({ ...k, stripCaption: e.target.value }))}
                        className="tap-target h-11 w-full rounded-md border border-ink/20 bg-paper px-3 font-note text-base text-ink outline-none focus:border-ink/45"
                      />
                    </label>
                    <label className="grid gap-1.5 font-mono text-[10px] uppercase tracking-wide text-muted">
                      Date stamp
                      <input
                        value={date}
                        onChange={e => setDate(e.target.value)}
                        className="tap-target h-11 w-full rounded-md border border-ink/20 bg-paper px-3 font-mono text-sm text-ink outline-none focus:border-ink/45"
                      />
                    </label>
                    <label className="grid gap-1.5 font-mono text-[10px] uppercase tracking-wide text-muted">
                      Note
                      <textarea
                        value={keepsake.noteBody}
                        onChange={e => setKeepsake(k => ({ ...k, noteBody: e.target.value }))}
                        rows={3}
                        className="tap-target w-full resize-none rounded-md border border-ink/20 bg-paper px-3 py-2.5 font-note text-base leading-snug text-ink outline-none focus:border-ink/45"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5">
                    <div className="flex justify-center sm:justify-end">
                      <div className="w-full max-w-[11.25rem] -rotate-2">
                        <KeepsakeFrame
                          date={date}
                          photos={keepsakePhotos}
                          caption={keepsake.stripCaption}
                          template={activeTemplate}
                          filmFilter={filmFilter}
                        />
                      </div>
                    </div>
                    <div className="grain flex w-full min-w-0 max-w-[10.5rem] rotate-2 flex-col items-start justify-self-center rounded-[2px] border-[1.5px] border-ink bg-paper px-3 py-3 text-left shadow-[4px_5px_0_#33262b25] sm:justify-self-start">
                      <Heart className="mb-1.5 size-4 text-rose" />
                      <span className="font-note text-xl leading-none text-rose">{keepsake.noteTo}</span>
                      <span className="my-1.5 block font-note text-base leading-snug text-ink">{keepsake.noteBody}</span>
                      <span className="font-note text-base text-rose">{keepsake.noteFrom}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex w-full min-w-0 flex-1 items-center justify-center px-0.5 py-1">
                  <div
                    className="relative mx-auto flex w-full min-w-0 max-w-full origin-center items-center justify-center overflow-visible rounded-xl border border-ink/10 bg-ink/[0.04] px-4 py-5 sm:px-6 sm:py-6 md:max-w-[26rem]"
                    aria-label="Keepsake cards"
                  >
                    <div
                      aria-hidden="true"
                      className="sparkle-twinkle pointer-events-none absolute top-4 left-4 text-sm text-rose sm:top-5 sm:left-5 sm:text-base"
                    >
                      ✧
                    </div>
                    <div
                      aria-hidden="true"
                      className="sparkle-twinkle sparkle-twinkle-delay pointer-events-none absolute right-4 bottom-4 text-sm text-rose sm:right-5 sm:bottom-5 sm:text-base"
                    >
                      ✦
                    </div>
                    <div className="relative mx-auto h-[13.25rem] w-full min-w-0 max-w-[15.5rem] sm:h-[14rem] sm:max-w-[16.5rem]">
                      <button
                        ref={reveal}
                        type="button"
                        aria-label="Bring photo strip forward"
                        aria-pressed={front === 'strip'}
                        onClick={() => bringFront('strip')}
                        className={`absolute top-1/2 left-1/2 w-[min(42%,6.375rem)] min-w-0 origin-center text-left will-change-transform transition-transform duration-550 ease-spring sm:w-[6.75rem] ${tapBtn} ${front === 'strip' ? 'z-20 -translate-x-[64%] -translate-y-[50%] -rotate-[5deg]' : 'z-10 -translate-x-[68%] -translate-y-[46%] -rotate-[6deg] scale-[0.96]'}`}
                      >
                        <KeepsakeFrame
                          date={date}
                          photos={keepsakePhotos}
                          caption={keepsake.stripCaption}
                          template={activeTemplate}
                          filmFilter={filmFilter}
                        />
                      </button>
                      <button
                        type="button"
                        aria-label="Bring handwritten note forward"
                        aria-pressed={front === 'note'}
                        onClick={() => bringFront('note')}
                        className={`grain absolute top-1/2 left-1/2 flex w-[min(40%,6.125rem)] min-w-0 max-w-full origin-center flex-col items-start rounded-[2px] border-[1.5px] border-ink bg-paper px-2 py-2 text-left shadow-[4px_5px_0_#33262b25] will-change-transform transition-transform duration-550 ease-spring sm:w-[6.5rem] sm:px-2.5 sm:py-2.5 ${tapBtn} ${front === 'note' ? 'z-20 -translate-x-[18%] -translate-y-[50%] rotate-[5deg]' : 'z-10 -translate-x-[6%] -translate-y-[46%] rotate-[6deg] scale-[0.96]'}`}
                      >
                        <Heart className="mb-0.5 size-3 text-rose" />
                        <span className="font-note text-[15px] leading-none text-rose sm:text-base">{keepsake.noteTo}</span>
                        <span className="my-0.5 block font-note text-[12px] leading-snug text-ink sm:text-[13px]">{keepsake.noteBody}</span>
                        <span className="font-note text-[11px] text-rose sm:text-xs">{keepsake.noteFrom}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <footer className="mt-auto grid w-full min-w-0 shrink-0 gap-2.5 border-t border-ink/10 pt-3">
                {!editKeepsake && (
                  <p className="px-1 text-center font-mono text-[11px] leading-snug text-muted sm:text-xs">{BOOTH.ui.revealHint}</p>
                )}
                <div className="flex min-w-0 flex-wrap items-center justify-center gap-x-3 gap-y-2 px-1">
                  <button
                    type="button"
                    onClick={() => { void shareKeepsake() }}
                    className={`inline-flex min-h-9 shrink-0 items-center gap-1 font-mono text-[11px] font-medium text-ink underline decoration-rose/55 underline-offset-4 hover:decoration-rose sm:min-h-10 sm:text-xs ${tapBtn}`}
                  >
                    {BOOTH.ui.shareKeepsake}
                  </button>
                  <button
                    type="button"
                    onClick={() => { void downloadStrip() }}
                    className={`inline-flex min-h-9 shrink-0 items-center gap-1 font-mono text-[11px] font-medium text-ink underline decoration-rose/55 underline-offset-4 hover:decoration-rose sm:min-h-10 sm:text-xs ${tapBtn}`}
                  >
                    {BOOTH.ui.downloadStrip}
                  </button>
                  {isSupabaseConfigured() && (
                    <button
                      type="button"
                      disabled={shareSaveStatus === 'saving'}
                      onClick={() => { void saveAndShareLink() }}
                      aria-busy={shareSaveStatus === 'saving'}
                      className={`inline-flex min-h-9 shrink-0 items-center gap-1 font-mono text-[11px] font-medium text-ink underline decoration-rose/55 underline-offset-4 hover:decoration-rose disabled:cursor-wait disabled:opacity-55 disabled:no-underline sm:min-h-10 sm:text-xs ${shareSaveStatus === 'success' ? 'decoration-emerald-700/70' : ''} ${shareSaveStatus === 'error' ? 'decoration-petal' : ''} ${tapBtn}`}
                    >
                      {shareSaveStatus === 'saving'
                        ? BOOTH.ui.savingShare
                        : shareSaveStatus === 'success'
                          ? BOOTH.ui.saveShareSuccess
                          : shareSaveStatus === 'error'
                            ? BOOTH.ui.saveShareFailed
                            : BOOTH.ui.saveShareLink}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={resetToIntro}
                  className={`inline-flex min-h-9 w-fit shrink-0 items-center gap-1 justify-self-center font-mono text-[11px] text-ink underline decoration-rose/55 underline-offset-4 hover:decoration-rose sm:min-h-10 sm:text-xs ${tapBtn}`}
                >
                  <Arrow back />
                  {BOOTH.ui.retake}
                </button>
              </footer>
            </div>
          )}
        </section>
      </div>

      <footer className="hidden h-9 shrink-0 items-start justify-center gap-2 px-3 pt-1 font-mono text-[10px] tracking-[.12em] text-muted md:flex md:h-12 md:px-0 md:pt-1.5 md:text-sm md:tracking-[.15em]">
        <Heart className="mt-0.5 size-3.5 text-rose" />{BOOTH.footer}
      </footer>
    </main>
  )
}

export default App