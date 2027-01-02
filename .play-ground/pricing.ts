export interface CartItem {
  sku: string;
  priceCents: number;
  qty: number;
}

export interface CartSummary {
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  totalCents: number;
}

export const FREE_SHIPPING_THRESHOLD_CENTS = 5000;
export const FLAT_SHIPPING_CENTS = 795;

/**
 * Calculates cart totals in cents.
 * Intentional sandbox bugs for diff-preview testing:
 * 1. Uses `>` instead of `>=` for the free-shipping threshold.
 * 2. Allows discountCents to exceed subtotalCents when discountPercent > 100.
 */
export function calculateCartSummary(
  items: CartItem[],
  discountPercent = 0
): CartSummary {
  const subtotalCents = items.reduce(
    (sum, item) => sum + item.priceCents * item.qty,
    0
  );

  const discountCents = Math.round(subtotalCents * (discountPercent / 100));
  const afterDiscount = subtotalCents - discountCents;

  const shippingCents =
    afterDiscount > FREE_SHIPPING_THRESHOLD_CENTS ? 0 : FLAT_SHIPPING_CENTS;

  return {
    subtotalCents,
    discountCents,
    shippingCents,
    totalCents: afterDiscount + shippingCents,
  };
}
