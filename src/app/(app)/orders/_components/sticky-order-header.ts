/**
 * Wrapper classes for the Create / Edit Order title bar. From tablet width up it sticks to
 * the top of the page scroller, so Back and Submit / Save stay in reach while scrolling the
 * models. The wrapper reaches the scroller's edges (its padding is px-5 sm:px-7 lg:px-10,
 * py-6) and paints the page background, so rows scroll under it, not beside it. Phones keep
 * the bar in the flow; they submit from the bar pinned to the bottom.
 */
export const STICKY_ORDER_HEADER_CLASS =
  "md:sticky md:top-0 md:z-30 md:-mx-7 md:-mt-6 md:bg-background md:px-7 md:pt-6 md:pb-3 lg:-mx-10 lg:px-10";
