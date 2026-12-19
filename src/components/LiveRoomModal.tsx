import { useEffect, useState } from 'react'
import {
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  roomInviteUrl,
} from '@/lib/liveRoom'
import { copyTextToClipboard } from '@/lib/photobooth'
import { isSupabaseConfigured } from '@/lib/supabase'

type LiveRoomModalProps = {
  open: boolean
  onClose: () => void
  onCreateRoom: (code: string) => Promise<{ ok: boolean; message?: string }>
  onJoinRoom: (code: string) => Promise<{ ok: boolean; message?: string }>
  initialCode?: string
}

export default function LiveRoomModal({
  open,
  onClose,
  onCreateRoom,
  onJoinRoom,
  initialCode = '',
}: LiveRoomModalProps) {
  const [joinCode, setJoinCode] = useState(initialCode)
  const [createdCode, setCreatedCode] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) {
      setJoinCode(normalizeRoomCode(initialCode))
      setCreatedCode(null)
      setError('')
    }
  }, [open, initialCode])

  if (!open) return null

  const supabaseReady = isSupabaseConfigured()

  async function handleCreate() {
    setBusy(true)
    setError('')
    const code = generateRoomCode()
    const result = await onCreateRoom(code)
    setBusy(false)
    if (result.ok) setCreatedCode(code)
    else setError(result.message ?? 'Could not create room.')
  }

  async function handleJoin() {
    const code = normalizeRoomCode(joinCode)
    if (!isValidRoomCode(code)) {
      setError('Enter a valid 6-character code.')
      return
    }
    setBusy(true)
    setError('')
    const result = await onJoinRoom(code)
    setBusy(false)
    if (!result.ok) setError(result.message ?? 'Could not join room.')
  }

  async function copyInvite() {
    if (!createdCode) return
    try {
      await copyTextToClipboard(roomInviteUrl(createdCode))
    } catch {
      setError('Could not copy link.')
    }
  }

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-ink/45 px-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-labelledby="live-room-title"
        className="grain relative w-full max-w-sm rounded-[14px] border-[1.5px] border-ink bg-paper p-4 shadow-[6px_7px_0_#ead1d1] sm:p-5"
      >
        <h2 id="live-room-title" className="text-center font-mono text-xs font-semibold tracking-[.14em] uppercase">
          Live Booth Room
        </h2>
        <p className="mt-1.5 text-center font-mono text-[11px] leading-snug text-muted">
          Up to 8 friends · synced shots · live feeds
        </p>

        {!supabaseReady && (
          <p role="alert" className="mt-3 rounded-md border border-rose/40 bg-petal/40 px-3 py-2 font-mono text-[11px] text-rose">
            Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable live rooms.
          </p>
        )}

        <div className="mt-4 grid gap-3">
          <button
            type="button"
            disabled={!supabaseReady || busy}
            onClick={() => { void handleCreate() }}
            className="tap-target rounded-md border-[1.5px] border-ink bg-petal px-3 py-2.5 font-mono text-xs font-semibold tracking-[.12em] uppercase disabled:opacity-50"
          >
            Create Room
          </button>

          {createdCode && (
            <div className="grid gap-2 rounded-md border border-ink/20 bg-paper/80 px-3 py-2.5 text-center">
              <p className="font-mono text-[10px] tracking-[.12em] text-muted uppercase">Your code</p>
              <p className="font-mono text-2xl font-semibold tracking-[.2em]">{createdCode}</p>
              <button
                type="button"
                onClick={() => { void copyInvite() }}
                className="tap-target mx-auto font-mono text-[11px] text-ink underline decoration-rose/55 underline-offset-4"
              >
                Copy Invite Link
              </button>
            </div>
          )}

          <div className="grid gap-2 border-t border-ink/15 pt-3">
            <label className="font-mono text-[10px] font-semibold tracking-[.14em] text-muted uppercase">Join Room</label>
            <input
              value={joinCode}
              onChange={e => setJoinCode(normalizeRoomCode(e.target.value))}
              maxLength={6}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              placeholder="BOOTH7"
              className="tap-target rounded-md border border-ink/25 bg-paper px-3 py-2 text-center font-mono text-lg tracking-[.18em] uppercase outline-none focus-visible:border-ink"
            />
            <button
              type="button"
              disabled={!supabaseReady || busy}
              onClick={() => { void handleJoin() }}
              className="tap-target rounded-md border-[1.5px] border-ink bg-paper px-3 py-2 font-mono text-xs font-semibold tracking-[.12em] uppercase shadow-[2px_3px_0_#32272b33] disabled:opacity-50"
            >
              Join
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-3 text-center font-mono text-[11px] text-rose">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={onClose}
          className="tap-target mx-auto mt-4 block font-mono text-[11px] text-muted underline decoration-ink/30 underline-offset-4"
        >
          Close
        </button>
      </div>
    </div>
  )
}