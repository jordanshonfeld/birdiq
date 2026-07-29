import { describe, expect, it } from "vitest";

import { rendersBirdIQApplication } from "../scripts/smoke-hosted-assertions.mjs";

describe("hosted smoke assertions", () => {
  it("accepts the Daily BirdIQ Challenge title", () => {
    expect(
      rendersBirdIQApplication(`
        <!doctype html>
        <html>
          <head>
            <title>Daily BirdIQ Challenge — Bird Identification by Sight &amp; Sound</title>
          </head>
        </html>
      `),
    ).toBe(true);
  });

  it("accepts the legacy BirdIQ-first title", () => {
    expect(
      rendersBirdIQApplication(
        "<html><head><title>BirdIQ — Bird Study</title></head></html>",
      ),
    ).toBe(true);
  });

  it("rejects BirdIQ text outside the document title", () => {
    expect(
      rendersBirdIQApplication(
        "<html><head><title>Another application</title></head><body>BirdIQ</body></html>",
      ),
    ).toBe(false);
  });

  it("rejects a document without a title", () => {
    expect(
      rendersBirdIQApplication("<html><body>BirdIQ</body></html>"),
    ).toBe(false);
  });
});
