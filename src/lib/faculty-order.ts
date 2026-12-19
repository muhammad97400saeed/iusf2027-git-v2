/**
 * The order in which the website shows the faculties: the faculty tabs, the
 * home page, the faculty index and the forms. Fixed here on request, so it
 * does not depend on the "Order" values stored in the database.
 *
 * Faculties that are not listed (added later in the dashboard) follow these,
 * in their stored order. To change the order, reorder this list and deploy.
 */
export const FACULTY_DISPLAY_ORDER: readonly string[] = [
  "physical-therapy",
  "arts",
  "nursing",
  "computers-it",
  "engineering",
  "business-economics",
  "dentistry",
  "pharmacy",
];

/** Sorts faculties into display order; keeps the given order for unlisted ones. */
export function sortForDisplay<T extends { slug: string }>(faculties: readonly T[]): T[] {
  const rank = (slug: string) => {
    const i = FACULTY_DISPLAY_ORDER.indexOf(slug);
    return i === -1 ? FACULTY_DISPLAY_ORDER.length : i;
  };
  // Array.prototype.sort is stable, so unlisted faculties keep their stored order.
  return [...faculties].sort((a, b) => rank(a.slug) - rank(b.slug));
}
