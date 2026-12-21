'use client'

import Image from 'next/image'
import { useUser, UserProfile, useClerk } from '@clerk/nextjs'
import { PermissionPanel, disconnectPush } from './permissions'
import { InstallButton } from './install'
import {
  Check,
  Rocket,
  Gamepad2,
  Headphones,
  Terminal,
  Play,
  RotateCcw,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react'
import {
  configureSound,
  previewSound,
  toneOptions,
  ToneKey,
  defaultSound,
  sound,
  startLaunch,
  unlockSound,
  SoundSettings,
} from '@/lib/sound'
import {
  createContext,
  ReactNode,
  useContext,
  useEffect,
  useState,
} from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from './ui/dialog'

const storageKey = 'fuzion-appearance-v1'
const lightThemes = ['Daylight', 'Linen', 'Glacier', 'Matcha']
const themes = [
  'Aurora',
  'Lagoon',
  'Ember',
  'Orchid',
  'Midnight',
  'Daylight',
  'Slate',
  'Pine',
  'Cobalt',
  'Coral',
  'Matcha',
  'Nebula',
  'Linen',
  'Glacier',
  'Cherry',
]
const marks = { Rocket, Gamepad: Gamepad2, Beats: Headphones, Code: Terminal }
const MarkContext = createContext('Classic')
export function BrandMark({
  choice,
  size = 36,
}: {
  choice?: string
  size?: number
}) {
  const selected = useContext(MarkContext)
  const Icon = marks[(choice || selected) as keyof typeof marks]
  return Icon ? (
    <Icon
      className="customMark"
      aria-hidden
      style={{ width: size, height: size }}
    />
  ) : (
    <Image src="/fuzion.svg" alt="" width={size} height={size} priority />
  )
}
const choices = {
  palette: themes,
  wallpaper: [
    'Glow',
    'Stars',
    'Grid',
    'Plain',
    'Prism',
    'Waves',
    'Dots',
    'Orbit',
  ],
  bubble: ['Classic', 'Round', 'Square'],
  textSize: ['Small', 'Medium', 'Large'],
  density: ['Relaxed', 'Compact'],
  surface: ['Glass', 'Solid'],
  intro: ['Ripple', 'Bounce', 'Orbit', 'Glide', 'Off'],
  emblem: ['Classic', ...Object.keys(marks)],
  motion: ['Spring', 'Calm'],
}
type Option = keyof typeof choices
type Preferences = Record<Option, string> & { audio: SoundSettings }
const defaults: Preferences = {
  audio: defaultSound,
  palette: 'Aurora',
  wallpaper: 'Glow',
  bubble: 'Classic',
  textSize: 'Medium',
  density: 'Relaxed',
  surface: 'Glass',
  intro: 'Ripple',
  emblem: 'Classic',
  motion: 'Spring',
}

function readSettings() {
  const result = { ...defaults }
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) || '{}')
    for (const key of Object.keys(choices) as Option[]) {
      if (choices[key].includes(value?.[key])) result[key] = value[key]
    }
    const audio = value?.audio
    if (audio) {
      result.audio = { ...defaultSound, selected: { ...defaultSound.selected } }
      for (const key of Object.keys(toneOptions) as ToneKey[]) {
        const saved = audio.selected?.[key]
        if (
          typeof saved === 'string' &&
          Object.prototype.hasOwnProperty.call(toneOptions[key], saved)
        )
          result.audio.selected[key] = saved
      }
      for (const key of ['enabled', 'interface', 'alerts', 'calls'] as const) {
        if (typeof audio[key] === 'boolean') result.audio[key] = audio[key]
      }
      if (Number.isFinite(audio.volume))
        result.audio.volume = Math.min(100, Math.max(0, audio.volume))
    }
  } catch {
    /* Storage can be disabled in private windows. */
  }
  return result
}

const ShowSettings = createContext<(account?: boolean) => void>(() => {})
export function useSettings() {
  return useContext(ShowSettings)
}
export function SettingsButton() {
  const show = useContext(ShowSettings)
  return (
    <button
      type="button"
      title="Settings"
      aria-label="Settings"
      onClick={() => show()}
    >
      <Settings />
    </button>
  )
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const { user } = useUser()
  const { signOut } = useClerk()
  const [profile, selectProfile] = useState(false)
  const account = profile && !!user
  const [prefs, setPrefs] = useState(defaults)
  const [open, setOpen] = useState(false)
  const [intro, play] = useState(0)
  const [saved, setSaved] = useState(true)
  const [profileColors, colors] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!account || !open) return
    const style = getComputedStyle(
      document.querySelector('main.workspace') || document.documentElement,
    )
    const read = (v: string) => style.getPropertyValue('--' + v).trim()
    if (read('ink'))
      colors({
        colorBackground: read('panel'),
        colorText: read('ink'),
        colorTextSecondary: read('sub'),
        colorInputBackground: read('sky'),
        colorInputText: read('ink'),
        colorPrimary: read('accent'),
        colorDanger: lightThemes.includes(prefs.palette)
          ? '#aa2143'
          : '#ff899b',
      })
  }, [account, open, prefs.palette])
  const [reduced, setReduced] = useState(false)

  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => {
      setReduced(media.matches)
      if (media.matches) play(0)
    }
    update()
    const initial = readSettings()
    configureSound(initial.audio)
    startLaunch()
    setPrefs(initial)
    if (!media.matches && initial.intro !== 'Off') play(1)
    const sync = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) {
        const next = readSettings()
        configureSound(next.audio)
        setPrefs(next)
      }
    }
    window.addEventListener('storage', sync)
    window.addEventListener('pointerdown', unlockSound, true)
    window.addEventListener('pointerup', unlockSound, true)
    window.addEventListener('touchend', unlockSound, true)
    window.addEventListener('keydown', unlockSound, true)
    media.addEventListener('change', update)
    return () => {
      window.removeEventListener('storage', sync)
      window.removeEventListener('pointerdown', unlockSound, true)
      window.removeEventListener('pointerup', unlockSound, true)
      window.removeEventListener('touchend', unlockSound, true)
      window.removeEventListener('keydown', unlockSound, true)
      media.removeEventListener('change', update)
    }
  }, [])

  useEffect(() => {
    if (!intro) return
    if (intro !== 1) sound('launch')
    const dismiss = () => play(0)
    const timer = setTimeout(dismiss, 1500)
    window.addEventListener('keydown', dismiss)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', dismiss)
    }
  }, [intro])

  useEffect(() => {
    // Radix dialogs render outside the main app tree.
    for (const key of Object.keys(choices) as Option[])
      document.documentElement.dataset[key] = prefs[key]
    document.documentElement.dataset.tone = lightThemes.includes(prefs.palette)
      ? 'light'
      : 'dark'
  }, [prefs])

  function change(next: Preferences) {
    configureSound(next.audio)
    setPrefs(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      setSaved(true)
    } catch {
      setSaved(false)
    }
  }

  function options(key: Option, label: string) {
    return (
      <fieldset className="choice">
        <legend>{label}</legend>
        <div
          data-choice={key}
          className={
            key === 'palette'
              ? 'swatches'
              : key === 'wallpaper'
                ? 'segments wallpapers'
                : 'segments'
          }
        >
          {choices[key].map((value) => {
            const selected = prefs[key] === value
            return (
              <button
                key={value}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  change({ ...prefs, [key]: value })
                  if (!selected) sound('switch')
                }}
              >
                {key === 'palette' && (
                  <span data-palette={value} className="swatch">
                    {selected && <Check size={16} />}
                  </span>
                )}
                {key === 'emblem' && <BrandMark size={28} choice={value} />}
                {value}
              </button>
            )
          })}
        </div>
      </fieldset>
    )
  }

  return (
    <MarkContext.Provider value={prefs.emblem}>
      <ShowSettings.Provider
        value={(account = false) => {
          selectProfile(account)
          setOpen(true)
          sound('open')
        }}
      >
        {children}
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent
            className={account ? 'accountShell' : 'fz modal preferences'}
          >
            {user && (
              <nav aria-label="Settings" className="settingPages">
                <button
                  aria-pressed={!account}
                  onClick={() => selectProfile(false)}
                >
                  Preferences
                </button>
                <button
                  aria-pressed={account}
                  onClick={() => selectProfile(true)}
                >
                  Account
                </button>
              </nav>
            )}
            {account ? (
              <>
                <header>
                  <div>
                    <DialogTitle>Account settings</DialogTitle>
                    <DialogDescription>
                      {user.username
                        ? '@' + user.username
                        : 'Profile and security'}
                    </DialogDescription>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await disconnectPush().catch(() => {})
                      await signOut(() => window.location.assign('/sign-in'))
                    }}
                  >
                    Sign out
                  </button>
                </header>
                <div className="profileFrame">
                  <UserProfile
                    routing="virtual"
                    appearance={{ variables: profileColors }}
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <DialogTitle>Make FuZion yours</DialogTitle>
                  <DialogDescription>
                    {saved
                      ? 'Changes save automatically in this browser.'
                      : 'Storage is unavailable. Changes last until you reload.'}
                  </DialogDescription>
                </div>
                <InstallButton />
                {options('palette', 'Theme')}
                {user && (
                  <div>
                    <h3 className="deviceHeading">Device access</h3>
                    <PermissionPanel userId={user.id} />
                  </div>
                )}
                <fieldset className="soundOptions">
                  <legend>Sound effects</legend>
                  <div className="soundVolume">
                    <button
                      type="button"
                      aria-label={
                        prefs.audio.enabled ? 'Mute effects' : 'Enable effects'
                      }
                      onClick={() => {
                        change({
                          ...prefs,
                          audio: {
                            ...prefs.audio,
                            enabled: !prefs.audio.enabled,
                          },
                        })
                        if (!prefs.audio.enabled) unlockSound()
                      }}
                    >
                      {prefs.audio.enabled && prefs.audio.volume ? (
                        <Volume2 />
                      ) : (
                        <VolumeX />
                      )}
                    </button>
                    <input
                      aria-label="Effects volume"
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      disabled={!prefs.audio.enabled}
                      value={prefs.audio.volume}
                      onChange={(e) =>
                        change({
                          ...prefs,
                          audio: {
                            ...prefs.audio,
                            volume: e.target.valueAsNumber,
                          },
                        })
                      }
                    />
                    <output>
                      {prefs.audio.enabled ? prefs.audio.volume + '%' : 'Off'}
                    </output>
                  </div>
                  {(['interface', 'alerts', 'calls'] as const).map(
                    (key, index) => (
                      <div key={key} className="soundRow">
                        <label>
                          <input
                            type="checkbox"
                            checked={prefs.audio[key]}
                            disabled={!prefs.audio.enabled}
                            onChange={(e) =>
                              change({
                                ...prefs,
                                audio: {
                                  ...prefs.audio,
                                  [key]: e.target.checked,
                                },
                              })
                            }
                          />
                          {
                            [
                              'Intro & interactions',
                              'Messages & requests',
                              'Ringtone & call controls',
                            ][index]
                          }
                        </label>
                        <button
                          type="button"
                          aria-label={'Preview ' + key}
                          disabled={
                            !prefs.audio.enabled ||
                            !prefs.audio[key] ||
                            !prefs.audio.volume
                          }
                          onClick={() =>
                            previewSound(
                              key === 'interface'
                                ? 'launch'
                                : key === 'alerts'
                                  ? 'message'
                                  : 'ring',
                            )
                          }
                        >
                          <Play />
                        </button>
                      </div>
                    ),
                  )}
                  <div className="soundPack">
                    {(['message', 'ring', 'launch'] as const).map((key, i) => (
                      <label key={key}>
                        {['Notification', 'Ringtone', 'Intro sound'][i]}
                        <select
                          disabled={!prefs.audio.enabled}
                          value={prefs.audio.selected[key]}
                          onChange={(e) => {
                            change({
                              ...prefs,
                              audio: {
                                ...prefs.audio,
                                selected: {
                                  ...prefs.audio.selected,
                                  [key]: e.target.value,
                                },
                              },
                            })
                            previewSound(key)
                          }}
                        >
                          {Object.entries(toneOptions[key]).map(
                            ([val, label]) => (
                              <option key={val} value={val}>
                                {label}
                              </option>
                            ),
                          )}
                        </select>
                      </label>
                    ))}
                  </div>
                  <small>
                    These sounds play inside FuZion. Your phone controls
                    background alerts and call volume.
                  </small>
                </fieldset>
                <div className="chatPreview" aria-label="Chat preview">
                  <article>
                    <p>Game night?</p>
                  </article>
                  <article className="mine">
                    <p>Count me in! 🎮</p>
                  </article>
                </div>
                {options('wallpaper', 'Chat background')}
                {options('bubble', 'Message shape')}
                {options('textSize', 'Message size')}
                {options('density', 'Spacing')}
                {options('surface', 'Panels')}
                {options('emblem', 'Header & intro icon')}
                {options('motion', 'Transitions')}
                {options('intro', 'Launch animation')}
                {reduced && (
                  <small>
                    Your device’s reduced motion setting pauses the intro.
                  </small>
                )}
                <div className="prefActions">
                  <button
                    disabled={reduced}
                    onClick={() => {
                      setOpen(false)
                      play(Date.now())
                    }}
                  >
                    <Play />
                    Replay intro
                  </button>
                  <button onClick={() => change(defaults)}>
                    <RotateCcw />
                    Reset
                  </button>
                </div>
                <p className="dedication">Made with 💝 for the Community</p>
              </>
            )}
          </DialogContent>
        </Dialog>
        {intro !== 0 && (
          <div
            key={intro}
            className="fzIntro"
            data-launch={prefs.intro}
            aria-hidden="true"
            onClick={() => play(0)}
          >
            <div className="introMark">
              <span />
              <span />
              <BrandMark size={104} />
            </div>
            <strong>FuZion</strong>
          </div>
        )}
      </ShowSettings.Provider>
    </MarkContext.Provider>
  )
}
