const MAX_BYTES = 4 * 1024 * 1024;
const MAX_DIMENSION = 1200;
const ALPHA_FLAG = 0x10;
const metadataFlags = new Map([['ICCP', 0x20], ['EXIF', 0x08], ['XMP ', 0x04]]);
const METADATA_FLAGS = 0x2c;

const error = (status, message) => Object.assign(new Error(message), { status });
const invalid = () => error(400, 'The upload must be a valid still WebP image up to 1200 pixels per side.');
const tooLarge = () => error(413, 'Choose a photo of 4 MiB or less.');
const tagAt = (bytes, offset) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
const uint24 = (bytes, offset) => bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
const validDimension = (value) => value >= 1 && value <= MAX_DIMENSION;

async function readUpload(request) {
  const length = request.headers.get('content-length');
  if (length !== null && !/^\d+$/.test(length)) throw invalid();
  if (Number(length) > MAX_BYTES) throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw invalid();
  let bytes = new Uint8Array(0);
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const size = total + value.byteLength;
      if (size > MAX_BYTES) {
        void reader.cancel().catch(() => {});
        throw tooLarge();
      }
      if (size > bytes.length) {
        const buffer = new Uint8Array(Math.min(MAX_BYTES, Math.max(size, bytes.length * 2)));
        buffer.set(bytes);
        bytes = buffer;
      }
      bytes.set(value, total);
      total = size;
    }
  } catch (failure) {
    if (failure?.status === 413) throw failure;
    throw invalid();
  } finally {
    reader.releaseLock();
  }
  if (length !== null && total !== Number(length)) throw invalid();
  return bytes.subarray(0, total);
}

// The browser canvas emits a single lossy VP8 frame, with VP8X and ALPH when needed.
// Validate the container and frame headers without decoding the compressed pixels.
export async function prepareWebp(request) {
  const mime = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (mime !== 'image/webp') throw error(415, 'The photo must be uploaded as WebP.');
  const bytes = await readUpload(request);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12 || tagAt(bytes, 0) !== 'RIFF' || tagAt(bytes, 8) !== 'WEBP'
    || view.getUint32(4, true) + 8 !== bytes.length) throw invalid();

  let extended, alpha, frame;
  let flags = 0, metadata = 0, canvasWidth = 0, canvasHeight = 0;
  for (let offset = 12; offset < bytes.length;) {
    if (offset + 8 > bytes.length) throw invalid();
    const tag = tagAt(bytes, offset);
    const size = view.getUint32(offset + 4, true);
    const start = offset + 8;
    const end = start + size;
    const next = end + (size % 2);
    if (next > bytes.length || (next !== end && bytes[end] !== 0)) throw invalid();
    const chunk = bytes.subarray(offset, next);

    if (tag === 'VP8X') {
      // The animation and reserved flags are outside this static format.
      if (offset !== 12 || size !== 10 || (view.getUint32(start, true) & ~(METADATA_FLAGS | ALPHA_FLAG))) throw invalid();
      flags = bytes[start];
      canvasWidth = uint24(bytes, start + 4) + 1;
      canvasHeight = uint24(bytes, start + 7) + 1;
      if (!validDimension(canvasWidth) || !validDimension(canvasHeight)) throw invalid();
      extended = chunk;
    } else if (tag === 'ALPH') {
      if (!(flags & ALPHA_FLAG) || alpha || frame || size < 2) throw invalid();
      const header = bytes[start];
      const compression = header & 3;
      if ((header & 0xe0) || compression > 1 || (compression === 0 && size !== 1 + canvasWidth * canvasHeight)) throw invalid();
      alpha = chunk;
    } else if (tag === 'VP8 ') {
      if (frame || size <= 10 || uint24(bytes, start + 3) !== 0x2a019d) throw invalid();
      const frameTag = uint24(bytes, start);
      const firstPartitionSize = frameTag >>> 5;
      if ((frameTag & 1) || ((frameTag >>> 1) & 7) > 3 || !(frameTag & 0x10)
        || !firstPartitionSize || firstPartitionSize >= size - 10) throw invalid();
      // Reject nonzero VP8 scaling bits together with out-of-range dimensions.
      const width = view.getUint16(start + 6, true);
      const height = view.getUint16(start + 8, true);
      if (!validDimension(width) || !validDimension(height)
        || (extended && (width !== canvasWidth || height !== canvasHeight))) throw invalid();
      frame = chunk;
    } else {
      const flag = metadataFlags.get(tag);
      if (!flag || !(flags & flag) || (metadata & flag) || (tag === 'ICCP' && (alpha || frame))) throw invalid();
      metadata |= flag;
    }
    offset = next;
  }
  if (!frame || Boolean(flags & ALPHA_FLAG) !== Boolean(alpha) || (flags & METADATA_FLAGS) !== metadata) throw invalid();
  if (!metadata) return bytes;

  const result = new Uint8Array(12 + extended.length + (alpha?.length ?? 0) + frame.length);
  result.set(bytes.subarray(0, 12));
  result.set(extended, 12);
  result[20] &= ~METADATA_FLAGS;
  if (alpha) result.set(alpha, 12 + extended.length);
  result.set(frame, result.length - frame.length);
  new DataView(result.buffer).setUint32(4, result.length - 8, true);
  return result;
}
