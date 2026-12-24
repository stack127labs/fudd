import { describe, expect, it } from 'vitest'
import { scaleFor } from './scale'

describe('scaleFor', () => {
  it('keeps the phone layout 360 wide', () => {
    expect(scaleFor(320)).toBe(1)
    expect(scaleFor(360)).toBe(1)
    expect(scaleFor(390)).toBe(1.08)
    expect(scaleFor(446)).toBe(1.24)
    expect(scaleFor(760)).toBe(1.5)
  })

  it('grows the desktop layout with the window, up to 1.4', () => {
    expect(scaleFor(761)).toBe(1)
    expect(scaleFor(920)).toBe(1)
    expect(scaleFor(1280)).toBe(1.39)
    expect(scaleFor(1470)).toBe(1.4)
    expect(scaleFor(2560)).toBe(1.4)
  })
})
