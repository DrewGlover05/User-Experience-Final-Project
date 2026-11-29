# CineBuddy Cinemas: SOFE 4850U Final Project (Group 22)

A movie ticket booking site with **CineBuddy**, a popcorn-bag avatar that helps you book through text or voice chat.

## Run it

Requires Node 20+.

```bash
npm install
npm run dev
```

Open the localhost link it prints. **Use Chrome or Edge:** voice input (Web Speech API) doesn't work properly in Firefox or Safari.

## How it's put together

```
src/
  data/                 Fake data, no backend
    movies.json           movies (title, genre, rating, runtime, blurb, poster)
    showtimes.json        times per movie (same every day)
    index.js              helpers: getMovie, getDates, getShowtimes, getSeatMap, prices, formatting
  context/
    BookingContext.jsx  Shared booking state + actions (selectMovie, selectShowtime,
                        setTickets, pickSeats, setCustomer, setPayment, confirm, reset)
  pages/                One page per booking step
  components/
    StepLayout.jsx      Progress bar + Back/Next used by every page
  cinebuddy/
    CineBuddy.jsx       Floating bubble, on every page
    ChatPanel.jsx       Chat window
    CineBuddyContext.jsx  Chat history, talking/listening state, "are you sure you want to leave?"
    PopcornAvatar.jsx   The popcorn character (SVG, blinks and talks)
    intents.js          CineBuddy's brain (rule-based), turns a message into a reply + actions
    useVoice.js         Speech-to-text and text-to-speech (Web Speech API)
  hooks/
    useLeaveGuard.js    "Are you sure you want to leave?" (proposal item 8)
```

**The key idea:** pages and CineBuddy both read and write the *same* `useBooking()` state.
So when CineBuddy calls `selectMovie('starfall')`, the Movies page updates on its own. That's how the avatar books for you.

```jsx
const { booking, movie, totalTickets, totalPrice, selectMovie, setTickets } = useBooking()
```

### Booking flow

`/` Movie → `/showtimes` → `/tickets` → `/seats` → `/details` → `/payment` → `/confirmation`

If you open a step without doing the earlier ones, it shows a "go back" link instead of crashing.

## Proposal checklist

| # | Feature | Where | Status |
|---|---|---|---|
| 1 | Movies with genre + age rating | `MoviesPage`, CineBuddy "what's playing" | ✅ |
| 2 | Dates and showtimes (past times disabled) | `ShowtimesPage`, "when is X playing" | ✅ |
| 3 | Ticket types (adult/child/senior) | `TicketsPage`, "2 adults and a kid" | ✅ |
| 4 | Seat preference (middle / left / right) | `SeatsPage` "Pick for me", "middle seats" | ✅ |
| 5 | Name + email (validated) | `DetailsPage`, "my name is…", "email is…" | ✅ |
| 6 | Payment methods (fake) | `PaymentPage`, "pay with card" | ✅ (no card form) |
| 7 | Summary + confirmation | `PaymentPage`, `ConfirmationPage`, "what have I picked", "confirm" | ✅ |
| 8 | Voice anytime + confirm on exit | 🎤 in chat, 🔈 read-aloud, logo click / "start over" asks first | ✅ |
| 9 | Recommendations | "recommend a comedy", "something for the kids" → "yes" | ✅ |

## CineBuddy: what you can say

CineBuddy picks out every part of a sentence, so one message can do a lot:

> "hey, 2 adults and a kid for Starfall tomorrow at 7:15, middle seats"

That selects the movie, showtime, tickets and seats, then jumps to the next page that still needs something.

- "What's playing?" / "Recommend something funny" / "Something for the kids" → "yes"
- "When is Hollow Creek playing?" / "Sunday at 9:45" / "tomorrow at 2"
- "2 adults and 1 senior" / "4 tickets" / "just me"
- "Middle seats" / "best seats on the left"
- "My name is Sam, email is sam at gmail dot com" (works by voice too)
- "Pay with PayPal" → "confirm"
- "What have I picked?" / "What's next?" / "Start over" / "Help"

The logic lives in `src/cinebuddy/intents.js` (`handleMessage`). To add a new command, add a regex check there.

**Voice:** tap 🎤 and talk, and replies to spoken messages are read out loud. 🔈 in the chat header reads every reply. This needs **Chrome or Edge** with an internet connection, because Chrome sends the audio to Google for speech-to-text. The first time, Chrome asks for mic permission.

## Demo script (2 minutes)

1. Open the site and click the popcorn. "What's playing?"
2. "Recommend something funny" → "yes"
3. 🎤 "Tomorrow at 2 for 2 adults and a kid" (page jumps ahead by itself)
4. "Middle seats please", and point out the seats lighting up on the map
5. 🎤 "My name is [name], email is [name] at gmail dot com"
6. "Pay with card" → "What have I picked?" → "Confirm"
7. Book another, get halfway, click the logo, and CineBuddy asks if you're sure you want to leave
8. Show that the same booking works fully by clicking, without the avatar

## Who owns what

So we don't overwrite each other's work. Fill in names:

| Area | Files | Owner |
|---|---|---|
| Booking pages + styling | `src/pages/`, `App.css` | ? |
| CineBuddy (chat, voice, intents, avatar art) | `src/cinebuddy/`, `useLeaveGuard.js` | ? |
| Data, state, polish, demo script | `src/data/`, `src/context/`, README | ? |

## Git workflow

- Never push straight to `main`. Make a branch: `git checkout -b yourname/feature`
- Push it, then open a pull request on GitHub
- `git pull` on `main` before starting anything new
- Demo due Mon Nov 30, presentation Wed Dec 2. **Only bug fixes from here on.**
