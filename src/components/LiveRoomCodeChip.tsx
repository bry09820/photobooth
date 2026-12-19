import { useState } from 'react'
import { copyTextToClipboard } from '@/lib/photobooth'

type LiveRoomCodeChipProps = {
  roomCode: string
  variant?: 'dark' | 'light'
  showCopyInvite?: boolean
  onCopyInvite?: () => void
  className?: string
}

export default function LiveRoomCodeChip({
  roomCode,
  variant = 'light',
  showCopyInvite = false,
  onCopyInvite,
  className = '',
}: LiveRoomCodeChipProps) {
  const [copied, setCopied] = useState(false)

  const shell =
    variant === 'dark'
      ? 'border-paper/45 bg-[#1a191c]/90 text-paper hover:bg-[#252428]'
      : 'border-ink/25 bg-paper/90 text-ink hover:bg-paper'

  async function copyCode() {
    try {
      await copyTextToClipboard(roomCode)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      /* ignore */
    }
  }

  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${className}`}>
      <button
        type="button"
        onClick={() => { void copyCode() }}
        title="Copy room code"
        className={`tap-target shrink-0 rounded-md border px-2 py-1 font-mono text-[10px] font-semibold tracking-[.12em] uppercase transition-colors sm:text-[11px] ${shell}`}
      >
        {copied ? (
          <span className="text-petal">Copied!</span>
        ) : (
          <>
            <span className="opacity-70">Code:</span>{' '}
            <span className="tabular-nums tracking-[.18em]">{roomCode}</span>
          </>
        )}
      </button>
      {showCopyInvite && onCopyInvite && (
        <button
          type="button"
          onClick={onCopyInvite}
          className={`tap-target shrink-0 font-mono text-[10px] underline underline-offset-2 ${
            variant === 'dark' ? 'decoration-paper/40 text-paper/90' : 'decoration-rose/50 text-muted'
          }`}
        >
          Copy Invite
        </button>
      )}
    </div>
  )
}