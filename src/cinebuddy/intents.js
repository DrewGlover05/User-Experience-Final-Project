// CineBuddy's "brain": turns what the user typed/said into a reply + actions.
//
// Rule-based on purpose: predictable, free, and no API key that can die mid-demo.
//
//   handleMessage(text, ctx, memory) -> { reply, navigate?, askToLeave? }
//
// ctx    = the full useBooking() object (booking state + actions) plus { pathname }
// memory = a plain object CineBuddy keeps between messages (last suggestion, a
//          date the user mentioned without a time, ...)
//
// One message can contain several requests, e.g.
//   "hey, 2 adults and a kid for Starfall tomorrow at 7:15, middle seats"
// Each part is picked out separately and applied in booking order.
import {
  movies,
  getMovie,
  getShowtimes,
  getDates,
  todayISO,
  isPast,
  formatDate,
  formatTime,
  getSeatMap,
  findBestSeats,
  isValidEmail,
  TICKET_PRICES,
} from '../data'

// ---------------------------------------------------------------------------
// Small parsing helpers
// ---------------------------------------------------------------------------

const NUMBER_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }
const NUM = '(\\d{1,2}|a|an|one|two|three|four|five|six|seven|eight|nine|ten)'
const toNum = (w) => (/^\d+$/.test(w) ? Number(w) : NUMBER_WORDS[w])

const has = (t, re) => re.test(t)

const STOP_WORDS = new Set(['the', 'and', 'last', 'great', 'paper'])
const MOVIE_KEYWORDS = movies.map((m) => ({
  id: m.id,
  words: [m.id, ...m.title.toLowerCase().replace(/[^a-z\s]/g, '').split(/\s+/)].filter(
    (w) => w.length >= 3 && !STOP_WORDS.has(w),
  ),
}))

function findMovie(t) {
  const hit = MOVIE_KEYWORDS.find((m) => m.words.some((w) => new RegExp(`\\b${w}\\b`).test(t)))
  return hit?.id ?? null
}

const GENRES = {
  Comedy: /\b(comed(y|ies)|funny|laugh)/,
  Horror: /\b(horror|scary|spooky|creepy)/,
  Action: /\b(action|explosions?|cars?|racing)\b/,
  'Sci-Fi': /\b(sci[- ]?fi|science fiction|space)\b/,
  Romance: /\b(romance|romantic|date night|love story)\b/,
  Animation: /\b(animat(ed|ion)|cartoon|kids?|family|children)\b/,
  Drama: /\b(drama|serious|thriller|mystery)\b/,
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

// Returns an ISO date inside the next 7 days, 'out-of-range', or null if no date was mentioned.
function parseDate(t) {
  const dates = getDates()
  const dow = (iso) => {
    const [y, m, d] = iso.split('-').map(Number)
    return new Date(y, m - 1, d).getDay()
  }
  if (/\b(today|tonight|this evening)\b/.test(t)) return dates[0]
  if (/\btomorrow\b/.test(t)) return dates[1]

  const wd = t.match(/\b(sun|mon|tues?|wed|thur?s?|fri|sat)(day|nesday|urday|sday)?\b/)
  if (wd) {
    const idx = WEEKDAYS.findIndex((w) => w.startsWith(wd[1].slice(0, 3)))
    return dates.find((d) => dow(d) === idx) ?? 'out-of-range'
  }

  const md = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(st|nd|rd|th)?\b/)
  const nth = t.match(/\bthe (\d{1,2})(st|nd|rd|th)\b/)
  if (md || nth) {
    const day = Number(md ? md[2] : nth[1])
    const month = md ? MONTHS.indexOf(md[1]) + 1 : null
    return (
      dates.find((d) => {
        const [, m, dd] = d.split('-').map(Number)
        return dd === day && (month === null || m === month)
      }) ?? 'out-of-range'
    )
  }
  return null
}

// Returns { h, m, ampm } or null. Only counts something as a time if it clearly is one,
// so "2 adults" is never read as 2 o'clock.
function parseTime(t) {
  if (/\bnoon\b/.test(t)) return { h: 12, m: 0, ampm: 'pm' }
  let x = t.match(/\b(\d{1,2}):(\d{2})\s*(a\.?m\.?|p\.?m\.?)?/)
  if (x) return { h: Number(x[1]), m: Number(x[2]), ampm: x[3]?.[0] === 'a' ? 'am' : x[3] ? 'pm' : null }
  x = t.match(/\b(\d{1,2})\s*(a\.?m\.?|p\.?m\.?)/)
  if (x) return { h: Number(x[1]), m: null, ampm: x[2][0] === 'a' ? 'am' : 'pm' }
  x = t.match(/\b(?:at|around|for the)\s+(\d{1,2})(?:\s*o'?clock)?\b(?!\s*(st|nd|rd|th|adults?|kids?|child|children|seniors?|tickets?|people))/)
  if (x) return { h: Number(x[1]), m: null, ampm: null }
  return null
}

// Match a spoken time against a movie's real showtimes.
function matchShowtime(parsed, times) {
  const hours =
    parsed.ampm === 'pm' ? [(parsed.h % 12) + 12] : parsed.ampm === 'am' ? [parsed.h % 12] : [parsed.h, parsed.h + 12]
  return (
    times.find((tm) => {
      const [h, m] = tm.split(':').map(Number)
      return hours.includes(h) && (parsed.m === null || parsed.m === m)
    }) ?? null
  )
}

// Returns { adult, child, senior } or null if no ticket counts were mentioned.
function parseTickets(t) {
  const counts = { adult: 0, child: 0, senior: 0 }
  let found = false
  const re = new RegExp(`\\b${NUM}\\s+(adults?|grown[- ]?ups?|students?|kids?|child(?:ren)?|seniors?)\\b`, 'g')
  for (const [, n, type] of t.matchAll(re)) {
    const key = /^(kid|child)/.test(type) ? 'child' : /^senior/.test(type) ? 'senior' : 'adult'
    counts[key] += toNum(n)
    found = true
  }
  if (!found) {
    const plain = t.match(new RegExp(`\\b${NUM}\\s+(tickets?|people|persons|seats)\\b`)) ||
      t.match(new RegExp(`\\bfor\\s+${NUM}\\b(?!\\s*(:|am|pm|a\\.m|p\\.m|st|nd|rd|th|o'?clock))`))
    if (plain && !(plain[2] === 'seats' && /\b(middle|left|right|best)\b/.test(t))) {
      counts.adult = toNum(plain[1])
      found = true
    } else if (/\b(just me|only me|myself)\b/.test(t)) {
      counts.adult = 1
      found = true
    }
  }
  return found ? counts : null
}

// 'left' | 'middle' | 'right' | 'any' | null
function parseSeatRequest(t) {
  if (/\b(middle|center|centre)\b/.test(t)) return 'middle'
  const side = t.match(/\b(?:far |on the )?(left|right)(?: side| seats?| section)?\b/)
  if (side && /\b(far (left|right)|on the (left|right)|(left|right) (side|seats?|section))\b/.test(t)) return side[1]
  if (/\b(best|any|good|pick (my |the |some )?seats|choose (my |the )?seats|seats together|sit together)\b/.test(t) && /\bseats?|sit\b/.test(t)) return 'any'
  return null
}

function parseName(original) {
  const m = original.match(/\b(?:my name is|name is|name's|call me|under the name|under)\s+([A-Za-z][A-Za-z'-]*(?:\s+[A-Za-z][A-Za-z'-]*)?)/i)
  if (!m) return null
  const words = m[1].split(/\s+/).filter((w) => !/^(and|my|email|at|with)$/i.test(w))
  if (!words.length) return null
  return words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ')
}

function parseEmail(original) {
  const typed = original.match(/[^\s,;]+@[^\s,;]+\.[^\s,;]+/)
  if (typed) return typed[0].replace(/[.!?]+$/, '')
  // Voice gives "arno at gmail dot com" — turn it back into an address.
  const spoken = original.match(/\bemail(?: address)?(?: is)?\s+(.+?\s+at\s+.+?\s+dot\s+[a-z]{2,})\b/i)
  if (spoken) return spoken[1].replace(/\s+at\s+/i, '@').replace(/\s+dot\s+/gi, '.').replace(/\s+/g, '').toLowerCase()
  return null
}

function parsePayment(t) {
  if (/\bgift ?card\b/.test(t)) return 'giftcard'
  if (/\bpay ?pal\b/.test(t)) return 'paypal'
  if (/\b(card|credit|debit|visa|mastercard|amex)\b/.test(t)) return 'card'
  return null
}

// ---------------------------------------------------------------------------
// Booking "draft": mirrors BookingContext so we can reason about the result of
// actions we just called (React state doesn't update until the next render).
// ---------------------------------------------------------------------------

const ticketTotal = (tk) => tk.adult + tk.child + tk.senior
const ticketPrice = (tk) => Object.entries(tk).reduce((s, [k, n]) => s + n * TICKET_PRICES[k], 0)
const money = (n) => `$${n.toFixed(2)}`
const list = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`)

function describeTickets(tk) {
  const parts = []
  if (tk.adult) parts.push(`${tk.adult} adult${tk.adult > 1 ? 's' : ''}`)
  if (tk.child) parts.push(`${tk.child} child${tk.child > 1 ? 'ren' : ''}`)
  if (tk.senior) parts.push(`${tk.senior} senior${tk.senior > 1 ? 's' : ''}`)
  return list(parts)
}

function timesFor(movieId, date) {
  return getShowtimes(movieId).filter((tm) => !isPast(date, tm))
}

// What's the next thing the user needs to do? Shared by "what's next" and every booking reply.
export function nextStep(d) {
  const movie = d.movieId ? getMovie(d.movieId) : null
  const total = ticketTotal(d.tickets)
  if (d.confirmationCode) return { path: '/confirmation', prompt: 'You\'re all booked! Say "start over" if you want to book another movie.' }
  if (!movie) return { path: '/', prompt: 'Which movie do you want to see? Ask me "what\'s playing" or for a recommendation.' }
  if (!d.time) {
    const today = timesFor(movie.id, todayISO())
    const when = today.length ? `Today it's on at ${list(today.map(formatTime))}` : `It's done for today, but tomorrow it's on at ${list(getShowtimes(movie.id).map(formatTime))}`
    const example = formatTime(getShowtimes(movie.id).at(-1)).replace(':00', '').toLowerCase()
    return { path: '/showtimes', prompt: `When do you want to go? ${when}. Try "tomorrow at ${example}".` }
  }
  if (!total) return { path: '/tickets', prompt: 'How many tickets? Something like "2 adults and 1 child".' }
  if (d.seats.length !== total) return { path: '/seats', prompt: 'Where do you like to sit: left, middle, or right? Or tap seats on the map.' }
  if (!d.customer.name.trim()) return { path: '/details', prompt: 'What name should I put the booking under? Say "my name is ...".' }
  if (!isValidEmail(d.customer.email)) return { path: '/details', prompt: "What's your email? That's where the tickets get sent." }
  if (!d.payment.method) return { path: '/payment', prompt: 'How do you want to pay: card, PayPal, or gift card?' }
  return { path: '/payment', prompt: `Everything's ready. Your total is ${money(ticketPrice(d.tickets))}. Say "confirm" to pay.` }
}

function summary(d) {
  const movie = d.movieId ? getMovie(d.movieId) : null
  if (!movie) return "You haven't picked anything yet. Want a recommendation?"
  const bits = [`🎬 ${movie.title}`]
  if (d.time) bits.push(`📅 ${formatDate(d.date)} at ${formatTime(d.time)}`)
  if (ticketTotal(d.tickets)) bits.push(`🎟️ ${describeTickets(d.tickets)} (${money(ticketPrice(d.tickets))})`)
  if (d.seats.length) bits.push(`💺 ${d.seats.join(', ')}`)
  if (d.customer.name) bits.push(`🙂 ${d.customer.name}`)
  if (d.customer.email) bits.push(`✉️ ${d.customer.email}`)
  if (d.payment.method) bits.push(`💳 ${{ card: 'Card', paypal: 'PayPal', giftcard: 'Gift card' }[d.payment.method]}`)
  return `Here's what you've got so far:\n${bits.join('\n')}`
}

function recommend(t, memory) {
  const genre = Object.keys(GENRES).find((g) => GENRES[g].test(t))
  const familyOnly = /\b(kids?|family|children|young)\b/.test(t)
  let pool = movies.filter((m) => (!genre || m.genre === genre) && (!familyOnly || ['G', 'PG'].includes(m.rating)))
  if (!pool.length) pool = movies
  const fresh = pool.filter((m) => m.id !== memory.lastSuggested)
  const pickFrom = fresh.length ? fresh : pool
  const pick = pickFrom[Math.floor(Math.random() * pickFrom.length)]
  memory.lastSuggested = pick.id
  const intro = genre && pick.genre !== genre ? `I don't have a ${genre.toLowerCase()} on right now, but how about` : 'How about'
  return `${intro} ${pick.title}? It's ${pick.genre.toLowerCase()}, rated ${pick.rating}, ${pick.runtime} min. ${pick.blurb} Want it? Just say "yes".`
}

const HELP = `Here's what I can do:
• "What's playing?"
• "Recommend a comedy" / "something for the kids"
• "When is Starfall playing?"
• "2 adults and a kid for Starfall tomorrow at 7:15"
• "Middle seats" / "best seats"
• "My name is Sam, email sam@mail.com"
• "Pay with card" → "confirm"
• "What have I picked?" / "What's next?" / "Start over"`

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

export function handleMessage(text, ctx, memory = {}) {
  const original = text.trim()
  let t = original.toLowerCase().replace(/[’']/g, "'").replace(/\bcine ?buddy\b/g, '').trim()

  // Greeting on its own → greet. Greeting + request → just handle the request.
  const greeting = /^(hi|hey|hello|yo|hiya|sup|good (morning|afternoon|evening))\b[\s,!.]*/
  if (greeting.test(t)) {
    t = t.replace(greeting, '').trim()
    if (!t) return { reply: "Hey! 🍿 Want to see what's playing, or should I recommend something?" }
  }

  if (has(t, /\b(thanks|thank you|thx|ty)\b/) && t.split(' ').length <= 4) return { reply: 'Anytime! Enjoy the movie 🍿' }
  if (has(t, /\b(help|what can you do|how does this work|commands)\b/)) return { reply: HELP }
  if (has(t, /\b(start over|cancel|reset|restart|clear (it|everything|my booking))\b/)) return { reply: '', askToLeave: true }

  const b = ctx.booking
  // Local copy of the booking that we update as we call actions.
  const d = { ...b, tickets: { ...b.tickets }, customer: { ...b.customer }, payment: { ...b.payment }, seats: [...b.seats] }
  const said = [] // acknowledgements, joined into the reply
  let acted = false
  let stop = null // a problem the user must fix first — reply with this and nothing else

  // --- "yes" to a recommendation -------------------------------------------
  const yes = /^(yes|yeah|yep|yup|sure|ok(ay)?|sounds good|book it|let'?s do it|let'?s go|that one|do it|perfect)\b/.test(t)

  // --- Movie -----------------------------------------------------------------
  const movieId = findMovie(t) ?? (yes && memory.lastSuggested ? memory.lastSuggested : null)
  const asksTimes = has(t, /\b(when|showtimes?|what times?|times)\b/)

  // "When is X playing?" — answer, select it, and open its showtimes.
  if (movieId && asksTimes && !parseTime(t)) {
    const movie = getMovie(movieId)
    const date = (() => { const p = parseDate(t); return p && p !== 'out-of-range' ? p : todayISO() })()
    if (movieId !== d.movieId) ctx.selectMovie(movieId)
    const times = timesFor(movieId, date)
    const dayName = date === todayISO() ? 'today' : formatDate(date)
    memory.pendingDate = date
    return {
      reply: times.length
        ? `${movie.title} is on ${dayName} at ${list(times.map(formatTime))}. ${times.length > 1 ? 'Which one do you want?' : 'Want that one?'}`
        : `${movie.title} has no more showings ${dayName}. Tomorrow it's on at ${list(getShowtimes(movieId).map(formatTime))}.`,
      navigate: '/showtimes',
    }
  }

  if (has(t, /\b(recommend|suggest|suggestion|what should i (watch|see)|surprise me|pick (a movie|one|something) for me|something (good|fun|funny|scary|for))\b/) && !movieId) {
    return { reply: recommend(t, memory) }
  }

  if (!movieId && has(t, /\b(what'?s (playing|on|showing)|what (movies|films)|which movies|list (the )?movies|show me (the )?movies|now showing|movies (are )?(playing|on))\b/)) {
    return {
      reply: `Now showing:\n${movies.map((m) => `• ${m.title} (${m.genre}, ${m.rating})`).join('\n')}\nWhich one sounds good?`,
      navigate: '/',
    }
  }

  if (has(t, /\b(summary|what (have|did) i (picked|pick|chosen|choose|got|get)|my (booking|order)|so far|how much|total)\b/)) {
    return { reply: summary(d) }
  }

  if (movieId && movieId !== d.movieId) {
    ctx.selectMovie(movieId)
    Object.assign(d, { movieId, date: null, time: null, seats: [], tickets: { adult: 0, child: 0, senior: 0 }, customer: { name: '', email: '' }, payment: { method: null }, confirmationCode: null })
    memory.pendingDate = null
    said.push(`${getMovie(movieId).title}, great pick!`)
    acted = true
  } else if (movieId) {
    acted = true
  }

  // --- Date / time ------------------------------------------------------------
  const parsedDate = parseDate(t)
  const parsedTime = parseTime(t)
  if ((parsedDate || parsedTime) && !stop) {
    if (parsedDate === 'out-of-range') {
      stop = "I can only book up to a week ahead. Pick a day this week?"
    } else if (!d.movieId) {
      if (parsedDate) memory.pendingDate = parsedDate
      stop = "Sure, which movie? Ask me what's playing if you're not sure."
    } else {
      const date = parsedDate ?? memory.pendingDate ?? d.date ?? todayISO()
      if (!parsedTime) {
        memory.pendingDate = date
        const times = timesFor(d.movieId, date)
        stop = times.length
          ? `${formatDate(date)} works. ${getMovie(d.movieId).title} is on at ${list(times.map(formatTime))}. Which time?`
          : `No more showings on ${formatDate(date)}. Try another day?`
        acted = true
      } else {
        const time = matchShowtime(parsedTime, getShowtimes(d.movieId))
        const options = timesFor(d.movieId, date)
        if (!time) {
          stop = `${getMovie(d.movieId).title} isn't on at that time. ${options.length ? `On ${formatDate(date)} it's at ${list(options.map(formatTime))}.` : 'Try another day?'}`
        } else if (isPast(date, time)) {
          stop = `The ${formatTime(time)} show has already started today. Want ${list(options.map(formatTime)) || 'tomorrow'} instead?`
        } else {
          ctx.selectShowtime(date, time)
          Object.assign(d, { date, time, seats: [] })
          memory.pendingDate = null
          said.push(`${formatDate(date)} at ${formatTime(time)}.`)
          acted = true
        }
      }
    }
  }

  // --- Tickets -----------------------------------------------------------------
  const tickets = stop ? null : parseTickets(t)
  if (tickets) {
    const total = ticketTotal(tickets)
    if (!d.movieId) stop = 'Happy to! Which movie are the tickets for?'
    else if (total === 0) stop = 'You need at least one ticket.'
    else if (total > 10) stop = 'I can only book up to 10 tickets at once.'
    else {
      ctx.setTickets(tickets)
      Object.assign(d, { tickets, seats: [] })
      said.push(`${describeTickets(tickets)}, that's ${money(ticketPrice(tickets))}.`)
      if (tickets.child && getMovie(d.movieId).rating === '18A')
        said.push(`Heads up: ${getMovie(d.movieId).title} is rated 18A, so kids need to come with an adult.`)
      acted = true
    }
  }

  // --- Seats --------------------------------------------------------------------
  const seatReq = stop ? null : parseSeatRequest(t)
  if (seatReq) {
    const total = ticketTotal(d.tickets)
    if (!d.time) stop = 'Let\'s pick a showtime first, then I\'ll find you seats.'
    else if (!total) stop = 'How many tickets first? Then I\'ll find seats together.'
    else {
      const section = seatReq === 'any' ? null : seatReq
      const seats = findBestSeats(getSeatMap(d.movieId, d.date, d.time), total, section)
      if (!seats) stop = `Sorry, I can't find ${total} seats together. Try picking them on the map.`
      else {
        ctx.pickSeats(seats)
        d.seats = seats
        const actual = seats.map((id) => Number(id.slice(1)))
        const inSection = !section || actual.every((n) => (section === 'left' ? n <= 3 : section === 'right' ? n >= 10 : n > 3 && n < 10))
        said.push(inSection ? `Got you ${list(seats)}${section ? (section === 'middle' ? ' in the middle' : ` on the ${section}`) : ''}, all together.` : `The ${section} was full, so I got you ${list(seats)} together instead.`)
        acted = true
      }
    }
  }

  // --- Details --------------------------------------------------------------------
  const name = stop ? null : parseName(original)
  const email = stop ? null : parseEmail(original)
  if (name) {
    ctx.setCustomer({ name })
    d.customer.name = name
    said.push(`Nice to meet you, ${name.split(' ')[0]}!`)
    acted = true
  }
  if (email) {
    if (isValidEmail(email)) {
      ctx.setCustomer({ email })
      d.customer.email = email
      said.push(`Tickets will go to ${email}.`)
      acted = true
    } else {
      stop = `Hmm, "${email}" doesn't look like a real email. Can you try again?`
    }
  }

  // --- Payment ----------------------------------------------------------------------
  const method = stop ? null : parsePayment(t)
  if (method) {
    ctx.setPayment({ method })
    d.payment.method = method
    said.push(`Paying by ${{ card: 'card', paypal: 'PayPal', giftcard: 'gift card' }[method]}.`)
    acted = true
  }

  // --- Confirm ----------------------------------------------------------------------
  if (!stop && has(t, /\b(confirm|check ?out|place (the |my )?order|complete|finish|pay now|buy (it|them|the tickets)|i'?m done)\b/)) {
    const step = nextStep(d)
    if (d.confirmationCode) stop = "You're already booked!"
    else if (step.prompt.startsWith("Everything's ready")) {
      ctx.confirm()
      return { reply: `Done! 🎉 ${getMovie(d.movieId).title}, ${formatDate(d.date)} at ${formatTime(d.time)}, seats ${list(d.seats)}. Enjoy the show!`, navigate: '/confirmation' }
    } else {
      return { reply: `Almost! ${step.prompt}`, navigate: step.path }
    }
  }

  if (stop) return { reply: [...said, stop].join(' '), navigate: acted ? nextStep(d).path : undefined }

  const asksNext = has(t, /\b(what'?s next|what now|next step|what do i do|where (am i|was i)|continue|keep going|next)\b/)
  if (acted || asksNext) {
    const step = nextStep(d)
    return { reply: [...said, step.prompt].join(' '), navigate: step.path }
  }

  // --- Didn't understand --------------------------------------------------------------
  return {
    reply: `Sorry, I didn't catch that. ${nextStep(d).prompt} (Say "help" to see everything I can do.)`,
  }
}
