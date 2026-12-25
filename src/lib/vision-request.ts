import { resilient } from "@/lib/healing";
import { parseIngredientPayload } from "@/lib/vision";
import { RouterError, completeVision } from "@/lib/xai-server";

export async function readImage(
  request: Request,
): Promise<{ dataUrl: string } | { error: string; status: number }> {
  const body = (await request.json().catch(() => null)) as { imageDataUrl?: unknown } | null;
  const dataUrl = body?.imageDataUrl;
  if (typeof dataUrl !== "string" || !/^data:image\/(jpeg|jpg|png);base64,/i.test(dataUrl)) {
    return { error: "Send a JPEG or PNG data URL.", status: 400 };
  }
  if (dataUrl.length > 8_000_000) return { error: "That photo is too large.", status: 413 };
  // Trust the bytes, not the declared type: the label in the data URL is caller-controlled.
  const detected = detectImageType(dataUrl.slice(dataUrl.indexOf(",") + 1));
  if (!detected) {
    return { error: "That file is not a JPEG or PNG image.", status: 415 };
  }
  return { dataUrl };
}

export async function runVision(key: string, baseUrl: string, model: string, imageDataUrl: string) {
  const report = await resilient({
    op: "vision",
    timeoutMs: 20_000,
    retries: 1,
    isRetryable: (error) => error instanceof RouterError && (error.status >= 500 || error.status === 429),
    run: async (_attempt, signal) =>
      parseIngredientPayload(await completeVision({ key, baseUrl, model, imageDataUrl, signal })),
    fallback: () => [] as ReturnType<typeof parseIngredientPayload>,
  });
  const ingredients = report.value ?? [];
  const sawFood = report.outcome === "verified" && ingredients.length > 0;
  return {
    mode: sawFood ? "grok" : "fallback",
    ingredients,
    model,
    events: report.events,
    reason: sawFood
      ? undefined
      : "Your model provider did not return ingredients. Enter them by hand, or load the sample shelf.",
  };
}

/** Returns the image type from the file's magic bytes, or null if it is not a JPEG or PNG. */
export function detectImageType(base64: string): "image/png" | "image/jpeg" | null {
  const bytes = Buffer.from(base64.slice(0, 32), "base64");
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((b, i) => bytes[i] === b)) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  return null;
}
