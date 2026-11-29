// CineBuddy's own state (separate from the booking): is the panel open, the
// chat history, whether he's talking/listening, and the "are you sure you
// want to leave?" confirmation (proposal item 8).
//
// Anything in the app can use it:
//   const { openChat, say, askToLeave } = useCineBuddy()
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { speak } from './useVoice'

const CineBuddyContext = createContext(null)

const GREETING = "Hi! I'm CineBuddy 🍿 Tell me what you want to see, or tap a suggestion below. You can also talk to me with the 🎤."

export function CineBuddyProvider({ children }) {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState([{ from: 'assistant', text: GREETING }])
  const [mood, setMood] = useState('idle') // 'idle' | 'talking' | 'listening'
  const [readAloud, setReadAloud] = useState(false)
  const readAloudRef = useRef(readAloud)
  useEffect(() => {
    readAloudRef.current = readAloud
  }, [readAloud])
  const pendingLeave = useRef(null) // callback to run if the user says "yes, leave"

  // Add a CineBuddy message. Spoken out loud if read-aloud is on, or if forceSpeak
  // (e.g. the user just talked to us by voice).
  const say = useCallback((text, { choices, forceSpeak } = {}) => {
    setMessages((m) => [...m, { from: 'assistant', text, choices }])
    if (readAloudRef.current || forceSpeak) {
      speak(text, { onStart: () => setMood('talking'), onEnd: () => setMood('idle') })
    }
  }, [])

  const addUserMessage = useCallback((text) => setMessages((m) => [...m, { from: 'user', text }]), [])

  const askToLeave = useCallback(
    (onConfirm, opts = {}) => {
      pendingLeave.current = onConfirm
      setOpen(true)
      say("Wait! If you leave now you'll lose your booking. Your seats aren't saved yet. Are you sure?", {
        choices: [
          { label: 'Yes, start over', value: 'leave-yes' },
          { label: 'Keep booking', value: 'leave-no' },
        ],
        ...opts,
      })
    },
    [say],
  )

  // Returns true if this input answered a pending leave question.
  const answerLeave = useCallback(
    (answer, opts = {}) => {
      if (!pendingLeave.current) return false
      const yes = answer === 'leave-yes' || /^(yes|yeah|yep|sure|ok(ay)?|start over|leave)\b/i.test(answer)
      const no = answer === 'leave-no' || /^(no|nope|nah|keep|stay|cancel|go back)\b/i.test(answer)
      if (!yes && !no) return false
      // Remove the buttons from the question once it's answered.
      setMessages((m) => m.map((msg) => (msg.choices ? { ...msg, choices: undefined } : msg)))
      const run = pendingLeave.current
      pendingLeave.current = null
      if (yes) {
        run()
        say("No problem, we're starting fresh. What do you want to watch?", opts)
      } else {
        say("Phew! Your booking's still here. Let's keep going.", opts)
      }
      return true
    },
    [say],
  )

  const value = useMemo(
    () => ({
      open,
      setOpen,
      openChat: () => setOpen(true),
      messages,
      say,
      addUserMessage,
      mood,
      setMood,
      readAloud,
      setReadAloud,
      askToLeave,
      answerLeave,
    }),
    [open, messages, say, addUserMessage, mood, readAloud, askToLeave, answerLeave],
  )

  return <CineBuddyContext.Provider value={value}>{children}</CineBuddyContext.Provider>
}

export function useCineBuddy() {
  const ctx = useContext(CineBuddyContext)
  if (!ctx) throw new Error('useCineBuddy must be used inside <CineBuddyProvider>')
  return ctx
}
