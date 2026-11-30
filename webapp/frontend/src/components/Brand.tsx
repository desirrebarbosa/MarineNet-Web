export function Brand() {
  return (
    <a className="brand" href="#home" aria-label="MarineNet home">
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <path
          d="M3 10V3h7M22 3h7v7M29 22v7h-7M10 29H3v-7"
          fill="none"
          stroke="#0B6F80"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M7.7 20.7C7.1 18.5 7 15.5 8.9 12.6c.8-1.2 1.8-1.5 2.8-1.4 2.8.4 4.1 3.3 5.3 5.3 1.8 3 3.6 5.2 5.1 5.2 2.1 0 2.9-7.2 2.9-11.5-5 3.3-12.5 7.3-17.3 10.5z"
          fill="#D8ECEF"
          stroke="#0C2233"
          strokeWidth="1.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <ellipse cx="9.8" cy="14.4" rx=".5" ry=".85" transform="rotate(20 9.8 14.4)" fill="#0C2233" />
        <path d="M7.9 17.2l1.4-.1" fill="none" stroke="#0C2233" strokeWidth="1" strokeLinecap="round" />
      </svg>
      <span>
        Marine<b>Net</b>
      </span>
    </a>
  )
}
