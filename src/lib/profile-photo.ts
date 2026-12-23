import sharp from "sharp";
import { createSerialQueue } from "@/lib/rate-limit";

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
/** 2,000 x 2,000. The browser sends at most 512 x 512, so this leaves plenty of room. */
export const MAX_INPUT_PIXELS = 4_000_000;
/** Photos in line behind the one being processed. Past this, the upload is asked to try again. */
const MAX_WAITING_PHOTOS = 10;
const oneAtATime = createSerialQueue({ maxWaiting: MAX_WAITING_PHOTOS });

const UNREADABLE = "That file could not be read as a photo. Try a JPG or PNG.";

/**
 * Every JPEG starts with these bytes. JPEG is all the server takes, because
 * the browser redraws whatever was picked (PNG, WebP, GIF, AVIF, HEIC) as a
 * JPEG before sending it. Read from the bytes themselves, never from the file
 * name or the browser's MIME type.
 */
const isJpeg = (input: Uint8Array) => input[0] === 0xff && input[1] === 0xd8 && input[2] === 0xff;

export type PhotoResult = { ok: true; webp: Buffer } | { ok: false; message: string };

/**
 * Turns an uploaded JPEG into the stored photo: EXIF-rotated, cropped to the
 * centre square, 256px, WebP. Re-encoding drops every byte of the original's
 * metadata (EXIF, GPS, XMP, ICC beyond sRGB), since sharp writes none unless
 * asked; `profile-photo.test.ts` checks a GPS-tagged JPEG comes out clean.
 * Photos are processed one at a time for the whole server.
 */
export async function normalizeProfilePhoto(input: Uint8Array): Promise<PhotoResult> {
  if (input.byteLength === 0) return { ok: false, message: "Choose a photo to upload." };
  if (input.byteLength > MAX_UPLOAD_BYTES) return { ok: false, message: "That photo is too large. Try a smaller one." };
  if (!isJpeg(input)) return { ok: false, message: UNREADABLE };
  return (await oneAtATime(() => encodePhoto(input))) ?? { ok: false, message: "Photo uploads are busy right now. Try again in a moment." };
}

async function encodePhoto(input: Uint8Array): Promise<PhotoResult> {
  try {
    const source = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" });
    const { format } = await source.metadata();
    if (format !== "jpeg") return { ok: false, message: UNREADABLE };
    // The plain centre crop: the browser already cut the photo to a square.
    const webp = await source.rotate().resize(PHOTO_EDGE, PHOTO_EDGE, { fit: "cover", position: "centre" }).webp({ quality: 82, effort: 4 }).toBuffer();
    if (webp.byteLength > MAX_STORED_BYTES) return { ok: false, message: "That photo could not be saved. Try another one." };
    return { ok: true, webp };
  } catch {
    return { ok: false, message: UNREADABLE };
  }
}

/** PostgREST sends and returns bytea as `\x` followed by hex. */
export const toByteaHex = (bytes: Uint8Array) => `\\x${Buffer.from(bytes).toString("hex")}`;
export function fromByteaHex(value: string): Buffer | null {
  return /^\\x(?:[0-9a-f]{2})+$/i.test(value) ? Buffer.from(value.slice(2), "hex") : null;
}
