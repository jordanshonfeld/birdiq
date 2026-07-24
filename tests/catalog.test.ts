import { describe, expect, it } from "vitest";
import catalog from "../data/midwest-birds.json";

describe("Midwest catalog", () => {
  it("contains a broad regular-occurrence pool", () => {
    expect(catalog.species.length).toBeGreaterThan(300);
    expect(catalog.methodology.states).toHaveLength(12);
  });

  it("uses stable, unique identifiers and common names", () => {
    expect(new Set(catalog.species.map((bird) => bird.id)).size).toBe(catalog.species.length);
    expect(new Set(catalog.species.map((bird) => bird.commonName)).size).toBe(catalog.species.length);
  });

  it("excludes known accidentals from the first version", () => {
    const names = new Set(catalog.species.map((bird) => bird.commonName));
    expect(names.has("American Flamingo")).toBe(false);
    expect(names.has("Ancient Murrelet")).toBe(false);
    expect(names.has("Brown Booby")).toBe(false);
  });

  it("retains familiar residents and regular migrants", () => {
    const names = new Set(catalog.species.map((bird) => bird.commonName));
    expect(names.has("American Robin")).toBe(true);
    expect(names.has("Blackpoll Warbler")).toBe(true);
    expect(names.has("Sandhill Crane")).toBe(true);
  });
});
