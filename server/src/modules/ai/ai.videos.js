const { ValidationError } = require("../../shared/errors");

const MAX_VIDEOS = 1;
const MAX_VIDEO_BYTES = 16 * 1024 * 1024;
const MAX_TOTAL_VIDEO_BYTES = 24 * 1024 * 1024;
const MAX_FILENAME_LENGTH = 120;
const MAX_VIDEO_DURATION_SECONDS = 180;
const MAX_SAMPLED_FRAMES = 8;
const MIME_TYPES = Object.freeze({
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
});

function invalid(message) {
  return new ValidationError({ videos: [message] });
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

function validSignature(mediaType, bytes) {
  if (mediaType === "video/webm") {
    return bytes.length >= 4 && hasSignature(bytes, [0x1a, 0x45, 0xdf, 0xa3]);
  }
  if (mediaType === "video/mp4" || mediaType === "video/quicktime") {
    return bytes.length >= 8 && bytes.subarray(4, 8).toString("ascii") === "ftyp";
  }
  return false;
}

function parseDataUrl(value) {
  if (typeof value !== "string") throw invalid("Each video must use a Base64 data URL.");
  const match = /^data:(video\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/]*={0,2})$/.exec(value);
  if (!match) throw invalid("Each video must use a valid Base64 data URL.");
  const mediaType = match[1].toLowerCase();
  if (!MIME_TYPES[mediaType]) {
    throw invalid("Videos must be MP4, WebM, or QuickTime.");
  }
  const encoded = match[2];
  if (!encoded || encoded.length % 4 !== 0 || encoded.length > Math.ceil(MAX_VIDEO_BYTES / 3) * 4) {
    throw invalid(`Each video must be no larger than ${MAX_VIDEO_BYTES / 1024 / 1024} MiB.`);
  }
  const bytes = Buffer.from(encoded, "base64");
  if (!bytes.length || bytes.toString("base64") !== encoded) {
    throw invalid("A video contains malformed Base64 data.");
  }
  if (bytes.length > MAX_VIDEO_BYTES) {
    throw invalid(`Each video must be no larger than ${MAX_VIDEO_BYTES / 1024 / 1024} MiB.`);
  }
  if (!validSignature(mediaType, bytes)) {
    throw invalid("A video's declared type does not match valid video bytes.");
  }
  return { mediaType, size: bytes.length };
}

function validateVideos(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_VIDEOS) {
    throw invalid(`Attach no more than ${MAX_VIDEOS} video per message.`);
  }
  let totalSize = 0;
  return value.map((video, index) => {
    if (!video || typeof video !== "object" || Array.isArray(video) ||
        Object.keys(video).some((key) => !["name", "dataUrl", "durationSeconds"].includes(key))) {
      throw invalid("Each video must contain a filename, Base64 data URL, and optional duration.");
    }
    if (!validFilename(video.name)) {
      throw invalid(`Video filenames are required and limited to ${MAX_FILENAME_LENGTH} safe characters.`);
    }
    const parsed = parseDataUrl(video.dataUrl);
    const duration = Number(video.durationSeconds);
    if (duration > MAX_VIDEO_DURATION_SECONDS) {
      throw invalid(`Videos must be no longer than ${MAX_VIDEO_DURATION_SECONDS} seconds.`);
    }
    totalSize += parsed.size;
    if (totalSize > MAX_TOTAL_VIDEO_BYTES) {
      throw invalid(`Videos must total no more than ${MAX_TOTAL_VIDEO_BYTES / 1024 / 1024} MiB.`);
    }
    return {
      name: video.name.trim(),
      dataUrl: video.dataUrl,
      mediaType: parsed.mediaType,
      size: parsed.size,
      durationSeconds: Number.isFinite(duration) ? duration : null,
      position: index + 1,
    };
  });
}

function videoMetadata(videos) {
  const items = (Array.isArray(videos) ? videos : []).map(({ name, mediaType, size, durationSeconds, position }) => ({
    name, mediaType, size, durationSeconds, position,
    sampledFrames: MAX_SAMPLED_FRAMES,
    processingMode: "frame-sampling",
  }));
  return items.length ? { videoCount: items.length, videos: items } : null;
}

module.exports = {
  MAX_VIDEOS,
  MAX_VIDEO_BYTES,
  MAX_TOTAL_VIDEO_BYTES,
  MAX_VIDEO_DURATION_SECONDS,
  MAX_SAMPLED_FRAMES,
  MIME_TYPES,
  parseDataUrl,
  validateVideos,
  validFilename,
  validSignature,
  videoMetadata,
};
