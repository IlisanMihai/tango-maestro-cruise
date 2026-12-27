import { describe, expect, it } from "vitest";
import { bucharestToday, currentPrice, earlyBirdActive, packageKey } from "./pricing";

const pkg = {
  id: "p1",
  name: "Full pass",
  price: "120 €",
  super_early: { price: "80 €", places: 10 },
  early: { price: "100 €", until: "2027-03-01" },
};
const feb = new Date("2027-02-10T10:00:00Z");

describe("price steps", () => {
  it("gives super early bird while places are left", () => {
    expect(currentPrice(pkg, 0, feb)).toEqual({ tier: "super_early", price: "80 €", placesLeft: 10 });
    expect(currentPrice(pkg, 9, feb)).toMatchObject({ tier: "super_early", placesLeft: 1 });
  });

  it("then early bird until the end of its day in Romania, then standard", () => {
    expect(currentPrice(pkg, 10, feb)).toEqual({ tier: "early", price: "100 €", until: "2027-03-01" });
    // 1 March 23:30 in Romania is 21:30 UTC: still early bird
    expect(currentPrice(pkg, 10, new Date("2027-03-01T21:30:00Z")).tier).toBe("early");
    // 2 March 00:30 in Romania
    expect(currentPrice(pkg, 10, new Date("2027-03-01T22:30:00Z"))).toEqual({ tier: "standard", price: "120 €" });
  });

  it("a package may have only some steps, or none", () => {
    expect(currentPrice({ name: "A", price: "50 €" }, 0, feb)).toEqual({ tier: "standard", price: "50 €" });
    expect(currentPrice({ name: "A", price: "50 €", early: pkg.early }, 0, feb).tier).toBe("early");
    expect(currentPrice({ name: "A", price: "50 €", super_early: pkg.super_early }, 10, feb).tier).toBe("standard");
  });

  it("works with Romanian days and old packages without id", () => {
    expect(bucharestToday(new Date("2027-03-01T22:30:00Z"))).toBe("2027-03-02");
    expect(earlyBirdActive("2027-03-01", new Date("2027-03-01T10:00:00Z"))).toBe(true);
    expect(packageKey({ name: "Full pass", price: "1" })).toBe("Full pass");
    expect(packageKey(pkg)).toBe("p1");
  });
});
