import Decimal from "decimal.js";

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export { Decimal };

export function dec(v: string | number | Decimal): Decimal {
  return new Decimal(v);
}

export function fixed(v: Decimal, places: number): string {
  return v.toDecimalPlaces(places, Decimal.ROUND_HALF_UP).toFixed(places);
}

export function plain(v: Decimal): string {
  return v.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toFixed();
}
