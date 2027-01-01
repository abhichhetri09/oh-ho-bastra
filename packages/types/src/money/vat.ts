/** Finnish standard VAT, already included in prices. It is not added on top. */
export const VAT_PERCENT = 25.5;

/** The VAT already inside a VAT-inclusive amount, in cents. */
export function vatIncluded(gross: number): number {
  if (gross <= 0) return 0;
  return Math.round((gross * VAT_PERCENT) / (100 + VAT_PERCENT));
}
