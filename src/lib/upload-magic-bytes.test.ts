import { describe, expect, it } from "vitest";
import { detectImageType, readImage } from "@/lib/vision-request";

const b64 = (bytes: number[] | string) =>
  typeof bytes === "string" ? Buffer.from(bytes, "latin1").toString("base64") : Buffer.from(bytes).toString("base64");

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13];
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46];

function post(imageDataUrl: unknown) {
  return readImage(
    new Request("http://localhost/api/vision", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ imageDataUrl }),
    }),
  );
}

describe("image upload magic bytes", () => {
  it("accepts a real PNG and a real JPEG", async () => {
    expect(detectImageType(b64(PNG))).toBe("image/png");
    expect(detectImageType(b64(JPEG))).toBe("image/jpeg");
    expect(await post("data:image/png;base64," + b64(PNG))).toHaveProperty("dataUrl");
    expect(await post("data:image/jpeg;base64," + b64(JPEG))).toHaveProperty("dataUrl");
  });

  it("rejects HTML labeled as PNG with 415", async () => {
    const result = await post("data:image/png;base64," + b64("<html><script>alert(1)</script></html>"));
    expect(result).toMatchObject({ status: 415 });
  });

  it("rejects an executable labeled as PNG with 415", async () => {
    const result = await post("data:image/png;base64," + b64([0x4d, 0x5a, 0x90, 0x00, 0x03, 0, 0, 0, 0x04]));
    expect(result).toMatchObject({ status: 415 });
  });

  it("rejects SVG and an ELF binary labeled as JPEG", async () => {
    expect(await post("data:image/jpeg;base64," + b64("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toMatchObject({ status: 415 });
    expect(await post("data:image/jpeg;base64," + b64([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0]))).toMatchObject({ status: 415 });
  });

  it("still rejects a declared non-image type with 400", async () => {
    expect(await post("data:text/html;base64," + b64("<html>"))).toMatchObject({ status: 400 });
  });
});
