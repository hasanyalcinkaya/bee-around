/**
 * Small flat flags for the language menu, drawn inline so they need no
 * request and stay crisp at any size. English uses the United Kingdom flag
 * and Portuguese the flag of Portugal. Simplified for 20 × 14 px: no coats
 * of arms, and the Union Jack's offset diagonals are drawn straight.
 */
import type { ReactNode } from 'react'
import type { UiLanguage } from '../i18n/uiText'

const W = 30
const H = 20

/** A five-pointed star centred at (cx, cy), one point towards `angle`. */
const star = (cx: number, cy: number, outer: number, angle: number) => {
  const inner = outer * 0.382
  const points: string[] = []
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner
    const a = ((angle + i * 36) * Math.PI) / 180
    points.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`)
  }
  return points.join(' ')
}

const vertical = (a: string, b: string, c: string) => (
  <>
    <rect width={W / 3} height={H} fill={a} />
    <rect x={W / 3} width={W / 3} height={H} fill={b} />
    <rect x={(2 * W) / 3} width={W / 3} height={H} fill={c} />
  </>
)

const FLAGS: Record<UiLanguage, ReactNode> = {
  en: (
    <svg viewBox="0 0 60 30" preserveAspectRatio="xMidYMid slice">
      <rect width="60" height="30" fill="#012169" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#C8102E" strokeWidth="2.5" />
      <path d="M30,0 V30 M0,15 H60" stroke="#fff" strokeWidth="10" />
      <path d="M30,0 V30 M0,15 H60" stroke="#C8102E" strokeWidth="6" />
    </svg>
  ),
  fr: <svg viewBox={`0 0 ${W} ${H}`}>{vertical('#002654', '#fff', '#CE1126')}</svg>,
  es: (
    <svg viewBox={`0 0 ${W} ${H}`}>
      <rect width={W} height={H} fill="#AA151B" />
      <rect y={H / 4} width={W} height={H / 2} fill="#F1BF00" />
    </svg>
  ),
  tr: (
    <svg viewBox={`0 0 ${W} ${H}`}>
      <rect width={W} height={H} fill="#E30A17" />
      <circle cx="11" cy="10" r="5" fill="#fff" />
      <circle cx="12.25" cy="10" r="4" fill="#E30A17" />
      <polygon points={star(17.6, 10, 2.5, 180)} fill="#fff" />
    </svg>
  ),
  de: (
    <svg viewBox={`0 0 ${W} ${H}`}>
      <rect width={W} height={H / 3} fill="#000" />
      <rect y={H / 3} width={W} height={H / 3} fill="#DD0000" />
      <rect y={(2 * H) / 3} width={W} height={H / 3} fill="#FFCE00" />
    </svg>
  ),
  it: <svg viewBox={`0 0 ${W} ${H}`}>{vertical('#009246', '#fff', '#CE2B37')}</svg>,
  pt: (
    <svg viewBox={`0 0 ${W} ${H}`}>
      <rect width={W} height={H} fill="#DA291C" />
      <rect width={12} height={H} fill="#046A38" />
      <circle cx="12" cy="10" r="4" fill="none" stroke="#FFE900" strokeWidth="1.4" />
      <path d="M10.2,7.6 H13.8 V10.6 Q13.8,12.6 12,13 Q10.2,12.6 10.2,10.6 Z" fill="#DA291C" />
      <path d="M11,8.4 H13 V10.4 Q13,11.7 12,12 Q11,11.7 11,10.4 Z" fill="#fff" />
    </svg>
  ),
}

export default function LanguageFlag({ language }: { language: UiLanguage }) {
  return (
    <span className="language-flag" aria-hidden="true">
      {FLAGS[language]}
    </span>
  )
}
