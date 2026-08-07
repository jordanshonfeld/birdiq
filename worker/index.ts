/** Cloudflare Worker entry point for BirdIQ. */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";
import {
  handleDailyChallengeRequest,
  warmDailyChallenges,
} from "./daily-challenge";

const CANONICAL_HOSTNAME = "bird-iq.com";
const WWW_HOSTNAME = `www.${CANONICAL_HOSTNAME}`;

// Image security config. SVG sources with .svg extension auto-skip the
// optimization endpoint on the client side (served directly, no proxy).
// To route SVGs through the optimizer (with security headers), set
// dangerouslyAllowSVG: true in next.config.js and uncomment below:
// const imageConfig: ImageConfig = { dangerouslyAllowSVG: true };

function toCloudflareImageFormat(
  format: string,
): ImageOutputOptions["format"] {
  switch (format) {
    case "image/avif":
    case "image/gif":
    case "image/jpeg":
    case "image/png":
    case "image/webp":
    case "rgb":
    case "rgba":
      return format;
    default:
      return "image/jpeg";
  }
}

const worker = {
  async fetch(
    request: Request,
    env: CloudflareBindings,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);

    if (url.hostname === WWW_HOSTNAME) {
      url.hostname = CANONICAL_HOSTNAME;
      return Response.redirect(url.toString(), 308);
    }

    if (url.pathname === "/api/daily") {
      return handleDailyChallengeRequest(request, env);
    }

    if (url.pathname === "/_vinext/image") {
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      return handleImageOptimization(request, {
        fetchAsset: (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))),
        transformImage: async (body, { width, format, quality }) => {
          const result = await env.IMAGES.input(body)
            .transform(width > 0 ? { width } : {})
            .output({ format: toCloudflareImageFormat(format), quality });
          return result.response();
        },
      }, allowedWidths);
    }

    return handler.fetch(request, env, ctx);
  },
  scheduled(
    controller: ScheduledController,
    env: CloudflareBindings,
    ctx: ExecutionContext,
  ) {
    ctx.waitUntil(
      warmDailyChallenges(env.DB, new Date(controller.scheduledTime)),
    );
  },
};

export default worker;
