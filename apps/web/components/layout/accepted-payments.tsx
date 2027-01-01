/**
 * Small marks for the ways shoppers can pay. Checkout is Stripe, which
 * takes cards, Link, and the wallets that sit on top of cards.
 */
const methods = [
  { name: "Visa", Mark: VisaMark, wide: false },
  { name: "Mastercard", Mark: MastercardMark, wide: false },
  { name: "American Express", Mark: AmexMark, wide: false },
  { name: "Link", Mark: LinkMark, wide: true },
  { name: "Apple Pay", Mark: ApplePayMark, wide: false },
  { name: "Google Pay", Mark: GooglePayMark, wide: false },
] as const;

export function AcceptedPayments() {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span>We accept</span>
      <ul
        className="flex flex-wrap items-center gap-1.5"
        aria-label="We accept"
      >
        {methods.map(({ name, Mark, wide }) => (
          <li key={name}>
            <span
              title={name}
              className={
                wide
                  ? "inline-flex h-6 w-11 items-center justify-center rounded-[3px] border border-black/10 bg-white"
                  : "inline-flex h-6 w-[2.35rem] items-center justify-center rounded-[3px] border border-black/10 bg-white"
              }
            >
              <Mark />
              <span className="sr-only">{name}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function VisaMark() {
  return (
    <svg viewBox="0 0 48 16" className="h-3 w-8" aria-hidden>
      <text
        x="24"
        y="12.5"
        textAnchor="middle"
        fill="#1A1F71"
        fontFamily="Arial, Helvetica, sans-serif"
        fontSize="12"
        fontStyle="italic"
        fontWeight="700"
        letterSpacing="0.5"
      >
        VISA
      </text>
    </svg>
  );
}

function MastercardMark() {
  return (
    <svg viewBox="0 0 32 20" className="h-3.5 w-6" aria-hidden>
      <circle cx="12" cy="10" r="7" fill="#EB001B" />
      <circle cx="20" cy="10" r="7" fill="#F79E1B" />
      <path d="M16 4.4a7 7 0 0 1 0 11.2 7 7 0 0 1 0-11.2Z" fill="#FF5F00" />
    </svg>
  );
}

function AmexMark() {
  return (
    <svg viewBox="0 0 48 16" className="h-3.5 w-[2.15rem]" aria-hidden>
      <rect width="48" height="16" rx="1.5" fill="#2E77BC" />
      <text
        x="24"
        y="11.5"
        textAnchor="middle"
        fill="#fff"
        fontFamily="Arial, Helvetica, sans-serif"
        fontSize="7.5"
        fontWeight="700"
        letterSpacing="0.4"
      >
        AMEX
      </text>
    </svg>
  );
}

function LinkMark() {
  return (
    <svg viewBox="0 0 52 16" className="h-3 w-10" aria-hidden>
      <circle cx="8" cy="8" r="6.2" fill="#00D66F" />
      <path
        d="M6.4 5.2 10.2 8 6.4 10.8"
        fill="none"
        stroke="#011E0F"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <text
        x="17"
        y="12"
        fill="#011E0F"
        fontFamily="Arial, Helvetica, sans-serif"
        fontSize="10"
        fontWeight="700"
      >
        link
      </text>
    </svg>
  );
}

function ApplePayMark() {
  return (
    <svg viewBox="0 0 48 16" className="h-3 w-9" aria-hidden>
      <path
        fill="#111"
        d="M9.4 2.6c.45-.55.75-1.3.67-2.05-.65.03-1.43.44-1.9 1-.42.48-.78 1.26-.68 2 .72.06 1.46-.37 1.91-.95Zm.64 1.05c-1.05-.06-1.95.6-2.45.6s-1.28-.57-2.1-.55c-1.08.02-2.08.63-2.63 1.6-1.13 1.95-.29 4.84.8 6.42.54.77 1.17 1.64 2.02 1.61.8-.03 1.11-.52 2.08-.52s1.25.52 2.1.5c.87-.02 1.42-.78 1.95-1.56.62-.9.87-1.77.88-1.82-.02 0-1.7-.65-1.72-2.58-.02-1.61 1.32-2.38 1.38-2.42-.76-1.1-1.93-1.23-2.31-1.28Z"
      />
      <text
        x="20.5"
        y="12"
        fill="#111"
        fontFamily="Arial, Helvetica, sans-serif"
        fontSize="9"
        fontWeight="600"
      >
        Pay
      </text>
    </svg>
  );
}

function GooglePayMark() {
  return (
    <svg viewBox="0 0 46 16" className="h-3 w-10" aria-hidden>
      <path
        fill="#4285F4"
        d="M8.05 8.18c0-.5-.04-.98-.13-1.44H4.1v2.72h2.22a1.9 1.9 0 0 1-.82 1.25v1.03h1.33c.78-.72 1.22-1.78 1.22-3.56Z"
      />
      <path
        fill="#34A853"
        d="M4.1 12.7c1.11 0 2.04-.37 2.72-1l-1.33-1.03c-.37.25-.84.4-1.39.4-1.07 0-1.97-.72-2.3-1.69H.44v1.06A4.1 4.1 0 0 0 4.1 12.7Z"
      />
      <path
        fill="#FBBC05"
        d="M1.8 9.38a2.46 2.46 0 0 1 0-1.56V6.76H.44a4.1 4.1 0 0 0 0 3.68L1.8 9.38Z"
      />
      <path
        fill="#EA4335"
        d="M4.1 5.53c.6 0 1.14.21 1.57.61l1.17-1.17A4.07 4.07 0 0 0 4.1 3.9 4.1 4.1 0 0 0 .44 6.76L1.8 7.82c.33-.97 1.23-1.69 2.3-1.69Z"
      />
      <text
        x="11.2"
        y="12"
        fill="#3C4043"
        fontFamily="Arial, Helvetica, sans-serif"
        fontSize="9"
        fontWeight="600"
      >
        Pay
      </text>
    </svg>
  );
}
