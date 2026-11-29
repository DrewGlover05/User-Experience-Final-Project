// Proposal item 8: "confirmation on page exits".
// This hook covers closing/refreshing the tab (the browser shows its own prompt).
// Leaving inside the app (clicking the logo, or telling CineBuddy "start over")
// is handled by CineBuddy's askToLeave() — see App.jsx and CineBuddyContext.jsx.
import { useEffect } from 'react'

export function useLeaveGuard(active) {
  useEffect(() => {
    if (!active) return
    const handler = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [active])
}
