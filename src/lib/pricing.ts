import type { RegistrationPackage } from "./supabase";
import { EVENT_TIME_ZONE } from "./events";

/**
 * Price steps of a package, in the order they apply:
 * 1. super early bird: the first N sign-ups of the package;
 * 2. early bird: until a date (inclusive, Romanian time);
 * 3. standard.
 * The database applies the same rules when a sign-up is sent (claim_registration_price),
 * so the price a visitor sees is checked again at that moment.
 */
export type PriceTier = "super_early" | "early" | "standard";

export const TIER_LABELS: Record<PriceTier, string> = {
  super_early: "Super early bird",
  early: "Early bird",
  standard: "Standard",
};

export type CurrentPrice = {
  tier: PriceTier;
  price: string;
  /** super early bird: places still at that price */
  placesLeft?: number;
  /** early bird: last day at that price (YYYY-MM-DD) */
  until?: string;
};

/** Package id used by the counts; older packages without one fall back to their name. */
export const packageKey = (pkg: RegistrationPackage): string => pkg.id || pkg.name;

const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: EVENT_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Today's date in Romania, "YYYY-MM-DD". */
export const bucharestToday = (now = new Date()): string => dayFormatter.format(now);

/** The early bird price still applies on `until` itself. */
export const earlyBirdActive = (until: string, now = new Date()): boolean => bucharestToday(now) <= until;

/** Price that applies now, given how many super early bird places are already used. */
export function currentPrice(pkg: RegistrationPackage, superEarlyUsed: number, now = new Date()): CurrentPrice {
  if (pkg.super_early && superEarlyUsed < pkg.super_early.places) {
    return { tier: "super_early", price: pkg.super_early.price, placesLeft: pkg.super_early.places - superEarlyUsed };
  }
  if (pkg.early && earlyBirdActive(pkg.early.until, now)) {
    return { tier: "early", price: pkg.early.price, until: pkg.early.until };
  }
  return { tier: "standard", price: pkg.price };
}

/** A new random id for a package. */
export const newPackageId = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
