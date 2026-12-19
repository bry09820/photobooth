import type { RealtimeChannel } from '@supabase/supabase-js'
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase'

export const LIVE_ROOM_MAX_PARTICIPANTS = 8

export const LIVE_ROOM_STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
]

export type LiveRoomParticipant = {
  userId: string
  isHost: boolean
  slot: number
}

export type LiveRoomShotFrames = Record<number, Record<string, string>>

export type LiveRoomBroadcast =
  | { type: 'rtc-offer'; from: string; to: string; sdp: RTCSessionDescriptionInit }
  | { type: 'rtc-answer'; from: string; to: string; sdp: RTCSessionDescriptionInit }
  | { type: 'rtc-ice'; from: string; to: string; candidate: RTCIceCandidateInit }
  | { type: 'start-countdown'; from: string; fireAt: number; shotIndex: number }
  | { type: 'captured-frame'; from: string; shotIndex: number; dataUrl: string }

export type LiveRoomState = {
  roomCode: string
  userId: string
  isHost: boolean
  participants: LiveRoomParticipant[]
  participantCount: number
  remoteStreams: Map<string, MediaStream>
  shotFrames: LiveRoomShotFrames
  joined: boolean
  error: string | null
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
}

export function isValidRoomCode(code: string): boolean {
  return /^[A-Z0-9]{6}$/.test(code)
}

export function generateRoomCode(): string {
  let code = ''
  const bytes = new Uint8Array(6)
  crypto.getRandomValues(bytes)
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[bytes[i]! % CODE_CHARS.length]
  }
  return code
}

export function getOrCreateLiveUserId(): string {
  const key = 'photobooth-live-user-id'
  try {
    const existing = sessionStorage.getItem(key)
    if (existing) return existing
    const id = crypto.randomUUID()
    sessionStorage.setItem(key, id)
    return id
  } catch {
    return crypto.randomUUID()
  }
}

export function roomInviteUrl(roomCode: string): string {
  const url = new URL(window.location.href)
  url.searchParams.set('room', roomCode)
  url.searchParams.delete('strip')
  return url.toString()
}

export function setRoomQueryParam(roomCode: string | null) {
  const url = new URL(window.location.href)
  if (roomCode) url.searchParams.set('room', roomCode)
  else url.searchParams.delete('room')
  window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
}

type PresenceMeta = {
  userId: string
  isHost: boolean
}

type Listener = (state: LiveRoomState) => void

function sortParticipants(metas: PresenceMeta[]): LiveRoomParticipant[] {
  const unique = new Map<string, PresenceMeta>()
  for (const m of metas) unique.set(m.userId, m)
  const list = [...unique.values()].sort((a, b) => a.userId.localeCompare(b.userId))
  return list.map((m, index) => ({
    userId: m.userId,
    isHost: m.isHost,
    slot: index + 1,
  }))
}

function shouldInitiateConnection(selfId: string, peerId: string): boolean {
  return selfId < peerId
}

export class LiveRoomSession {
  private channel: RealtimeChannel | null = null
  private localStream: MediaStream | null = null
  private peers = new Map<string, RTCPeerConnection>()
  private listeners = new Set<Listener>()
  private state: LiveRoomState
  private onSyncedCountdown: ((fireAt: number, shotIndex: number) => void) | null = null

  constructor(userId: string) {
    this.state = {
      roomCode: '',
      userId,
      isHost: false,
      participants: [],
      participantCount: 0,
      remoteStreams: new Map(),
      shotFrames: {},
      joined: false,
      error: null,
    }
  }

  getState(): LiveRoomState {
    return this.state
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    listener(this.state)
    return () => this.listeners.delete(listener)
  }

  private emit() {
    const snapshot = {
      ...this.state,
      remoteStreams: new Map(this.state.remoteStreams),
      shotFrames: { ...this.state.shotFrames },
      participants: [...this.state.participants],
    }
    for (const listener of this.listeners) listener(snapshot)
  }

  private patch(partial: Partial<LiveRoomState>) {
    this.state = { ...this.state, ...partial }
    this.emit()
  }

  setSyncedCountdownHandler(handler: ((fireAt: number, shotIndex: number) => void) | null) {
    this.onSyncedCountdown = handler
  }

  attachLocalStream(stream: MediaStream | null) {
    this.localStream = stream
    for (const pc of this.peers.values()) {
      const senders = pc.getSenders()
      const videoTrack = stream?.getVideoTracks()[0] ?? null
      const audioTrack = stream?.getAudioTracks()[0] ?? null
      const videoSender = senders.find(s => s.track?.kind === 'video')
      const audioSender = senders.find(s => s.track?.kind === 'audio')
      if (videoSender) void videoSender.replaceTrack(videoTrack)
      else if (videoTrack) pc.addTrack(videoTrack, stream!)
      if (audioSender) void audioSender.replaceTrack(audioTrack)
    }
  }

  private broadcast(payload: LiveRoomBroadcast) {
    void this.channel?.send({
      type: 'broadcast',
      event: 'live-room',
      payload,
    })
  }

  private handleBroadcast(payload: LiveRoomBroadcast) {
    if (!payload || typeof payload !== 'object') return
    switch (payload.type) {
      case 'rtc-offer':
        if (payload.to === this.state.userId) void this.handleOffer(payload.from, payload.sdp)
        break
      case 'rtc-answer':
        if (payload.to === this.state.userId) void this.handleAnswer(payload.from, payload.sdp)
        break
      case 'rtc-ice':
        if (payload.to === this.state.userId) void this.handleIce(payload.from, payload.candidate)
        break
      case 'start-countdown':
        this.onSyncedCountdown?.(payload.fireAt, payload.shotIndex)
        break
      case 'captured-frame': {
        const shot = payload.shotIndex
        const prev = this.state.shotFrames[shot] ?? {}
        this.patch({
          shotFrames: {
            ...this.state.shotFrames,
            [shot]: { ...prev, [payload.from]: payload.dataUrl },
          },
        })
        break
      }
    }
  }

  private refreshPresence(presenceState: Record<string, PresenceMeta[]>) {
    const metas: PresenceMeta[] = []
    for (const key of Object.keys(presenceState)) {
      const entries = presenceState[key]
      if (!entries?.length) continue
      const meta = entries[entries.length - 1]
      if (meta?.userId) metas.push(meta)
    }
    const participants = sortParticipants(metas)
    const participantCount = participants.length
    this.patch({ participants, participantCount })

    const peerIds = participants.map(p => p.userId).filter(id => id !== this.state.userId)
    for (const peerId of peerIds) {
      if (!this.peers.has(peerId)) void this.ensurePeer(peerId)
    }
    for (const existing of [...this.peers.keys()]) {
      if (!peerIds.includes(existing)) this.closePeer(existing)
    }
  }

  private async ensurePeer(peerId: string) {
    if (this.peers.has(peerId) || peerId === this.state.userId) return

    const pc = new RTCPeerConnection({ iceServers: LIVE_ROOM_STUN_SERVERS })
    this.peers.set(peerId, pc)

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        pc.addTrack(track, this.localStream)
      }
    }

    pc.ontrack = event => {
      const stream = event.streams[0]
      if (!stream) return
      const next = new Map(this.state.remoteStreams)
      next.set(peerId, stream)
      this.patch({ remoteStreams: next })
    }

    pc.onicecandidate = event => {
      if (!event.candidate) return
      this.broadcast({
        type: 'rtc-ice',
        from: this.state.userId,
        to: peerId,
        candidate: event.candidate.toJSON(),
      })
    }

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.closePeer(peerId)
      }
    }

    if (shouldInitiateConnection(this.state.userId, peerId)) {
      try {
        const offer = await pc.createOffer()
        await pc.setLocalDescription(offer)
        this.broadcast({
          type: 'rtc-offer',
          from: this.state.userId,
          to: peerId,
          sdp: offer,
        })
      } catch (error) {
        console.error('[liveRoom] offer failed', error)
      }
    }
  }

  private async handleOffer(from: string, sdp: RTCSessionDescriptionInit) {
    await this.ensurePeer(from)
    const pc = this.peers.get(from)
    if (!pc) return
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(sdp))
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      this.broadcast({
        type: 'rtc-answer',
        from: this.state.userId,
        to: from,
        sdp: answer,
      })
    } catch (error) {
      console.error('[liveRoom] answer failed', error)
    }
  }

  private async handleAnswer(from: string, sdp: RTCSessionDescriptionInit) {
    const pc = this.peers.get(from)
    if (!pc) return
    try {
      await pc.setRemoteDescription(new RTCSessionDescription(sdp))
    } catch (error) {
      console.error('[liveRoom] set remote answer failed', error)
    }
  }

  private async handleIce(from: string, candidate: RTCIceCandidateInit) {
    const pc = this.peers.get(from)
    if (!pc || !candidate) return
    try {
      await pc.addIceCandidate(new RTCIceCandidate(candidate))
    } catch {
      /* ignore stale ice */
    }
  }

  private closePeer(peerId: string) {
    const pc = this.peers.get(peerId)
    if (pc) {
      pc.ontrack = null
      pc.onicecandidate = null
      pc.close()
      this.peers.delete(peerId)
    }
    const next = new Map(this.state.remoteStreams)
    next.delete(peerId)
    this.patch({ remoteStreams: next })
  }

  async createRoom(roomCode: string): Promise<{ ok: true } | { ok: false; reason: string }> {
    return this.joinRoom(roomCode, { asHost: true })
  }

  async joinRoom(
    rawCode: string,
    options: { asHost?: boolean } = {},
  ): Promise<{ ok: true } | { ok: false; reason: string }> {
    if (!isSupabaseConfigured()) {
      return { ok: false, reason: 'Supabase is not configured for live rooms.' }
    }

    const roomCode = normalizeRoomCode(rawCode)
    if (!isValidRoomCode(roomCode)) {
      return { ok: false, reason: 'Enter a valid 6-character room code.' }
    }

    await this.leaveRoom()

    const supabase = getSupabase()
    const channelName = `room:${roomCode}`
    const isHost = Boolean(options.asHost)

    return new Promise(resolve => {
      let settled = false
      const finish = (result: { ok: true } | { ok: false; reason: string }) => {
        if (settled) return
        settled = true
        resolve(result)
      }

      const channel = supabase.channel(channelName, {
        config: {
          presence: { key: this.state.userId },
          broadcast: { self: false },
        },
      })

      channel
        .on('broadcast', { event: 'live-room' }, ({ payload }) => {
          this.handleBroadcast(payload as LiveRoomBroadcast)
        })
        .on('presence', { event: 'sync' }, () => {
          const state = channel.presenceState<PresenceMeta>()
          this.refreshPresence(state as Record<string, PresenceMeta[]>)
          const count = this.state.participantCount
          const selfPresent = this.state.participants.some(p => p.userId === this.state.userId)
          if (!selfPresent && count >= LIVE_ROOM_MAX_PARTICIPANTS) {
            void channel.unsubscribe()
            this.channel = null
            finish({ ok: false, reason: `Room is full (${LIVE_ROOM_MAX_PARTICIPANTS}/${LIVE_ROOM_MAX_PARTICIPANTS})` })
            return
          }
          if (!this.state.joined && count > 0) {
            this.patch({
              joined: true,
              roomCode,
              isHost,
              error: null,
            })
            setRoomQueryParam(roomCode)
            finish({ ok: true })
          }
        })
        .subscribe(async status => {
          if (status !== 'SUBSCRIBED') return

          const trackState = channel.presenceState<PresenceMeta>() as Record<string, PresenceMeta[]>
          const existing = Object.keys(trackState).length
          if (existing >= LIVE_ROOM_MAX_PARTICIPANTS && !options.asHost) {
            const alreadyIn = Object.values(trackState).some(entries =>
              entries?.some(e => e.userId === this.state.userId),
            )
            if (!alreadyIn) {
              await channel.unsubscribe()
              finish({ ok: false, reason: `Room is full (${LIVE_ROOM_MAX_PARTICIPANTS}/${LIVE_ROOM_MAX_PARTICIPANTS})` })
              return
            }
          }

          const presencePayload: PresenceMeta = {
            userId: this.state.userId,
            isHost,
          }
          const trackStatus = await channel.track(presencePayload)
          if (trackStatus !== 'ok') {
            finish({ ok: false, reason: 'Could not join room. Try again.' })
            return
          }

          this.channel = channel
          this.patch({ roomCode, isHost, error: null })

          window.setTimeout(() => {
            if (!settled) {
              this.patch({ joined: true })
              setRoomQueryParam(roomCode)
              finish({ ok: true })
            }
          }, 1200)
        })
    })
  }

  broadcastCountdown(shotIndex: number, leadMs = 3200) {
    if (!this.state.isHost) return
    const fireAt = Date.now() + leadMs
    this.broadcast({
      type: 'start-countdown',
      from: this.state.userId,
      fireAt,
      shotIndex,
    })
    this.onSyncedCountdown?.(fireAt, shotIndex)
  }

  publishCapturedFrame(shotIndex: number, dataUrl: string) {
    const compressed = dataUrl
    this.broadcast({
      type: 'captured-frame',
      from: this.state.userId,
      shotIndex,
      dataUrl: compressed,
    })
    const prev = this.state.shotFrames[shotIndex] ?? {}
    this.patch({
      shotFrames: {
        ...this.state.shotFrames,
        [shotIndex]: { ...prev, [this.state.userId]: dataUrl },
      },
    })
  }

  getFramesForShot(shotIndex: number): Record<string, string> {
    return { ...(this.state.shotFrames[shotIndex] ?? {}) }
  }

  async leaveRoom() {
    for (const peerId of [...this.peers.keys()]) this.closePeer(peerId)
    if (this.channel) {
      await this.channel.untrack()
      await this.channel.unsubscribe()
      this.channel = null
    }
    this.localStream = null
    this.patch({
      roomCode: '',
      isHost: false,
      participants: [],
      participantCount: 0,
      remoteStreams: new Map(),
      shotFrames: {},
      joined: false,
      error: null,
    })
    setRoomQueryParam(null)
  }

  destroy() {
    void this.leaveRoom()
    this.listeners.clear()
    this.onSyncedCountdown = null
  }
}