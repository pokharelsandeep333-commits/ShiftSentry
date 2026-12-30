let quietAt: number | null = null;

/**
 * Moves the page without it counting as someone scrolling. The shift log keeps
 * the page's scroll in step with the card in front; the phone's tab bar folds
 * down on a scroll and must not on that (`useCompactOnScroll`).
 */
export function scrollQuietly(top: number) {
  quietAt = top;
  window.scrollTo({ top, behavior: "instant" });
}

/** Whether the page stands where it was last put quietly. */
export const isQuietScroll = (top: number) => quietAt !== null && Math.abs(top - quietAt) < 2;
