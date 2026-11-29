// Voice in (speech-to-text) and voice out (text-to-speech) using the browser's
// built-in Web Speech API. Free, no API key. Works best in Chrome and Edge.
import { useCallback, useEffect, useRef, useState } from 'react'

const SpeechRecognition =
  typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null

// const { supported, listening, interim, start, stop } = useVoice({ onResult, onError })
export function useVoice({ onResult, onError }) {
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const recRef = useRef(null)
  // Keep the latest callbacks without restarting recognition.
  const cb = useRef({ onResult, onError })
  useEffect(() => {
    cb.current = { onResult, onError }
  })

  const stop = useCallback(() => recRef.current?.stop(), [])

  const start = useCallback(() => {
    if (!SpeechRecognition || recRef.current) return
    window.speechSynthesis?.cancel() // don't listen to ourselves
    const rec = new SpeechRecognition()
    rec.lang = 'en-CA'
    rec.interimResults = true
    rec.maxAlternatives = 1
    rec.onresult = (e) => {
      let text = ''
      for (const r of e.results) text += r[0].transcript
      const final = e.results[e.results.length - 1].isFinal
      if (final) {
        setInterim('')
        cb.current.onResult?.(text.trim())
      } else setInterim(text)
    }
    rec.onerror = (e) => {
      if (e.error !== 'aborted') cb.current.onError?.(e.error)
    }
    rec.onend = () => {
      recRef.current = null
      setListening(false)
      setInterim('')
    }
    recRef.current = rec
    setListening(true)
    rec.start()
  }, [])

  useEffect(() => () => recRef.current?.abort(), [])

  return { supported: !!SpeechRecognition, listening, interim, start, stop }
}

// Read text out loud. Emoji and bullets are stripped so it doesn't say "popcorn emoji".
export function speak(text, { onStart, onEnd } = {}) {
  if (!('speechSynthesis' in window)) return
  const clean = text
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/[•→]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean) return
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(clean)
  u.lang = 'en-CA'
  u.rate = 1.05
  u.pitch = 1.2 // a bit higher — he's a bag of popcorn
  u.onstart = () => onStart?.()
  u.onend = () => onEnd?.()
  u.onerror = () => onEnd?.()
  window.speechSynthesis.speak(u)
}
