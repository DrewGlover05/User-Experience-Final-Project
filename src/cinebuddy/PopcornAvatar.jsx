// CineBuddy himself: a striped popcorn bag with eyes.
// mood: 'idle' | 'talking' | 'listening'
export default function PopcornAvatar({ size = 48, mood = 'idle' }) {
  return (
    <svg
      className={`popcorn-avatar ${mood}`}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="CineBuddy"
    >
      {/* popcorn puffs */}
      <g fill="#fff6dc" stroke="#e8c66a" strokeWidth="1">
        <circle cx="16" cy="18" r="7" />
        <circle cx="26" cy="12" r="8" />
        <circle cx="38" cy="12" r="8" />
        <circle cx="48" cy="18" r="7" />
        <circle cx="32" cy="20" r="7" />
        <circle cx="21" cy="22" r="6" />
        <circle cx="43" cy="22" r="6" />
      </g>
      {/* bag */}
      <path d="M11 24 L53 24 L48 60 L16 60 Z" fill="#ffffff" />
      <path d="M11 24 L17 24 L20 60 L16 60 Z" fill="#d93a3a" />
      <path d="M23 24 L29 24 L29.5 60 L24 60 Z" fill="#d93a3a" />
      <path d="M35 24 L41 24 L40 60 L34.5 60 Z" fill="#d93a3a" />
      <path d="M47 24 L53 24 L48 60 L44 60 Z" fill="#d93a3a" />
      <path d="M11 24 L53 24 L48 60 L16 60 Z" fill="none" stroke="#9e2424" strokeWidth="1.5" strokeLinejoin="round" />
      {/* face panel so the eyes read clearly */}
      <rect x="20" y="31" width="24" height="20" rx="8" fill="#ffffff" />
      {/* eyes */}
      <g className="eyes">
        <ellipse cx="27" cy="38" rx="3.2" ry="4" fill="#1f2a44" />
        <ellipse cx="37" cy="38" rx="3.2" ry="4" fill="#1f2a44" />
        <circle cx="28" cy="36.6" r="1.1" fill="#fff" />
        <circle cx="38" cy="36.6" r="1.1" fill="#fff" />
      </g>
      {/* mouth */}
      <ellipse className="mouth" cx="32" cy="46" rx="4" ry="2" fill="#9e2424" />
    </svg>
  )
}
