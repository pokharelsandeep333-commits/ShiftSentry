import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { fromByteaHex, MAX_STORED_BYTES, MAX_UPLOAD_BYTES, normalizeProfilePhoto, PHOTO_EDGE, toByteaHex } from "./profile-photo";

const photo = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: { r: 120, g: 90, b: 200 } } });

/** The picture's colours as [r, g, b] at a point, given as a share of each edge. */
async function colourAt(image: Buffer, x: number, y: number) {
  const { data, info } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (Math.floor(y * info.height) * info.width + Math.floor(x * info.width)) * info.channels;
  return [data[at], data[at + 1], data[at + 2]];
}
const strongest = (colour: number[]) => ["red", "green", "blue"][colour.indexOf(Math.max(...colour))];

/** Solid blocks of colour side by side, saved as a JPEG. */
const blocks = (width: number, height: number, colours: string[]) => sharp({ create: { width: width * colours.length, height, channels: 3, background: "white" } })
  .composite(colours.map((background, index) => ({ input: { create: { width, height, channels: 3 as const, background } }, left: index * width, top: 0 })))
  .jpeg({ quality: 95 });

test("a JPEG of any size up to the limit becomes a 256px WebP square", async () => {
  const sources = await Promise.all([
    photo(512, 512).jpeg({ quality: 90 }).toBuffer(), // what the browser sends
    photo(512, 512).jpeg({ progressive: true }).toBuffer(),
    photo(90, 90).jpeg().toBuffer(),
    photo(800, 600).jpeg().toBuffer(),
    photo(2000, 2000).jpeg().toBuffer(),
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

test("only JPEG is taken, because the browser sends nothing else", async () => {
  const sources = await Promise.all([
    photo(300, 300).png().toBuffer(),
    photo(300, 300).webp().toBuffer(),
    photo(300, 300).gif().toBuffer(),
    photo(300, 300).avif().toBuffer(),
    photo(300, 300).tiff().toBuffer(),
  ]);
  for (const source of sources) {
    const result = await normalizeProfilePhoto(source);
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.message, /could not be read/);
  }
});

test("a wide picture is cut to its centre", async () => {
  const result = await normalizeProfilePhoto(await blocks(300, 300, ["#e00000", "#00a000", "#0000e0"]).toBuffer());
  assert.equal(result.ok, true);
  if (!result.ok) return;
  for (const x of [0.1, 0.5, 0.9]) assert.equal(strongest(await colourAt(result.webp, x, 0.5)), "green");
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
  // Red on the left and blue on the right, tagged "rotate 90": shown upright, red is on top.
  const sideways = await blocks(300, 300, ["#e00000", "#0000e0"]).withMetadata({ orientation: 6 }).toBuffer();
  const result = await normalizeProfilePhoto(sideways);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(strongest(await colourAt(result.webp, 0.5, 0.1)), "red");
  assert.equal(strongest(await colourAt(result.webp, 0.5, 0.9)), "blue");
});

test("what is not a photo is refused with a message, never thrown", async () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>');
  for (const [input, pattern] of [
    [new Uint8Array(), /Choose a photo/],
    [svg, /could not be read/],
    [Buffer.from("not an image at all"), /could not be read/],
    [Buffer.from("RIFF\0\0\0\0WEBPVP8 garbage"), /could not be read/],
    [Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), /could not be read/],
    [new Uint8Array(MAX_UPLOAD_BYTES + 1), /too large/],
  ] as const) {
    const result = await normalizeProfilePhoto(input);
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.message, pattern);
  }
});

test("a picture over the pixel limit is refused", async () => {
  const over = await photo(2001, 2000).jpeg().toBuffer();
  assert.ok(over.byteLength < MAX_UPLOAD_BYTES, "small enough to be sent");
  const result = await normalizeProfilePhoto(over);
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.message, /could not be read/);
});

test("photos are processed one at a time, and a long line is asked to try again", async () => {
  const source = await photo(512, 512).jpeg().toBuffer();
  // One being processed, ten in line, and one too many.
  const results = await Promise.all(Array.from({ length: 12 }, () => normalizeProfilePhoto(source)));
  assert.deepEqual(results.map((result) => result.ok), [...Array(11).fill(true), false]);
  const last = results[11];
  if (!last.ok) assert.match(last.message, /busy/);
  assert.equal((await normalizeProfilePhoto(source)).ok, true);
});

test("bytea hex round-trips, and anything else is not mistaken for an image", () => {
  const bytes = Buffer.from([0, 1, 254, 255]);
  assert.equal(toByteaHex(bytes), "\\x0001feff");
  assert.deepEqual(fromByteaHex(toByteaHex(bytes)), bytes);
  for (const value of ["", "\\x", "\\x0", "0001", "\\xzz"]) assert.equal(fromByteaHex(value), null);
});
