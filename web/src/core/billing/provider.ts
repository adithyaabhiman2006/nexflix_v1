import 'server-only';

/*
 * The payment provider's hosted checkout. Card numbers are only ever typed on the provider's page;
 * we never see or store them.
 *
 * No provider has been chosen yet. Until one is, development uses a simulator page
 * (/[lang]/dev/gateway/[id]) where the tester picks the outcome, and production refuses to
 * start a checkout. Adding the real provider means: create its hosted checkout here, and call
 * settleCheckout() from its signed webhook. Nothing else changes.
 */

export type ProviderName = 'simulator';

export function activeProvider(): ProviderName | null {
  const configured = process.env.PAYMENT_PROVIDER;
  if (configured) return null; // a real provider is named but not built yet: refuse rather than fake it
  return process.env.NODE_ENV === 'production' ? null : 'simulator';
}

/** Where to send the customer to pay. */
export function hostedCheckoutUrl(provider: ProviderName, checkoutId: string, lang: string): string {
  switch (provider) {
    case 'simulator': return `/${lang}/dev/gateway/${checkoutId}`;
  }
}

/** The simulator settles checkouts only outside production. */
export const simulatorEnabled = () => process.env.NODE_ENV !== 'production' && !process.env.PAYMENT_PROVIDER;
