import LiveRoomCodeChip from '@/components/LiveRoomCodeChip'

export default function LiveRoomStageBanner({
  roomCode,
  participantCount,
  onCopyInvite,
}: {
  roomCode: string
  participantCount: number
  onCopyInvite: () => void
}) {
  return (
    <div className="stage-safe-x flex shrink-0 flex-wrap items-center justify-center gap-2 border-b border-ink/12 bg-[#eef6fb] px-0 py-2">
      <span className="font-mono text-[10px] tracking-[.12em] text-[#4a6575] uppercase">
        Live room · {participantCount}/8
      </span>
      <LiveRoomCodeChip
        roomCode={roomCode}
        variant="light"
        showCopyInvite
        onCopyInvite={onCopyInvite}
      />
    </div>
  )
}