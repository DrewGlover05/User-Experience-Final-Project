// CineBuddy's "brain": turns what the user typed/said into a reply + actions.
//
// Rule-based on purpose: predictable, free, and no API key that can die mid-demo.
//
// handleMessage(text, ctx) returns:
//   { reply: string, navigate?: string }
// where ctx = the full useBooking() object (booking state + actions like
// selectMovie, selectShowtime, setTickets, pickSeats...) plus { pathname }.
//
// TODO (CineBuddy owner) — intents to add, roughly in priority order:
//   1. help / greeting            "what can you do?"
//   2. list movies                "what's playing?"               (proposal item 1)
//   3. recommend                  "recommend a comedy"            (item 9)
//   4. showtimes                  "when is Starfall playing?"     (item 2)
//   5. book                       "2 adults for Starfall at 7:15" → selectMovie + selectShowtime + setTickets + navigate
//   6. seat preference            "middle seats please"           (item 4)
//   7. summary / confirm          "what have I picked so far?"    (item 7)
//   8. where am I / what next     based on ctx.pathname

import {
  movies,
  getDates,
  getShowtimes,
  getSeatMap,
  formatDate,
  formatTime,
} from "../data";

const NUMBER_WORDS = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

const PAYMENT_METHODS = {
  card: "card",
  "credit card": "card",
  "debit card": "card",
  paypal: "paypal",
  "gift card": "giftcard",
  giftcard: "giftcard",
};

const SECTIONS = ["middle", "left", "right"];

function numberFromText(value) {
  return NUMBER_WORDS[value.toLowerCase()] ?? Number(value);
}

function findMovie(text) {
  const t = text.toLowerCase();

  return movies.find((movie) => {
    const title = movie.title.toLowerCase();
    return t.includes(title) || t.includes(movie.id.toLowerCase());
  });
}

function listMovies() {
  if (!movies.length) return "There aren't any movies listed right now.";

  return (
    "Here's what's currently showing:\n\n" +
    movies
      .map((m) => `• ${m.title} — ${m.genre}, ${m.rating}, ${m.runtime} min`)
      .join("\n") +
    "\n\nTell me which movie you'd like to book."
  );
}

function recommendMovie(text) {
  if (!movies.length) return "I don't have any movies to recommend right now.";

  const genre = movies.find((m) =>
    text.toLowerCase().includes(m.genre.toLowerCase()),
  )?.genre;

  const movie = genre ? movies.find((m) => m.genre === genre) : movies[0];

  return `I'd recommend **${movie.title}**! It's a ${movie.genre} movie rated ${movie.rating}.\n\n${movie.blurb}\n\nWould you like to book it?`;
}

function parseDate(text) {
  const dates = getDates(7);
  const t = text.toLowerCase();
  const today = new Date();

  if (/\btoday\b/.test(t)) return dates[0];
  if (/\btomorrow\b/.test(t)) return dates[1];

  const weekdays = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ];

  const requestedDay = weekdays.findIndex((day) =>
    new RegExp(`\\b${day}\\b`).test(t),
  );

  if (requestedDay !== -1) {
    const offset = (requestedDay - today.getDay() + 7) % 7;
    const index = offset === 0 ? 0 : offset;
    return dates[index] ?? null;
  }

  const monthNames = [
    "january",
    "february",
    "march",
    "april",
    "may",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
  ];

  const month = monthNames.findIndex((name) => t.includes(name));
  const dayMatch = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\b/);

  if (month !== -1 && dayMatch) {
    const day = Number(dayMatch[1]);
    const year = today.getFullYear();
    const candidate = new Date(year, month, day);
    const iso = [
      candidate.getFullYear(),
      String(candidate.getMonth() + 1).padStart(2, "0"),
      String(candidate.getDate()).padStart(2, "0"),
    ].join("-");

    return dates.includes(iso) ? iso : null;
  }

  return null;
}

function parseTime(text, movieId) {
  const match = text.match(
    /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\b/i,
  );

  if (!match) return null;

  const hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  const suffix = match[3]?.toLowerCase().replaceAll(".", "");

  if (hour < 1 || hour > 12 || minute > 59) return null;

  const times = getShowtimes(movieId);

  if (suffix) {
    let convertedHour = hour % 12;
    if (suffix === "pm") convertedHour += 12;

    const candidate = `${String(convertedHour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    return times.includes(candidate) ? candidate : null;
  }

  const morning = `${String(hour % 12).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  const evening = `${String((hour % 12) + 12).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;

  if (times.includes(morning)) return morning;
  if (times.includes(evening)) return evening;

  return null;
}

function parseTickets(text) {
  const result = {};
  const t = text.toLowerCase();

  for (const type of ["adult", "child", "senior"]) {
    const match = t.match(
      new RegExp(
        `\\b(\\d+|${Object.keys(NUMBER_WORDS).join("|")})\\s+${type}s?\\b`,
      ),
    );

    if (match) result[type] = numberFromText(match[1]);
  }

  return Object.keys(result).length ? result : null;
}

function parsePayment(text) {
  const t = text.toLowerCase();

  for (const [phrase, method] of Object.entries(PAYMENT_METHODS)) {
    if (t.includes(phrase)) return method;
  }

  return null;
}

function findSeats(movieId, date, time, count, section) {
  const available = getSeatMap(movieId, date, time).filter(
    (seat) => !seat.taken && seat.section === section,
  );

  if (count <= 0) return null;

  const rows = [...new Set(available.map((seat) => seat.row))];
  const rowCenter = 3.5;
  const seatCenter = 6.5;

  const candidates = [];

  for (const row of rows) {
    const rowSeats = available
      .filter((seat) => seat.row === row)
      .sort((a, b) => a.num - b.num);

    for (let i = 0; i <= rowSeats.length - count; i++) {
      const group = rowSeats.slice(i, i + count);

      const consecutive = group.every(
        (seat, index) => index === 0 || seat.num === group[index - 1].num + 1,
      );

      if (!consecutive) continue;

      const middle = group.reduce((sum, seat) => sum + seat.num, 0) / count;
      const score =
        Math.abs(rows.indexOf(row) - rowCenter) + Math.abs(middle - seatCenter);

      candidates.push({ seats: group.map((seat) => seat.id), score });
    }
  }

  candidates.sort((a, b) => a.score - b.score);
  return candidates[0]?.seats ?? null;
}

function bookingSummary(ctx) {
  const { booking, movie, totalPrice } = ctx;
  const tickets = Object.entries(booking.tickets)
    .filter(([, count]) => count > 0)
    .map(([type, count]) => `${count} ${type}`)
    .join(", ");

  return [
    `Movie: ${movie.title}`,
    `When: ${formatDate(booking.date)} at ${formatTime(booking.time)}`,
    `Tickets: ${tickets}`,
    `Seats: ${booking.seats.join(", ")}`,
    `Name: ${booking.customer.name}`,
    `Email: ${booking.customer.email}`,
    `Payment: ${booking.payment.method}`,
    `Total: $${totalPrice.toFixed(2)}`,
  ].join("\n");
}

function missingBookingStep(ctx) {
  const { booking, movie, totalTickets } = ctx;

  if (!movie) return "movie";
  if (!booking.date || !booking.time) return "showtime";
  if (totalTickets <= 0) return "tickets";
  if (booking.seats.length !== totalTickets) return "seats";
  if (!booking.customer.name) return "name";
  if (!booking.customer.email) return "email";
  if (!booking.payment.method) return "payment";

  return null;
}

export function handleMessage(text, ctx, conversation = {}) {
  const t = text.toLowerCase().trim();
  const { booking, movie, totalTickets } = ctx;

  const result = (reply, navigate, nextConversation = conversation) => ({
    reply,
    navigate,
    conversation: nextConversation,
  });

  const updateConversation = (updates) => ({
    ...conversation,
    ...updates,
  });

  // Confirmation must be an explicit yes/no response.
  if (conversation.awaitingConfirmation) {
    if (/^(yes|yeah|yep|confirm|confirm it|do it|book it)\b/.test(t)) {
      ctx.confirm();
      return result(
        "Your booking is confirmed! Your confirmation details are on the next page.",
        "/confirmation",
        {},
      );
    }

    if (/^(no|nope|cancel|not now)\b/.test(t)) {
      return result(
        "No problem. Your booking is still available to edit. What would you like to change?",
        undefined,
        updateConversation({ awaitingConfirmation: false }),
      );
    }

    return result(
      "Please reply **yes** to confirm the booking, or **no** to cancel.",
    );
  }

  // Greeting and general help.
  if (/^(hi|hey|hello|yo)\b/.test(t)) {
    return result(
      "Hey! I'm CineBuddy. I can help you find a movie and book tickets. Try asking what's playing!",
    );
  }

  if (/\b(help|what can you do|how does this work)\b/.test(t)) {
    return result(
      "I can show movies, recommend something, find showtimes, select tickets and seats, collect your booking details, and help you confirm your booking.",
    );
  }

  // Movie discovery.
  if (
    /what.*(playing|showing)|list.*movies|available movies|now showing/.test(t)
  ) {
    return result(listMovies(), "/");
  }

  if (
    /\b(recommend|suggestion|suggest a movie|what should i watch)\b/.test(t)
  ) {
    return result(recommendMovie(t));
  }

  // Movie selection.
  const selectedMovie = findMovie(text);

  if (selectedMovie && (!movie || selectedMovie.id !== movie.id)) {
    ctx.selectMovie(selectedMovie.id);

    return result(
      `Great choice! **${selectedMovie.title}** is a ${selectedMovie.genre} movie rated ${selectedMovie.rating}.\n\nWhat day would you like to see it? You can choose today, tomorrow, or a day of the week.`,
      "/showtimes",
      { stage: "date" },
    );
  }

  // Handle a date selection.
  const date = parseDate(t);

  if (date && movie && !booking.time) {
    const times = getShowtimes(movie.id);

    if (!times.length) {
      return result(`There aren't any showtimes listed for ${movie.title}.`);
    }

    const time = parseTime(t, movie.id);

    if (time) {
      ctx.selectShowtime(date, time);
      return result(
        `${formatDate(date)} at ${formatTime(time)} selected. How many adult, child, and senior tickets would you like?`,
        "/tickets",
        { stage: "tickets" },
      );
    }

    return result(
      `Available showtimes for ${formatDate(date)}:\n${times.map(formatTime).join(", ")}\n\nWhich time works for you?`,
      "/showtimes",
      { ...conversation, draftDate: date, stage: "time" },
    );
  }

  // Handle a showtime selection.
  if (movie && !booking.time) {
    const time = parseTime(t, movie.id);

    if (time) {
      const selectedDate =
        conversation.draftDate ?? booking.date ?? getDates()[0];
      ctx.selectShowtime(selectedDate, time);

      return result(
        `${formatDate(selectedDate)} at ${formatTime(time)} selected. How many adult, child, and senior tickets would you like?`,
        "/tickets",
        { stage: "tickets", draftDate: null },
      );
    }
  }

  // If the user gives a movie name without selecting it (same movie), continue.
  if (selectedMovie && selectedMovie.id === movie?.id) {
    return result(
      `You're booking **${movie.title}**. What would you like to change?`,
    );
  }

  // Ticket selection.
  const ticketCounts = parseTickets(t);

  if (ticketCounts && movie && booking.time) {
    const nextTickets = {
      adult: ticketCounts.adult ?? booking.tickets.adult,
      child: ticketCounts.child ?? booking.tickets.child,
      senior: ticketCounts.senior ?? booking.tickets.senior,
    };

    const count = Object.values(nextTickets).reduce((sum, n) => sum + n, 0);

    if (count < 1 || count > 10) {
      return result("You need to select between 1 and 10 tickets.");
    }

    ctx.setTickets(nextTickets);

    return result(
      `Got it — ${Object.entries(nextTickets)
        .filter(([, n]) => n > 0)
        .map(([type, n]) => `${n} ${type}`)
        .join(", ")}.\n\nWould you prefer middle, left, or right-side seats?`,
      "/tickets",
      { stage: "seats" },
    );
  }

  // Seat selection.
  const requestedSection = SECTIONS.find((section) => t.includes(section));

  if (
    requestedSection ||
    /\b(seat|seats|seating)\b/.test(t) ||
    conversation.stage === "seats"
  ) {
    if (!movie || !booking.time) {
      return result("Choose a movie and showtime before selecting seats.");
    }

    if (totalTickets < 1) {
      return result("How many tickets would you like?");
    }

    const section = requestedSection ?? "middle";
    const seats = findSeats(
      movie.id,
      booking.date,
      booking.time,
      totalTickets,
      section,
    );

    if (!seats) {
      return result(
        `I couldn't find ${totalTickets} consecutive available seats in the ${section} section. Would you like to try another section?`,
      );
    }

    ctx.pickSeats(seats);

    return result(
      `I've selected ${seats.join(", ")} in the ${section} section. Next, what's the name for the booking?`,
      "/details",
      { stage: "name", seatSection: section },
    );
  }

  // Customer email.
  const email = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0];

  if (email) {
    ctx.setCustomer({ email });

    if (!booking.customer.name) {
      return result(
        "Thanks! What name should I put on the booking?",
        "/details",
        { stage: "name" },
      );
    }

    return result(
      "Email saved. Which payment method would you like: card, PayPal, or gift card?",
      "/payment",
      { stage: "payment" },
    );
  }

  // Customer name.
  const nameMatch = text.match(
    /(?:my name is|name is|i am|i'm|this is)\s+(.+)/i,
  );

  if (nameMatch) {
    const name = nameMatch[1].trim().replace(/[.!?]+$/, "");
    ctx.setCustomer({ name });

    if (!booking.customer.email) {
      return result(
        `Thanks, ${name}. What's your email address for the confirmation?`,
        "/details",
        { stage: "email" },
      );
    }

    return result(
      "Name saved. Which payment method would you like: card, PayPal, or gift card?",
      "/payment",
      { stage: "payment" },
    );
  }

  // Payment selection.
  const payment = parsePayment(t);

  if (payment) {
    ctx.setPayment({ method: payment });
    return result(
      `${payment === "giftcard" ? "Gift card" : payment === "paypal" ? "PayPal" : "Card"} selected. Say **review my booking** when you're ready to see the final summary.`,
      "/payment",
      { stage: "review" },
    );
  }

  // Review and explicit confirmation.
  if (/\b(review|summary|confirm|finish|checkout|pay now)\b/.test(t)) {
    const missing = missingBookingStep(ctx);

    if (missing) {
      const prompts = {
        movie: "First, choose a movie. Ask me what's playing!",
        showtime: "Which date and showtime would you like?",
        tickets: "How many adult, child, and senior tickets would you like?",
        seats: "Would you prefer middle, left, or right-side seats?",
        name: "What's the name for the booking?",
        email: "What's your email address?",
        payment:
          "Which payment method would you like: card, PayPal, or gift card?",
      };

      const routes = {
        movie: "/",
        showtime: "/showtimes",
        tickets: "/tickets",
        seats: "/seats",
        name: "/details",
        email: "/details",
        payment: "/payment",
      };

      return result(prompts[missing], routes[missing], { stage: missing });
    }

    return result(
      `Here's your booking summary:\n\n${bookingSummary(ctx)}\n\nWould you like me to confirm this booking? Reply **yes** or **no**.`,
      "/payment",
      { awaitingConfirmation: true },
    );
  }

  // Help users understand their current position.
  if (/\b(where am i|what next|what should i do next)\b/.test(t)) {
    const steps = {
      "/": "Choose a movie to get started.",
      "/showtimes": "Choose a date and showtime.",
      "/tickets": "Choose how many tickets you need.",
      "/seats": "Choose your seats.",
      "/details": "Enter your name and email address.",
      "/payment": "Choose a payment method and review your booking.",
      "/confirmation": "Your booking is complete!",
    };

    return result(
      steps[ctx.pathname] ?? "Ask me what movies are playing to get started.",
    );
  }

  return result(
    "I'm not sure what you mean. You can ask what's playing, request a recommendation, or tell me what you'd like to book.",
  );
}
