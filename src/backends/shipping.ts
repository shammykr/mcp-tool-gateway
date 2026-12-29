/** Demo tool 2: a plain HTTP service, with a flat rate card instead of a carrier API. */
export function getShippingQuote(input: { country: string; weight_kg: number }) {
  const domestic = input.country === "US";
  const baseCents = domestic ? 500 : 1800;
  const perKgCents = domestic ? 120 : 450;
  return {
    country: input.country,
    price_cents: Math.round(baseCents + perKgCents * input.weight_kg),
    estimated_days: domestic ? 3 : 9,
  };
}
