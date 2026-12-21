import { useId } from 'react'
import { portraits } from '@/lib/assistant'

const colors = [
  ['#4937b1', '#b090ff', '#85fff5'],
  ['#9b3518', '#ffbe61', '#ffea95'],
  ['#005c8c', '#49ddff', '#a4ffff'],
  ['#12605c', '#65dda6', '#a5ffbc'],
  ['#8c306a', '#ff8ed8', '#ffbff3'],
  ['#94535c', '#ffbaab', '#ffd44e'],
  ['#342e81', '#7a8dff', '#f9bd60'],
  ['#096375', '#8ff5fd', '#bcf8ff'],
  ['#7f1d1d', '#fb8058', '#ffe59d'],
  ['#1854a5', '#5ef3d3', '#67e8f9'],
  ['#682ca2', '#ec99ff', '#fbdf94'],
  ['#285224', '#caf56a', '#c2faad'],
]
export function AIPortrait({ picture }: { picture: number }) {
  const id = useId().replace(/:/g, '')
  const [deep, bright, led] = colors[picture]
  const design = portraits[picture]
  return (
    <svg className="aiPortrait" aria-hidden="true" viewBox="0 0 80 80">
      <defs>
        <linearGradient id={'bg' + id} x2=".8" y2="1">
          <stop stopColor={bright} />
          <stop offset="1" stopColor={deep} />
        </linearGradient>
        <linearGradient id={'shell' + id} x2=".2" y2="1">
          <stop stopColor="white" />
          <stop
            offset=".62"
            stopColor={design === 'Bamboo' ? '#e6fff9' : bright}
          />
          <stop offset="1" stopColor={deep} />
        </linearGradient>
      </defs>
      <rect width="80" height="80" rx="24" fill={'url(#bg' + id + ')'} />
      <circle cx="64" cy="16" r="20" fill="white" opacity=".09" />
      <path
        d="M10 18v8m-4-4h8m54 38v8m-4-4h8"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
        opacity=".7"
      />
      <g
        transform={
          ['Lynx', 'Pixel', 'Frost'].includes(design)
            ? 'rotate(6 40 40)'
            : 'rotate(-6 40 40)'
        }
      >
        <ellipse
          cx="40"
          cy="81"
          rx="26"
          ry="16"
          fill={'url(#shell' + id + ')'}
        />
        <g
          fill={'url(#shell' + id + ')'}
          stroke="#151c42"
          strokeWidth="2.5"
          strokeLinejoin="round"
        >
          {design === 'Ember' && (
            <path
              fill={led}
              d="M24 30Q20 18 32 11L31 19L45 3Q44 12 53 17L56 12Q62 23 53 30Z"
            />
          )}
          {design === 'Wave' && (
            <path d="M16 31Q21 11 43 10L38 16Q49 9 65 16L51 23L65 25L58 39Z" />
          )}
          {design === 'Comet' && (
            <ellipse
              cx="40"
              cy="15"
              rx="24"
              ry="6"
              transform="rotate(-9 40 15)"
              fill="none"
              stroke={led}
              strokeWidth="4"
            />
          )}
          {design === 'Scout' && (
            <>
              <path d="M26 26L17 12M54 26L63 12" strokeWidth="4" />
              <circle fill={led} cx="17" cy="11" r="6" />
              <circle fill={led} cx="63" cy="11" r="6" />
            </>
          )}
          {design === 'Orbit' && (
            <>
              <path d="M40 26V15" />
              <circle cx="40" cy="12" r="5" fill={led} />
              <rect x="6" y="36" width="68" height="19" rx="7" />
            </>
          )}
          {design === 'Lynx' && (
            <path d="M15 40L12 10Q25 13 31 24H49Q60 12 68 10L65 40Z" />
          )}
          {design === 'Echo' && (
            <>
              <path d="M13 44C9 3 71 3 67 44" fill="none" strokeWidth="6" />
              <rect x="5" y="32" width="70" height="26" rx="8" />
            </>
          )}
          {design === 'Bamboo' && (
            <g fill="#192743">
              <circle cx="19" cy="25" r="12" />
              <circle cx="61" cy="25" r="12" />
            </g>
          )}
          {design === 'Pixel' && (
            <path d="M27 25V13H19V6H30V14H36V25M51 25V13H59V6H48V14H42V25" />
          )}
          {design === 'Bloom' && (
            <path
              fill="#95f29c"
              d="M40 28C28 23 20 19 21 9Q38 7 40 21Q44 4 60 7Q60 20 40 28Z"
            />
          )}
          {design === 'Cosmo' && (
            <path fill={led} d="M21 30L16 11L31 19L40 5L49 19L64 11L59 30Z" />
          )}
          {design === 'Frost' && (
            <>
              <ellipse
                cx="28"
                cy="19"
                rx="7"
                ry="17"
                transform="rotate(-19 28 19)"
              />
              <ellipse
                cx="52"
                cy="19"
                rx="7"
                ry="17"
                transform="rotate(19 52 19)"
              />
            </>
          )}
          <rect
            x="12"
            y="22"
            width="56"
            height="44"
            rx={design === 'Pixel' ? 8 : 20}
          />
        </g>
        <rect
          x="18"
          y="30"
          width="44"
          height="29"
          rx={design === 'Pixel' ? 5 : 14}
          fill="#11172e"
        />
        <g stroke={led} strokeLinecap="round" strokeWidth="4" fill="none">
          {design === 'Lynx' ||
          design === 'Echo' ||
          design === 'Wave' ||
          design === 'Scout' ? (
            <path d="M25 45q4-10 8 0m14 0q4-10 8 0" />
          ) : design === 'Pixel' ? (
            <path d="M26 39l6 5-6 4m28-9-6 5 6 4" />
          ) : (
            <path d="M30 40v5m20-5v5" />
          )}
          <path d="M36 49q4 5 8 0" strokeWidth="2.5" />
        </g>
        <path
          d="M24 50h4m24 0h4"
          stroke="#ff98b5"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </g>
    </svg>
  )
}
