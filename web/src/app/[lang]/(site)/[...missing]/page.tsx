import { notFound } from 'next/navigation';

/* Always throws, so there is no page for instant-navigation validation to check. */
export const instant = false;

/* Any address that matches no page shows the site's own "not found" page, with nav and footer. */
export default function Missing() {
  notFound();
}
