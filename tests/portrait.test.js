import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareWebp } from '../worker/portrait.js';

// Real 2×2 lossy WebP encodes, with opaque RGB and transparent RGBA pixels respectively.
const opaque = Buffer.from('UklGRjwAAABXRUJQVlA4IDAAAADwAQCdASoCAAIAAQAcJZgCdLoAAwkG/ewA/viVYBfehj/5BjyU9DW33/cGZ9XX+AA=', 'base64');
const transparent = Buffer.from('UklGRl4AAABXRUJQVlA4WAoAAAAQAAAAAQAAAQAAQUxQSAUAAAAAAGS+/wBWUDggMgAAAPABAJ0BKgIAAgABABwlmAJ0ugADCPHOYAD++G97+VH7tX/+QY8lPQ1t9/3BmfV1/gAA', 'base64');

function upload(body, headers = {}) {
  return new Request('https://example.test/photo', {
    method: 'PUT', headers: { 'Content-Type': 'image/webp', ...headers }, body, duplex: 'half',
  });
}

function chunk(tag, payload) {
  const bytes = Buffer.alloc(8 + payload.length + (payload.length % 2));
  bytes.write(tag);
  bytes.writeUInt32LE(payload.length, 4);
  bytes.set(payload, 8);
  return bytes;
}

function riff(...chunks) {
  const bytes = Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBP'), ...chunks]);
  bytes.writeUInt32LE(bytes.length - 8, 4);
  return bytes;
}

test('keeps valid opaque and transparent lossy WebP bytes', async () => {
  for (const image of [opaque, transparent]) {
    assert.deepEqual(await prepareWebp(upload(image)), new Uint8Array(image));
  }
});

test('drops ICC, Exif, and XMP data and clears their flags while retaining alpha', async () => {
  const extendedHeader = Buffer.from(transparent.subarray(12, 30));
  extendedHeader[8] |= 0x2c;
  const withMetadata = riff(
    extendedHeader, chunk('ICCP', Buffer.from('profile')), transparent.subarray(30),
    chunk('EXIF', Buffer.from('camera and location')), chunk('XMP ', Buffer.from('author and dates')),
  );
  assert.deepEqual(await prepareWebp(upload(withMetadata)), new Uint8Array(transparent));
});

test('rejects an unsupported upload MIME type even if the data is valid WebP', async () => {
  await assert.rejects(prepareWebp(upload(opaque, { 'Content-Type': 'image/jpeg' })), { status: 415 });
});

test('rejects a declared size above 4 MiB', async () => {
  await assert.rejects(prepareWebp(upload(opaque, { 'Content-Length': String(4 * 1024 * 1024 + 1) })), { status: 413 });
});

test('rejects an oversized stream that claims a smaller size', async () => {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(4 * 1024 * 1024));
      controller.enqueue(new Uint8Array(1));
      controller.close();
    },
  });
  await assert.rejects(prepareWebp(upload(stream, { 'Content-Length': '100' })), { status: 413 });
});

test('rejects empty, truncated, wrong-length, and disguised files', async () => {
  for (const image of [null, opaque.subarray(0, 30), Buffer.concat([opaque, Buffer.of(0)]), Buffer.from('<svg>image</svg>')]) {
    await assert.rejects(prepareWebp(upload(image)), { status: 400 });
  }
  await assert.rejects(prepareWebp(upload(opaque, { 'Content-Length': '4' })), { status: 400 });
});

test('rejects zero, oversized, or conflicting dimensions', async () => {
  for (const width of [0, 1201]) {
    const image = Buffer.from(opaque);
    image.writeUInt16LE(width, 26);
    await assert.rejects(prepareWebp(upload(image)), { status: 400 });
  }
  const image = Buffer.from(transparent);
  image[24] = 2;
  await assert.rejects(prepareWebp(upload(image)), { status: 400 });
});

test('rejects forged VP8 headers and out-of-bounds control partitions', async () => {
  const badSignature = Buffer.from(opaque);
  badSignature[23] = 0;
  const badPartition = Buffer.from(opaque);
  badPartition[22] = 255;
  for (const image of [badSignature, badPartition]) {
    await assert.rejects(prepareWebp(upload(image)), { status: 400 });
  }
});

test('rejects animated, duplicate-image, and unknown chunks', async () => {
  const vp8 = opaque.subarray(12);
  const animated = Buffer.from(transparent);
  animated[20] |= 0x02;
  for (const image of [animated, riff(vp8, chunk('ANIM', Buffer.alloc(6))), riff(vp8, vp8), riff(vp8, chunk('JUNK', Buffer.from('extra')))]) {
    await assert.rejects(prepareWebp(upload(image)), { status: 400 });
  }
});
