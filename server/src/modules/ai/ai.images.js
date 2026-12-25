const { ValidationError } = require("../../shared/errors");

const MAX_IMAGES = 4;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_IMAGE_BYTES = 6 * 1024 * 1024;
const MAX_FILENAME_LENGTH = 120;
const AI_JSON_LIMIT = "9mb";
const MIME_TYPES = Object.freeze({
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
});

function invalid(message) {
  return new ValidationError({ images: [message] });
}

function validFilename(value) {
  if (typeof value !== "string") return false;
  const name = value.trim();
  if (!name || name.length > MAX_FILENAME_LENGTH || /[\\/]/.test(name)) return false;
  return !Array.from(name).some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });
}

function hasSignature(bytes, values, offset = 0) {
  return values.every((value, index) => bytes[offset + index] === value);
}

function skipGifSubBlocks(bytes, start) {
  let offset = start;
  while (offset < bytes.length) {
    const size = bytes[offset];
    offset += 1;
    if (size === 0) return offset;
    if (offset + size > bytes.length) return -1;
    offset += size;
  }
  return -1;
}

function isSingleFrameGif(bytes) {
  if (bytes.length < 14) return false;
  const header = bytes.subarray(0, 6).toString("ascii");
  if (!['GIF87a', 'GIF89a'].includes(header)) return false;
  let offset = 13;
  const globalTable = Boolean(bytes[10] & 0x80);
  if (globalTable) offset += 3 * (2 ** ((bytes[10] & 0x07) + 1));
  let frames = 0;
  while (offset < bytes.length) {
    const marker = bytes[offset];
    if (marker === 0x3b) return frames === 1;
    if (marker === 0x21) {
      if (offset + 2 >= bytes.length) return false;
      offset = skipGifSubBlocks(bytes, offset + 2);
      if (offset < 0) return false;
      continue;
    }
    if (marker !== 0x2c || offset + 10 > bytes.length) return false;
    frames += 1;
    if (frames > 1) return false;
    const packed = bytes[offset + 9];
    offset += 10;
    if (packed & 0x80) offset += 3 * (2 ** ((packed & 0x07) + 1));
    if (offset >= bytes.length) return false;
    offset += 1;
    offset = skipGifSubBlocks(bytes, offset);
    if (offset < 0) return false;
  }
  return false;
}

function validSignature(mediaType, bytes) {
  if (mediaType === "image/jpeg") {
    return bytes.length >= 4 && hasSignature(bytes, [0xff, 0xd8, 0xff]);
  }
  if (mediaType === "image/png") {
    return bytes.length >= 24 && hasSignature(bytes, [0x89, 0x50, 0x4e, 0x47,
      0x0d, 0x0a, 0x1a, 0x0a]) && bytes.subarray(12, 16).toString("ascii") === "IHDR";
  }
  if (mediaType === "image/webp") {
    return bytes.length >= 16 && bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
      bytes.subarray(8, 12).toString("ascii") === "WEBP";
  }
  return mediaType === "image/gif" && isSingleFrameGif(bytes);
}

function parseDataUrl(value) {
  if (typeof value !== "string") throw invalid("Each image must use a Base64 data URL.");
  const match = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/]*={0,2})$/.exec(value);
  if (!match) throw invalid("Each image must use a valid Base64 data URL.");
  const mediaType = match[1].toLowerCase();
  if (!MIME_TYPES[mediaType]) {
    throw invalid("Images must be JPEG, PNG, WEBP, or a non-animated GIF.");
  }
  const encoded = match[2];
  if (!encoded || encoded.length % 4 !== 0 ||
      encoded.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4) {
    throw invalid(`Each image must be no larger than ${MAX_IMAGE_BYTES / 1024 / 1024} MiB.`);
  }
  const bytes = Buffer.from(encoded, "base64");
  if (!bytes.length || bytes.toString("base64") !== encoded) {
    throw invalid("An image contains malformed Base64 data.");
  }
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw invalid(`Each image must be no larger than ${MAX_IMAGE_BYTES / 1024 / 1024} MiB.`);
  }
  if (!validSignature(mediaType, bytes)) {
    throw invalid("An image's declared type does not match valid image bytes.");
  }
  return { mediaType, size: bytes.length };
}

function validateImages(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_IMAGES) {
    throw invalid(`Attach no more than ${MAX_IMAGES} images per message.`);
  }
  let totalSize = 0;
  return value.map((image, index) => {
    if (!image || typeof image !== "object" || Array.isArray(image) ||
        Object.keys(image).some((key) => !["name", "dataUrl"].includes(key))) {
      throw invalid("Each image must contain only a filename and Base64 data URL.");
    }
    if (!validFilename(image.name)) {
      throw invalid(`Image filenames are required and limited to ${MAX_FILENAME_LENGTH} safe characters.`);
    }
    const parsed = parseDataUrl(image.dataUrl);
    totalSize += parsed.size;
    if (totalSize > MAX_TOTAL_IMAGE_BYTES) {
      throw invalid(`Images must total no more than ${MAX_TOTAL_IMAGE_BYTES / 1024 / 1024} MiB.`);
    }
    return {
      name: image.name.trim(),
      dataUrl: image.dataUrl,
      mediaType: parsed.mediaType,
      size: parsed.size,
      position: index + 1,
    };
  });
}

function imageMetadata(images) {
  const items = (Array.isArray(images) ? images : []).map(({ name, mediaType, size, position }) => ({
    name, mediaType, size, position,
  }));
  return items.length ? { imageCount: items.length, images: items } : null;
}

module.exports = {
  AI_JSON_LIMIT,
  MAX_IMAGES,
  MAX_IMAGE_BYTES,
  MAX_TOTAL_IMAGE_BYTES,
  MIME_TYPES,
  imageMetadata,
  isSingleFrameGif,
  parseDataUrl,
  validateImages,
  validSignature,
};
