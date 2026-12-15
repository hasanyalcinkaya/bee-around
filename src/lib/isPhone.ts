/**
 * Whether the page runs on a phone: a touch screen whose short side is
 * phone-sized, so a phone held sideways still counts and a tablet does not.
 * On phones the PDF button opens an A4 portrait sheet as a preview instead
 * of printing the A3 poster at once, because phone browsers print a poster
 * re-packed for printing unreliably.
 */
export const isPhone = (): boolean =>
  typeof window !== 'undefined' &&
  window.matchMedia('(pointer: coarse)').matches &&
  Math.min(window.screen.width, window.screen.height) <= 600
