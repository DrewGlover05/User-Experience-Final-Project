// Floating CineBuddy bubble (bottom-right, on every page) that opens the chat panel.
import { useCineBuddy } from './CineBuddyContext'
import ChatPanel from './ChatPanel'
import PopcornAvatar from './PopcornAvatar'

export default function CineBuddy() {
  const { open, setOpen, mood } = useCineBuddy()

  return (
    <div className="cinebuddy">
      {/* Kept mounted while hidden so voice and chat state survive closing it. */}
      <div hidden={!open}>
        <ChatPanel onClose={() => setOpen(false)} />
      </div>
      <button
        className="cinebuddy-bubble"
        onClick={() => setOpen(!open)}
        aria-label={open ? 'Close CineBuddy' : 'Open CineBuddy chat'}
        aria-expanded={open}
      >
        <PopcornAvatar size={52} mood={mood} />
        {!open && <span className="bubble-hint">Need help? Ask me!</span>}
      </button>
    </div>
  )
}
