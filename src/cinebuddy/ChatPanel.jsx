// The chat window. Based on Drew's original App.jsx chat UI.
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useBooking } from '../context/BookingContext'
import { handleMessage } from './intents'
import { useVoice } from './useVoice'
import { useCineBuddy } from './CineBuddyContext'
import PopcornAvatar from './PopcornAvatar'

const SUGGESTIONS = ["What's playing?", 'Recommend something', "What's next?", 'What have I picked?', 'Help']

const VOICE_ERRORS = {
  'not-allowed': "I can't hear you. Your browser blocked the microphone. Click the 🔒 next to the address bar and allow the mic.",
  'no-speech': "I didn't hear anything. Tap 🎤 and try again?",
  'audio-capture': "I can't find a microphone on this device.",
  network: 'Voice needs an internet connection in Chrome. Try typing instead?',
}

export default function ChatPanel({ onClose }) {
  const booking = useBooking()
  const buddy = useCineBuddy()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [input, setInput] = useState('')
  const memory = useRef({}) // CineBuddy's short-term memory between messages
  const endRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [buddy.messages])

  useEffect(() => {
    if (buddy.open) inputRef.current?.focus()
  }, [buddy.open])

  const send = (raw, { byVoice = false } = {}) => {
    const text = raw.trim()
    if (!text) return
    setInput('')
    buddy.addUserMessage(text)
    const opts = { forceSpeak: byVoice }

    // Answering "are you sure you want to leave?"
    if (buddy.answerLeave(text, opts)) return

    const result = handleMessage(text, { ...booking, pathname }, memory.current)
    if (result.askToLeave) {
      if (booking.inProgress) {
        buddy.askToLeave(() => {
          booking.reset()
          memory.current = {}
          navigate('/')
        }, opts)
      } else {
        booking.reset()
        navigate('/')
        buddy.say("Fresh start! What do you want to watch?", opts)
      }
      return
    }
    if (result.reply) buddy.say(result.reply, opts)
    if (result.navigate && result.navigate !== pathname) navigate(result.navigate)
  }

  const voice = useVoice({
    onResult: (text) => send(text, { byVoice: true }),
    onError: (err) => buddy.say(VOICE_ERRORS[err] ?? `Voice error: ${err}. Try typing instead?`),
  })

  const { setMood } = buddy
  useEffect(() => {
    setMood(voice.listening ? 'listening' : 'idle')
  }, [voice.listening, setMood])

  const choose = (choice) => {
    buddy.addUserMessage(choice.label)
    buddy.answerLeave(choice.value)
  }

  return (
    <div className="chat-panel" role="dialog" aria-label="CineBuddy chat">
      <header className="chat-header">
        <div className="avatar-circle">
          <PopcornAvatar size={40} mood={buddy.mood} />
        </div>
        <div>
          <strong>CineBuddy</strong>
          <p>{buddy.mood === 'listening' ? 'Listening…' : buddy.mood === 'talking' ? 'Talking…' : 'Your movie booking buddy'}</p>
        </div>
        <button
          className={`icon-btn ${buddy.readAloud ? 'on' : ''}`}
          onClick={() => {
            if (buddy.readAloud) window.speechSynthesis?.cancel()
            buddy.setReadAloud(!buddy.readAloud)
          }}
          aria-pressed={buddy.readAloud}
          title={buddy.readAloud ? 'Stop reading replies out loud' : 'Read replies out loud'}
          aria-label="Read replies out loud"
        >
          {buddy.readAloud ? '🔊' : '🔈'}
        </button>
        <button className="icon-btn" onClick={onClose} aria-label="Close chat">✕</button>
      </header>

      <div className="chat-window" aria-live="polite">
        {buddy.messages.map((m, i) => (
          <div key={i} className={`message ${m.from}-message`}>
            {m.text}
            {m.choices && (
              <div className="choices">
                {m.choices.map((c) => (
                  <button key={c.value} className="choice" onClick={() => choose(c)}>{c.label}</button>
                ))}
              </div>
            )}
          </div>
        ))}
        {voice.interim && <div className="message user-message interim">{voice.interim}…</div>}
        <div ref={endRef} />
      </div>

      <div className="suggestions">
        {SUGGESTIONS.map((s) => (
          <button key={s} className="suggestion" onClick={() => send(s)}>{s}</button>
        ))}
      </div>

      <form className="input-area" onSubmit={(e) => { e.preventDefault(); send(input) }}>
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={voice.listening ? 'Listening… just talk' : 'Type or tap 🎤 to talk'}
          aria-label="Message CineBuddy"
        />
        <button type="submit">Send</button>
        <button
          type="button"
          className={voice.listening ? 'mic listening' : 'mic'}
          onClick={voice.listening ? voice.stop : voice.start}
          disabled={!voice.supported}
          title={voice.supported ? (voice.listening ? 'Stop listening' : 'Talk to CineBuddy') : 'Voice needs Chrome or Edge'}
          aria-label={voice.listening ? 'Stop listening' : 'Talk to CineBuddy'}
        >
          {voice.listening ? '⏹' : '🎤'}
        </button>
      </form>
    </div>
  )
}
