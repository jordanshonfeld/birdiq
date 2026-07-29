export function rendersBirdIQApplication(html) {
  const title = html.match(
    /<title(?:\s[^>]*)?>([\s\S]*?)<\/title>/i,
  )?.[1];

  return title?.includes("BirdIQ") ?? false;
}
