// The mockups are small drawings: the phone layout is 360 wide and the desktop layout about 920 wide.
// The whole page is zoomed so the layout fills the real screen and keeps the drawn proportions.

const PHONE_DESIGN_WIDTH = 360
const DESKTOP_DESIGN_WIDTH = 920
/** Same breakpoint as the narrow-viewport rules in styles.css. */
const PHONE_MAX_WIDTH = 760

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

/** Zoom factor for a viewport this many CSS pixels wide. Never below 1. */
export function scaleFor(width: number): number {
  const raw = width <= PHONE_MAX_WIDTH ? clamp(width / PHONE_DESIGN_WIDTH, 1, 1.5) : clamp(width / DESKTOP_DESIGN_WIDTH, 1, 1.4)
  return Math.round(raw * 100) / 100
}

/** Zoom the page now and whenever the window changes size. `--zoom` lets CSS undo it for viewport units. */
export function applyScale(): void {
  const root = document.documentElement
  const set = () => {
    const zoom = String(scaleFor(window.innerWidth))
    root.style.setProperty('zoom', zoom)
    root.style.setProperty('--zoom', zoom)
  }
  set()
  window.addEventListener('resize', set)
}
