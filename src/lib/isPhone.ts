/**
 * Whether the page runs on a phone: a touch screen whose short side is
 * phone-sized, so a phone held sideways still counts and a tablet does not.
 * Phones get a Share button in place of PDF, because their browsers print
 * the poster unreliably and a printed poster is better made on a computer.
 */
export const isPhone = (): boolean =>
  typeof window !== 'undefined' &&
  window.matchMedia('(pointer: coarse)').matches &&
  Math.min(window.screen.width, window.screen.height) <= 600
