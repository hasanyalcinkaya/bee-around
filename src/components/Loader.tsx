/**
 * Loader — the BeeAround mark turning, with an optional rotating label.
 */
import { useEffect, useState, type CSSProperties } from 'react'
import { motion } from 'framer-motion'

// The round version of the mark: its outline is evenly balanced around its
// centre, so it turns without wobbling.
const MARK_URL = `url("${import.meta.env.BASE_URL}brand/mark-round.svg")`

interface Props {
  size?: number
  label?: string
  steps?: string[]
}

export default function Loader({ size = 60, label, steps }: Props) {
  const visibleSteps = steps?.filter(Boolean).slice(0, 3) ?? []
  const stepsKey = visibleSteps.join('\0')
  const [stepState, setStepState] = useState({ key: stepsKey, index: 0 })
  const stepIndex = stepState.key === stepsKey ? stepState.index : 0
  const displayLabel =
    visibleSteps.length > 0 ? (visibleSteps[stepIndex] ?? visibleSteps[0]) : label

  useEffect(() => {
    if (visibleSteps.length < 2) return

    const timer = window.setInterval(() => {
      setStepState((current) => {
        const currentIndex = current.key === stepsKey ? current.index : 0
        if (currentIndex >= visibleSteps.length - 1) {
          window.clearInterval(timer)
          return { key: stepsKey, index: currentIndex }
        }
        return { key: stepsKey, index: currentIndex + 1 }
      })
    }, 1400)

    return () => window.clearInterval(timer)
  }, [stepsKey, visibleSteps.length])

  return (
    <motion.div
      className="brand-loader"
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.85 }}
      transition={{ duration: 0.35, ease: 'easeOut' }}
    >
      <span
        className="brand-loader__mark"
        style={{ width: size, height: size, '--brand-mark-url': MARK_URL } as CSSProperties}
        aria-hidden="true"
      />

      {displayLabel && (
        <span className="brand-loader__label" aria-label={label ?? displayLabel}>
          <span className="brand-loader__label-text">{displayLabel}</span>
          <span className="brand-loader__dots" aria-hidden="true">
            <span>.</span>
            <span>.</span>
            <span>.</span>
          </span>
        </span>
      )}
    </motion.div>
  )
}
