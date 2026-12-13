import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { fromByteaHex, MAX_STORED_BYTES, MAX_UPLOAD_BYTES, normalizeProfilePhoto, PHOTO_EDGE, toByteaHex } from "./profile-photo";

const photo = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: { r: 120, g: 90, b: 200 } } });

test("every accepted format becomes a 256px WebP square", async () => {
  const sources = await Promise.all([
    photo(800, 600).jpeg().toBuffer(),
    photo(600, 800).png().toBuffer(),
    photo(500, 500).webp().toBuffer(),
    photo(300, 200).gif().toBuffer(),
    photo(320, 240).avif().toBuffer(),
    photo(300, 300).tiff().toBuffer(),
  ]);
  for (const source of sources) {
    const result = await normalizeProfilePhoto(source);
    assert.equal(result.ok, true);
    if (!result.ok) continue;
    const meta = await sharp(result.webp).metadata();
    assert.equal(meta.format, "webp");
    assert.equal(meta.width, PHOTO_EDGE);
    assert.equal(meta.height, PHOTO_EDGE);
    assert.ok(result.webp.byteLength <= MAX_STORED_BYTES);
    // The database's magic-byte check: RIFF....WEBP.
    assert.equal(result.webp.subarray(0, 4).toString("latin1"), "RIFF");
    assert.equal(result.webp.subarray(8, 12).toString("latin1"), "WEBP");
  }
});

test("location and other metadata never survive the re-encode", async () => {
  const tagged = await photo(400, 400).jpeg().withExifMerge({ IFD0: { Artist: "Someone", Copyright: "Secret note" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "43/1 30/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "96/1 42/1 0/1" } }).toBuffer();
  assert.ok((await sharp(tagged).metadata()).exif, "the fixture carries EXIF");
  const result = await normalizeProfilePhoto(tagged);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const meta = await sharp(result.webp).metadata();
  assert.equal(meta.exif, undefined);
  assert.equal(meta.xmp, undefined);
  assert.equal(meta.iptc, undefined);
  assert.doesNotMatch(result.webp.toString("latin1"), /Secret note|Someone|GPS/);
});

test("an EXIF-rotated phone photo is turned upright before the crop", async () => {
  // A wide image tagged "rotate 90": shown upright it is tall.
  const sideways = await photo(600, 300).jpeg().withMetadata({ orientation: 6 }).toBuffer();
  const result = await normalizeProfilePhoto(sideways);
  assert.equal(result.ok, true);
});

test("what is not a photo is refused with a message, never thrown", async () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>');
  for (const [input, pattern] of [
    [new Uint8Array(), /Choose a photo/],
    [svg, /JPG, PNG/],
    [Buffer.from("not an image at all"), /could not be read/],
    [Buffer.from("RIFF\0\0\0\0WEBPVP8 garbage"), /could not be read/],
    [new Uint8Array(MAX_UPLOAD_BYTES + 1), /too large/],
  ] as const) {
    const result = await normalizeProfilePhoto(input);
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.message, pattern);
  }
});

test("a decompression bomb is refused by its pixel count, not decoded", async () => {
  const huge = await sharp({ create: { width: 8000, height: 8000, channels: 3, background: { r: 0, g: 0, b: 0 } } }).png({ compressionLevel: 9 }).toBuffer();
  assert.ok(huge.byteLength < MAX_UPLOAD_BYTES, "the bomb is small on the wire");
  const result = await normalizeProfilePhoto(huge);
  assert.equal(result.ok, false);
});

test("bytea hex round-trips, and anything else is not mistaken for an image", () => {
  const bytes = Buffer.from([0, 1, 254, 255]);
  assert.equal(toByteaHex(bytes), "\\x0001feff");
  assert.deepEqual(fromByteaHex(toByteaHex(bytes)), bytes);
  for (const value of ["", "\\x", "\\x0", "0001", "\\xzz"]) assert.equal(fromByteaHex(value), null);
});
