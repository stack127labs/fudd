/** The logo: the two d's of "fudd" in white on an orange rounded square, then the word. */
export function Logo() {
  return (
    <div className="logo">
      <b aria-hidden="true">
        <svg viewBox="0 0 100 100">
          <circle cx="33" cy="61" r="12" />
          <path d="M45 26V73" />
          <circle cx="67" cy="61" r="12" />
          <path d="M79 26V73" />
        </svg>
      </b>
      fudd
    </div>
  )
}
