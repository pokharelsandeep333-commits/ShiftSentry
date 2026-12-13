import sharp from "sharp";

/** The stored square's edge, in px: twice the 36-44px avatar, for sharp screens. */
export const PHOTO_EDGE = 256;
/**
 * The largest upload the server will read. The browser shrinks a photo before
 * sending it (`photo-field.tsx`), so a real upload is far below this; it is a
 * ceiling against a crafted request, and it sits under the Server Action body
 * limit (1 MB) so the friendly message wins over the framework's error.
 */
export const MAX_UPLOAD_BYTES = 900 * 1024;
/** What the database accepts (`profile_photos_size`). */
export const MAX_STORED_BYTES = 200_000;
/** About 6,300 x 6,300: enough for any phone photo, refuses a decompression bomb. */
const MAX_INPUT_PIXELS = 40_000_000;
/**
 * Formats decoded from the bytes themselves, never from the file name or the
 * browser's MIME type. No SVG: it is a document, not a photo. sharp's `heif`
 * reads AVIF; HEVC-coded HEIC is not in its build, but the browser converts a
 * phone's HEIC to JPEG before upload wherever it can show one.
 */
const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp", "gif", "heif", "tiff"]);

export type PhotoResult = { ok: true; webp: Buffer } | { ok: false; message: string };

/**
 * Turns an uploaded image into the stored photo: EXIF-rotated, cropped to the
 * centre square, 256px, WebP. Re-encoding drops every byte of the original's
 * metadata (EXIF, GPS, XMP, ICC beyond sRGB), since sharp writes none unless
 * asked; `photo.test.ts` checks a GPS-tagged JPEG comes out clean.
 */
export async function normalizeProfilePhoto(input: Uint8Array): Promise<PhotoResult> {
  if (input.byteLength === 0) return { ok: false, message: "Choose a photo to upload." };
  if (input.byteLength > MAX_UPLOAD_BYTES) return { ok: false, message: "That photo is too large. Try a smaller one." };
  try {
    const source = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error", animated: false });
    const { format } = await source.metadata();
    if (!format || !ACCEPTED_FORMATS.has(format)) return { ok: false, message: "Use a JPG, PNG, WebP, GIF, AVIF or HEIC photo." };
    const webp = await source.rotate().resize(PHOTO_EDGE, PHOTO_EDGE, { fit: "cover", position: "attention" }).webp({ quality: 82, effort: 4 }).toBuffer();
    if (webp.byteLength > MAX_STORED_BYTES) return { ok: false, message: "That photo could not be saved. Try another one." };
    return { ok: true, webp };
  } catch {
    return { ok: false, message: "That file could not be read as a photo. Try a JPG or PNG." };
  }
}

/** PostgREST sends and returns bytea as `\x` followed by hex. */
export const toByteaHex = (bytes: Uint8Array) => `\\x${Buffer.from(bytes).toString("hex")}`;
export function fromByteaHex(value: string): Buffer | null {
  return /^\\x(?:[0-9a-f]{2})+$/i.test(value) ? Buffer.from(value.slice(2), "hex") : null;
}
