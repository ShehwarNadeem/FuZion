import { Cue, renderTone, sampleRate } from './tones'

export const toneOptions = {
  launch: {
    launch: 'Aurora',
    orbit: 'Orbit',
    dawn: 'Daybreak',
    arcade: 'Arcade',
  },
  message: {
    message: 'Crystal',
    droplet: 'Droplet',
    ping: 'Ping',
    pebble: 'Pebble',
  },
  ring: { ring: 'FuZion', signal: 'Signal', drift: 'Drift', blitz: 'Blitz' },
} as const
export type ToneKey = keyof typeof toneOptions
export const defaultSound = {
  enabled: true,
  selected: { message: 'message', launch: 'launch', ring: 'ring' } as Record<
    ToneKey,
    string
  >,
  volume: 45,
  interface: true,
  alerts: true,
  calls: true,
}
export type SoundSettings = typeof defaultSound
type Group = 'interface' | 'alerts' | 'calls'
function group(cue: Cue): Group {
  switch (cue) {
    case 'reply':
    case 'message':
    case 'reminder':
    case 'hydrate':
    case 'friend':
      return 'alerts'
    case 'ring':
    case 'dialing':
    case 'connected':
    case 'ended':
    case 'on':
    case 'off':
      return 'calls'
    default:
      return 'interface'
  }
}
export function previewSound(cue: ToneKey) {
  lastAlert = -Infinity
  for (const tone of Object.keys(toneOptions) as ToneKey[]) stopSound(tone)
  sound(cue)
}
let settings = defaultSound
let context: AudioContext | undefined
let master: GainNode | undefined
const clips = new Map<Cue, AudioBuffer>()
const pending = new Map<Cue, number>()
const playing = new Map<Cue, { node: AudioBufferSourceNode; gain: GainNode }>()
let lastAlert = -Infinity
let launched = false
let launchAt: number | undefined

function enabled(cue: Cue) {
  return settings.enabled && settings.volume > 0 && settings[group(cue)]
}

export function configureSound(value: SoundSettings) {
  settings = value
  if (!enabled('launch')) launchAt = undefined
  playing.forEach((_, cue) => {
    if (!enabled(cue)) stopSound(cue)
  })
  pending.forEach((_, cue) => {
    if (!enabled(cue)) pending.delete(cue)
  })
  if (master && context)
    master.gain.setTargetAtTime(value.volume / 100, context.currentTime, 0.012)
}

function setup() {
  if (!context) {
    const ctx = new AudioContext({ latencyHint: 'interactive' })
    master = ctx.createGain()
    master.gain.value = settings.volume / 100
    master.connect(ctx.destination)
    ctx.onstatechange = () => flushLaunch(ctx)
    context = ctx
  }
  return context
}

// One launch per document, independent of animation and React remounts.
export function startLaunch() {
  if (launched) return
  launched = true
  if (!enabled('launch') || typeof AudioContext === 'undefined') return
  try {
    const ctx = setup()
    // Prepare the waveform before the intro paints, not on the first tap.
    clip('launch', ctx)
    launchAt = performance.now()
    unlockSound()
  } catch {}
}

function flushLaunch(ctx: AudioContext) {
  if (launchAt !== undefined && ctx.state === 'running') {
    const elapsed = (performance.now() - launchAt) / 1000
    launchAt = undefined
    // Resume in sync while the intro notes are playing. A later interaction
    // must never replay the launch motif over a chat or call.
    if (elapsed < 0.65 && !document.hidden) play('launch', ctx, elapsed)
  }
}
export function unlockSound() {
  if (
    !settings.enabled ||
    !settings.volume ||
    typeof AudioContext === 'undefined'
  )
    return
  try {
    const ctx = setup()
    if (ctx.state === 'running') flushLaunch(ctx)
    else
      void ctx
        .resume()
        .then(() => flushLaunch(ctx))
        .catch(() => {})
  } catch {}
}
export function stopSound(cue: Cue) {
  pending.delete(cue)
  const active = playing.get(cue)
  if (!active || !context) return
  playing.delete(cue)
  active.gain.gain.setTargetAtTime(0, context.currentTime, 0.008)
  active.node.stop(context.currentTime + 0.045)
}
export function sound(cue: Cue) {
  if (!enabled(cue) || typeof AudioContext === 'undefined') return
  try {
    const ctx = setup()
    if (ctx.state !== 'running') {
      const start = performance.now()
      pending.set(cue, start)
      void ctx
        .resume()
        .then(() => {
          if (pending.get(cue) !== start) return
          pending.delete(cue)
          if (ctx.state === 'running' && performance.now() - start < 180)
            play(cue, ctx)
        })
        .catch(() => {})
      return
    }
    play(cue, ctx)
  } catch {
    /* Sound is optional, including on devices without an audio output. */
  }
}

function clip(cue: Cue, ctx: AudioContext) {
  if (cue === 'ring' || cue === 'launch' || cue === 'message')
    cue = settings.selected[cue] as Cue
  let buffer = clips.get(cue)
  if (!buffer) {
    const samples = renderTone(cue)
    buffer = ctx.createBuffer(1, samples.length, sampleRate)
    buffer.copyToChannel(samples, 0)
    clips.set(cue, buffer)
  }
  return buffer
}
function play(cue: Cue, ctx: AudioContext, offset = 0) {
  if (!enabled(cue) || !master) return
  if (group(cue) === 'alerts') {
    if (ctx.currentTime - lastAlert < 0.75) return
    lastAlert = ctx.currentTime
  }
  const buffer = clip(cue, ctx)
  stopSound(cue)
  const node = ctx.createBufferSource(),
    gain = ctx.createGain()
  node.buffer = buffer
  node.connect(gain).connect(master)
  node.onended = () => {
    if (playing.get(cue)?.node === node) playing.delete(cue)
    node.disconnect()
    gain.disconnect()
  }
  playing.set(cue, { node, gain })
  if (offset > 0) {
    gain.gain.setValueAtTime(0, ctx.currentTime)
    gain.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.012)
  }
  node.start(0, offset)
}
