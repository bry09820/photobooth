export class BoothAudio {
  private context: AudioContext | null = null
  private muted = true
  private printNodes: OscillatorNode[] = []
  private printGain: GainNode | null = null

  isMuted() {
    return this.muted
  }

  setMuted(muted: boolean) {
    this.muted = muted
    if (muted) this.stopPrintWhir()
  }

  toggleMuted() {
    this.setMuted(!this.muted)
    return this.muted
  }

  private ensureContext() {
    if (typeof window === 'undefined') return null
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return null
    if (!this.context) this.context = new AudioCtx()
    if (this.context.state === 'suspended') void this.context.resume()
    return this.context
  }

  prime() {
    this.ensureContext()
  }

  playShutter() {
    if (this.muted) return
    const ctx = this.ensureContext()
    if (!ctx) return
    const now = ctx.currentTime

    const click = ctx.createOscillator()
    const clickGain = ctx.createGain()
    click.type = 'square'
    click.frequency.setValueAtTime(920, now)
    click.frequency.exponentialRampToValueAtTime(120, now + 0.04)
    clickGain.gain.setValueAtTime(0.0001, now)
    clickGain.gain.exponentialRampToValueAtTime(0.12, now + 0.003)
    clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05)
    click.connect(clickGain).connect(ctx.destination)
    click.start(now)
    click.stop(now + 0.06)

    const noiseBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.03), ctx.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    const noise = ctx.createBufferSource()
    noise.buffer = noiseBuffer
    const noiseGain = ctx.createGain()
    noiseGain.gain.setValueAtTime(0.05, now)
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03)
    noise.connect(noiseGain).connect(ctx.destination)
    noise.start(now)
    noise.stop(now + 0.035)
  }

  startPrintWhir() {
    if (this.muted) return
    const ctx = this.ensureContext()
    if (!ctx || this.printGain) return
    const now = ctx.currentTime
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.035, now + 0.12)
    gain.connect(ctx.destination)
    this.printGain = gain

    const motor = ctx.createOscillator()
    motor.type = 'sawtooth'
    motor.frequency.setValueAtTime(58, now)
    motor.frequency.linearRampToValueAtTime(74, now + 1.8)
    motor.connect(gain)
    motor.start(now)
    this.printNodes = [motor]
  }

  stopPrintWhir() {
    const ctx = this.context
    if (!ctx || !this.printGain) return
    const now = ctx.currentTime
    this.printGain.gain.cancelScheduledValues(now)
    this.printGain.gain.setValueAtTime(this.printGain.gain.value, now)
    this.printGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2)
    for (const node of this.printNodes) {
      try {
        node.stop(now + 0.22)
      } catch {
        // already stopped
      }
    }
    this.printNodes = []
    this.printGain = null
  }

  playCardFlip() {
    if (this.muted) return
    const ctx = this.ensureContext()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(240, now)
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.14)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.07, now + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16)
    osc.connect(gain).connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.17)
  }
}