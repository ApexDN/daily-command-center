/**
 * MERAKI wordmark recreated from the supplied black logo: geometric block
 * letters, the E drawn as three bars, and the A as an open triangle with a
 * dot. Uses currentColor so it inverts cleanly on the dark theme.
 */
export function MerakiLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 188 46"
      className={className}
      role="img"
      aria-label="Meraki"
      fill="currentColor"
    >
      {/* M */}
      <polygon points="0,38 0,8 9,8 17,19 25,8 34,8 34,38 26,38 26,21 17,31 8,21 8,38" />
      {/* E as three bars */}
      <rect x="42" y="8" width="24" height="6" />
      <rect x="42" y="20" width="24" height="6" />
      <rect x="42" y="32" width="24" height="6" />
      {/* R */}
      <rect x="74" y="8" width="7" height="30" />
      <rect x="74" y="8" width="23" height="6" />
      <rect x="90" y="8" width="7" height="13" />
      <rect x="74" y="20" width="23" height="6" />
      <polygon points="85,26 99,38 90,38 79,27" />
      {/* A as open triangle with dot */}
      <polygon points="106,38 121,8 136,38 128.5,38 121,22 113.5,38" />
      <circle cx="121" cy="31" r="2.8" />
      {/* K */}
      <rect x="144" y="8" width="7" height="30" />
      <polygon points="151,21 163,8 171,8 158,23" />
      <polygon points="156,24 172,38 163,38 149,26" />
      {/* I */}
      <rect x="178" y="8" width="7" height="30" />
    </svg>
  )
}
