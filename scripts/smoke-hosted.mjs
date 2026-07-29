import { rendersBirdIQApplication } from "./smoke-hosted-assertions.mjs";

const [canonicalUrlInput, redirectUrlInput] = process.argv.slice(2);

if (!canonicalUrlInput) {
  throw new Error(
    "Usage: node scripts/smoke-hosted.mjs <canonical-url> [redirect-url]",
  );
}

const canonicalUrl = new URL(canonicalUrlInput);
const redirectUrl = redirectUrlInput ? new URL(redirectUrlInput) : null;
const maxAttempts = 12;
const retryDelayMs = 5_000;

function wait(durationMs) {
  return new Promise((resolve) => setTimeout(resolve, durationMs));
}

async function fetchWithRetry(url, options = {}) {
  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(15_000),
      });

      if (response.ok || options.redirect === "manual") {
        return response;
      }

      lastError = new Error(`${url} returned HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }

    if (attempt < maxAttempts) {
      console.log(
        `Attempt ${attempt}/${maxAttempts} failed for ${url}; retrying in ${retryDelayMs / 1_000}s.`,
      );
      await wait(retryDelayMs);
    }
  }

  throw lastError;
}

async function verifyApplication() {
  const response = await fetchWithRetry(canonicalUrl);
  const contentType = response.headers.get("content-type") ?? "";

  if (!contentType.includes("text/html")) {
    throw new Error(
      `${canonicalUrl} returned unexpected content type ${contentType}`,
    );
  }

  const html = await response.text();
  if (!rendersBirdIQApplication(html)) {
    throw new Error(`${canonicalUrl} did not render the BirdIQ application`);
  }

  const assetPaths = [
    ...html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g),
  ].map((match) => match[1]);
  const uniqueAssetPaths = [...new Set(assetPaths)].slice(0, 3);

  if (uniqueAssetPaths.length === 0) {
    throw new Error(`${canonicalUrl} did not reference any built assets`);
  }

  await Promise.all(
    uniqueAssetPaths.map(async (assetPath) => {
      const assetUrl = new URL(assetPath, canonicalUrl);
      const assetResponse = await fetchWithRetry(assetUrl);
      await assetResponse.arrayBuffer();
      console.log(`Verified asset ${assetUrl}`);
    }),
  );

  console.log(`Verified BirdIQ at ${canonicalUrl}`);
}

async function verifyRedirect() {
  if (!redirectUrl) {
    return;
  }

  const probePath = "/deployment-smoke?source=github-actions";
  const sourceUrl = new URL(probePath, redirectUrl);
  const expectedUrl = new URL(probePath, canonicalUrl);
  const response = await fetchWithRetry(sourceUrl, { redirect: "manual" });
  const location = response.headers.get("location");

  if (response.status !== 308) {
    throw new Error(
      `${sourceUrl} returned HTTP ${response.status}; expected HTTP 308`,
    );
  }

  if (location !== expectedUrl.toString()) {
    throw new Error(
      `${sourceUrl} redirected to ${location}; expected ${expectedUrl}`,
    );
  }

  console.log(`Verified ${sourceUrl} redirects permanently to ${expectedUrl}`);
}

await verifyApplication();
await verifyRedirect();
