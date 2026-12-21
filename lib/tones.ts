// Each voice is a glassy pluck with a short, brighter overtone.
// Notes share a D major pentatonic scale, with the launch motif echoed on calls.
type Note = [
  start: number,
  hz: number,
  seconds: number,
  level: number,
  glide?: number,
]
const D = 293.66,
  E = 329.63,
  F = 369.99,
  A = 440
export const score = {
  reply: [
    [0, A, 0.14, 0.105, -0.12],
    [0.063, E * 2, 0.24, 0.085],
  ],
  bookmark: [
    [0, F * 2, 0.13, 0.09],
    [0.08, A * 2, 0.23, 0.07],
  ],
  orbit: [
    [0, D / 2, 1.25, 0.19],
    [0.1, F, 1, 0.15],
    [0.22, A, 0.97, 0.13],
    [0.36, E * 2, 0.9, 0.12],
    [0.55, D * 2, 0.68, 0.11],
  ],
  dawn: [
    [0, A / 2, 1.15, 0.16],
    [0.06, D, 1.02, 0.16],
    [0.22, E, 0.84, 0.15],
    [0.36, F, 0.85, 0.15],
    [0.52, A, 0.87, 0.125],
  ],
  arcade: [
    [0, D, 0.19, 0.12],
    [0.09, A, 0.2, 0.14],
    [0.18, D * 2, 0.22, 0.16],
    [0.3, F * 2, 0.22, 0.14],
    [0.47, A * 2, 0.45, 0.12],
    [0.65, D * 2, 0.48, 0.13],
  ],
  droplet: [
    [0, D * 2, 0.36, 0.175, -0.45],
    [0.14, A * 2, 0.38, 0.125, -0.27],
  ],
  ping: [
    [0, E * 2, 0.52, 0.18],
    [0, A * 2, 0.4, 0.08],
  ],
  pebble: [
    [0, D, 0.23, 0.22, 0.35],
    [0.095, F, 0.24, 0.13, -0.16],
  ],
  signal: [
    [0, A, 0.58, 0.16],
    [0, E * 2, 0.54, 0.11],
    [0.3, F, 0.42, 0.16],
    [0.65, A, 0.59, 0.16],
    [0.65, E * 2, 0.6, 0.12],
  ],
  drift: [
    [0, D, 0.82, 0.17],
    [0.22, F, 0.83, 0.15],
    [0.45, A, 0.82, 0.15],
    [0.74, D * 2, 0.78, 0.14],
  ],
  blitz: [
    [0, E * 2, 0.2, 0.13],
    [0.1, D * 2, 0.22, 0.17],
    [0.21, A, 0.25, 0.16],
    [0.54, E * 2, 0.2, 0.13],
    [0.64, D * 2, 0.22, 0.17],
    [0.75, A, 0.26, 0.17],
  ],
  save: [
    [0, F, 0.16, 0.11],
    [0.07, A, 0.21, 0.1],
  ],
  project: [
    [0, D, 0.17, 0.1],
    [0.05, E, 0.14, 0.09],
    [0.11, F, 0.22, 0.09],
  ],
  reminder: [
    [0, E * 2, 0.45, 0.12],
    [0.2, A, 0.3, 0.16],
    [0.4, E * 2, 0.5, 0.12],
  ],
  hydrate: [
    [0, D, 0.17, 0.12, -0.4],
    [0.12, F * 2, 0.23, 0.12, -0.23],
  ],
  launch: [
    [0, D / 2, 1.25, 0.17, -0.03],
    [0.04, D, 1.17, 0.18],
    [0.13, A, 1, 0.15],
    [0.28, F * 2, 0.95, 0.13],
    [0.48, E * 2, 0.74, 0.09],
    [0.64, A * 2, 0.67, 0.065],
  ],
  open: [
    [0, D, 0.13, 0.14, -0.2],
    [0.034, A, 0.16, 0.08, -0.1],
  ],
  close: [[0, F, 0.13, 0.115, 0.24]],
  switch: [[0, A, 0.115, 0.115, -0.19]],
  send: [
    [0, F, 0.18, 0.14, -0.23],
    [0.055, D * 2, 0.2, 0.11, -0.12],
  ],
  sticker: [
    [0, A, 0.17, 0.14, -0.27],
    [0.06, F * 2, 0.18, 0.105, -0.16],
    [0.12, A * 2, 0.22, 0.08, -0.1],
  ],
  message: [
    [0, A, 0.34, 0.19],
    [0.1, F * 2, 0.47, 0.145],
  ],
  friend: [
    [0, D, 0.33, 0.14],
    [0.08, F, 0.34, 0.14],
    [0.17, A, 0.46, 0.14],
  ],
  ring: [
    [0, D, 0.49, 0.19],
    [0.09, A, 0.43, 0.17],
    [0.185, D * 2, 0.54, 0.18],
    [0.55, A, 0.42, 0.16],
    [0.65, F * 2, 0.55, 0.14],
  ],
  dialing: [
    [0, D, 0.67, 0.11],
    [0, F, 0.67, 0.08],
  ],
  connected: [
    [0, F, 0.21, 0.135],
    [0.085, A, 0.28, 0.14],
  ],
  ended: [
    [0, A, 0.21, 0.14],
    [0.085, D, 0.3, 0.13],
  ],
  on: [[0, A, 0.14, 0.1, -0.25]],
  off: [[0, D, 0.14, 0.1, 0.25]],
} satisfies Record<string, Note[]>

export type Cue = keyof typeof score
export const sampleRate = 32000

export function renderTone(cue: Cue) {
  const notes: Note[] = score[cue]
  const end = Math.max(...notes.map(([start, , length]) => start + length))
  const wave = new Float32Array(Math.ceil((end + 0.09) * sampleRate))
  const attack = ['launch', 'orbit', 'dawn'].includes(cue) ? 0.051 : 0.009
  for (const [start, hz, duration, level, bend = 0] of notes) {
    const offset = Math.round(start * sampleRate)
    for (let i = 0; i < duration * sampleRate; i++) {
      const t = i / sampleRate
      const phase =
        2 * Math.PI * hz * (t + bend * 0.042 * (1 - Math.exp(-t / 0.042)))
      const envelope =
        Math.min(1, t / attack) *
        Math.exp((-4.1 * t) / duration) *
        Math.min(1, (duration - t) / 0.035)
      const tone =
        Math.sin(phase) +
        0.18 * Math.exp(-10 * t) * Math.sin(phase * 2.002) +
        0.06 * Math.exp(-16 * t) * Math.sin(phase * 3.008)
      const sample = level * envelope * tone
      wave[offset + i] += sample
      if (duration > 0.3) wave[offset + i + 2048] += sample * 0.125
    }
  }
  return wave
}
