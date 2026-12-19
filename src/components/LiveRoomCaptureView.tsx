import { type RefObject, useCallback, useEffect, useMemo, useRef } from 'react'
import LiveRoomCodeChip from '@/components/LiveRoomCodeChip'
import type { LiveRoomParticipant, PeerLinkStatus } from '@/lib/liveRoom'
import { LIVE_ROOM_MAX_PARTICIPANTS } from '@/lib/liveRoom'
import { filmFilterCss, type FilmFilterId } from '@/lib/filmFilters'

type Tile = {
  id: string
  stream: MediaStream | null
  liveFrame: string | null
  linkStatus: PeerLinkStatus
  label: string
  isLocal: boolean
}

function linkPillLabel(status: PeerLinkStatus): string {
  if (status === 'live') return 'Live'
  if (status === 'low-bandwidth') return 'Low-bandwidth'
  return 'Connecting…'
}

function RemoteVideo({
  stream,
  liveFrame,
  linkStatus,
  filter,
  onPlayingChange,
}: {
  stream: MediaStream | null
  liveFrame: string | null
  linkStatus: PeerLinkStatus
  filter: FilmFilterId
  onPlayingChange: (playing: boolean) => void
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const useWebRtc = linkStatus === 'live' && Boolean(stream)
  const showFallback = !useWebRtc && Boolean(liveFrame)

  const tryPlay = useCallback(() => {
    const el = ref.current
    if (!el) return
    void el.play().catch(() => {})
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.srcObject = useWebRtc ? stream : null
    if (useWebRtc && stream) tryPlay()
    return () => {
      el.srcObject = null
    }
  }, [stream, useWebRtc, tryPlay])

  useEffect(() => {
    if (useWebRtc) return
    onPlayingChange(false)
  }, [useWebRtc, onPlayingChange])

  return (
    <>
      {useWebRtc && (
        <video
          ref={ref}
          autoPlay
          playsInline
          muted
          disablePictureInPicture
          onLoadedMetadata={tryPlay}
          onCanPlay={tryPlay}
          onPlaying={() => onPlayingChange(true)}
          onPause={() => onPlayingChange(false)}
          onEmptied={() => onPlayingChange(false)}
          style={{ filter: filmFilterCss(filter) }}
          className="h-full w-full object-cover"
        />
      )}
      {showFallback && (
        <img
          src={liveFrame!}
          alt=""
          className="h-full w-full object-cover"
          style={{ filter: filmFilterCss(filter) }}
        />
      )}
      {!useWebRtc && !showFallback && (
        <div className="grid h-full w-full place-items-center bg-[#141316] font-mono text-[10px] text-paper/45">
          …
        </div>
      )}
    </>
  )
}

function gridClass(count: number): string {
  if (count <= 1) return 'grid-cols-1 grid-rows-1'
  if (count === 2) {
    return 'grid-cols-1 grid-rows-2 max-md:grid-cols-2 max-md:grid-rows-1 max-md:items-stretch'
  }
  if (count <= 4) return 'grid-cols-2 grid-rows-2'
  if (count <= 6) return 'grid-cols-2 grid-rows-3'
  return 'grid-cols-2 grid-rows-4'
}

type LiveRoomCaptureViewProps = {
  localVideoRef: RefObject<HTMLVideoElement | null>
  localStream: MediaStream | null
  mirrorLocal: boolean
  filter: FilmFilterId
  participants: LiveRoomParticipant[]
  remoteStreams: Map<string, MediaStream>
  remoteLiveFrames: Map<string, string>
  peerLinkStatus: Map<string, PeerLinkStatus>
  onRemoteVideoPlaying: (peerId: string, playing: boolean) => void
  userId: string
  isHost: boolean
  shotIndex: number
  shotTotal: number
  count: number | null
  shutterWhite: boolean
  roomCode: string
  onCopyInvite: () => void
  onLeave: () => void
  onStartSequence: () => void
  onCaptureNow: () => void
}

export default function LiveRoomCaptureView({
  localVideoRef,
  localStream,
  mirrorLocal,
  filter,
  participants,
  remoteStreams,
  remoteLiveFrames,
  peerLinkStatus,
  onRemoteVideoPlaying,
  userId,
  isHost,
  shotIndex,
  shotTotal,
  count,
  shutterWhite,
  roomCode,
  onCopyInvite,
  onLeave,
  onStartSequence,
  onCaptureNow,
}: LiveRoomCaptureViewProps) {
  const tiles = useMemo<Tile[]>(() => {
    const ordered =
      participants.length > 0 ? participants : [{ userId, isHost, slot: 1 }]
    return ordered.map(p => {
      const isLocal = p.userId === userId
      const stream = isLocal ? localStream : remoteStreams.get(p.userId) ?? null
      const liveFrame = isLocal ? null : remoteLiveFrames.get(p.userId) ?? null
      const linkStatus: PeerLinkStatus = isLocal
        ? 'live'
        : peerLinkStatus.get(p.userId) ?? 'connecting'
      const label = p.isHost ? 'Host' : `${p.slot}/${LIVE_ROOM_MAX_PARTICIPANTS}`
      return { id: p.userId, stream, liveFrame, linkStatus, label, isLocal }
    })
  }, [participants, remoteStreams, remoteLiveFrames, peerLinkStatus, userId, localStream, isHost])

  const grid = gridClass(tiles.length)
  const twoUp = tiles.length === 2

  return (
    <div className="relative isolate flex min-h-0 flex-1 flex-col overflow-x-hidden bg-[#222025] text-paper">
      <div className="stage-safe-x flex shrink-0 flex-col gap-2 border-b border-paper/15 py-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="shrink-0 whitespace-nowrap font-mono text-[10px] tracking-[.14em] text-paper/80 uppercase">
            Live · {participants.length || 1}/{LIVE_ROOM_MAX_PARTICIPANTS}
          </span>
          <LiveRoomCodeChip
            roomCode={roomCode}
            variant="dark"
            showCopyInvite
            onCopyInvite={onCopyInvite}
          />
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {isHost && count === null && (
            <button
              type="button"
              onClick={onStartSequence}
              className="tap-target rounded border border-paper/40 px-2 py-1 font-mono text-[10px] tracking-[.1em] uppercase"
            >
              Start {shotTotal}-Shot Sequence
            </button>
          )}
          <button
            type="button"
            onClick={onLeave}
            className="tap-target font-mono text-[10px] text-petal underline decoration-petal/50 underline-offset-2"
          >
            Leave Room
          </button>
        </div>
      </div>

      <div className={`grid min-h-0 flex-1 auto-rows-fr gap-1 p-1 ${grid}`}>
        {tiles.map(tile => (
          <div
            key={tile.id}
            className={`relative min-h-0 overflow-hidden rounded-sm bg-black/80 ${
              twoUp ? 'max-md:aspect-[3/4]' : ''
            }`}
          >
            <div className="absolute inset-0 overflow-hidden">
              {tile.isLocal ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  disablePictureInPicture
                  style={{
                    filter: filmFilterCss(filter),
                    transform: mirrorLocal ? 'scaleX(-1)' : undefined,
                  }}
                  className="h-full w-full object-cover"
                />
              ) : (
                <RemoteVideo
                  stream={tile.stream}
                  liveFrame={tile.liveFrame}
                  linkStatus={tile.linkStatus}
                  filter={filter}
                  onPlayingChange={playing => onRemoteVideoPlaying(tile.id, playing)}
                />
              )}
            </div>
            {!tile.isLocal && (
              <span
                className={`pointer-events-none absolute top-1 right-1 z-10 rounded-full px-1.5 py-0.5 font-mono text-[8px] tracking-wide uppercase ${
                  tile.linkStatus === 'live'
                    ? 'bg-[#2d4a38]/90 text-[#b8e0c8]'
                    : tile.linkStatus === 'low-bandwidth'
                      ? 'bg-[#4a3f2d]/90 text-[#f0dfa8]'
                      : 'bg-black/60 text-paper/75'
                }`}
              >
                {linkPillLabel(tile.linkStatus)}
              </span>
            )}
            <span className="pointer-events-none absolute bottom-1 left-1 z-10 rounded bg-black/55 px-1.5 py-0.5 font-mono text-[9px] tracking-wide text-paper">
              {tile.label}
            </span>
          </div>
        ))}
      </div>

      {count !== null && count > 0 && (
        <div className="pointer-events-none absolute inset-0 z-30 grid place-items-center bg-black/35">
          <span className="font-display text-7xl tabular-nums sm:text-8xl">{count}</span>
        </div>
      )}
      {shutterWhite && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[35] bg-white opacity-[0.92]" />
      )}

      {count === null && (
        <div className="stage-safe-x absolute bottom-0 left-0 right-0 z-20 grid gap-2 border-t border-paper/15 bg-[#1a191c]/90 px-0 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]">
          <p className="text-center font-mono text-xs tracking-[.18em]">
            Shot {shotIndex + 1} of {shotTotal}
          </p>
          <button
            type="button"
            onClick={onCaptureNow}
            className="tap-target mx-auto w-full max-w-[16rem] rounded-md border-[1.5px] border-paper bg-paper px-4 py-2.5 font-mono text-xs font-semibold tracking-[.16em] text-ink uppercase"
          >
            Capture Now
          </button>
          {!isHost && (
            <p className="text-center font-mono text-[10px] text-paper/65">Waiting for host to start synced sequence</p>
          )}
        </div>
      )}
    </div>
  )
}