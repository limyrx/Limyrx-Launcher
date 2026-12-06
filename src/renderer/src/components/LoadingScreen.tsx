import { useEffect, useState } from 'react'
import { motion, MotionConfig } from 'motion/react'
import logoMark from '../assets/branding/logo-mark.png'
import bootSound from '../assets/audio/boot-sound.wav'
import TextGenerateEffectDemo from './text-generate-effect-demo'

/**
 * Shown once on startup: the logo fades in blurred in the middle, sharpens,
 * then glides left and grows into a soft backdrop while the text is generated.
 */
export function LoadingScreen({ onDone }: { onDone: () => void }) {
  const [showText, setShowText] = useState(false)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    // Browsers/Electron may block autoplay until the first gesture. Try now,
    // then retry on the first click/key if the boot sound was blocked.
    const audio = new Audio(bootSound)
    audio.volume = 0.5

    const unlock = () => {
      void audio.play().catch(() => {})
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }

    void audio.play().catch(() => {
      window.addEventListener('pointerdown', unlock)
      window.addEventListener('keydown', unlock)
    })

    const textTimer = window.setTimeout(() => setShowText(true), 3200)
    const fadeTimer = window.setTimeout(() => setLeaving(true), 5100)
    const doneTimer = window.setTimeout(onDone, 5800)

    return () => {
      window.clearTimeout(textTimer)
      window.clearTimeout(fadeTimer)
      window.clearTimeout(doneTimer)
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
      audio.pause()
      audio.currentTime = 0
    }
  }, [onDone])

  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        className="dark boot-screen"
        initial={{ opacity: 1 }}
        animate={{ opacity: leaving ? 0 : 1 }}
        transition={{ duration: 0.7, ease: 'easeInOut' }}
      >
        <img className="boot-logo" src={logoMark} alt="" />

        {showText ? (
          <div className="boot-copy">
            <motion.div
              className="boot-copy-inner"
              initial={{ opacity: 0, y: 14, scale: 0.97 }}
              animate={{ opacity: leaving ? 0 : 1, y: 0, scale: 1 }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            >
              <TextGenerateEffectDemo />
            </motion.div>
          </div>
        ) : null}
      </motion.div>
    </MotionConfig>
  )
}
