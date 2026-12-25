export const AI_MAX_VIDEOS = 1;
export const AI_MAX_VIDEO_BYTES = 16 * 1024 * 1024;
export const AI_MAX_TOTAL_VIDEO_BYTES = 24 * 1024 * 1024;
export const AI_VIDEO_TYPES = Object.freeze([
  "video/mp4", "video/webm", "video/quicktime",
]);

export function validateAiVideoFiles(existing, selected) {
  const current = Array.isArray(existing) ? existing : [];
  const files = Array.from(selected || []);
  if (current.length + files.length > AI_MAX_VIDEOS) {
    return `Attach no more than ${AI_MAX_VIDEOS} video per message.`;
  }
  for (const file of files) {
    if (!AI_VIDEO_TYPES.includes(file?.type)) {
      return "Videos must be MP4, WebM, or QuickTime.";
    }
    if (!Number.isSafeInteger(file.size) || file.size <= 0) {
      return "Empty videos cannot be attached.";
    }
    if (file.size > AI_MAX_VIDEO_BYTES) {
      return `Each video must be no larger than ${AI_MAX_VIDEO_BYTES / 1024 / 1024} MiB.`;
    }
  }
  const total = [...current, ...files].reduce((sum, file) => sum + file.size, 0);
  return total > AI_MAX_TOTAL_VIDEO_BYTES
    ? `Videos must total no more than ${AI_MAX_TOTAL_VIDEO_BYTES / 1024 / 1024} MiB.`
    : "";
}

export function readAiVideo(file, Reader = FileReader) {
  return new Promise((resolve, reject) => {
    const reader = new Reader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.onload = () => typeof reader.result === "string"
      ? resolve(reader.result)
      : reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

export async function serializeAiVideos(attachments, Reader = FileReader) {
  return Promise.all((attachments || []).map(async ({ file, durationSeconds }) => ({
    name: file.name,
    dataUrl: await readAiVideo(file, Reader),
    durationSeconds: Number.isFinite(Number(durationSeconds)) ? Number(durationSeconds) : null,
  })));
}

export function messageVideoDescriptors(message) {
  if (Array.isArray(message?.localVideos) && message.localVideos.length) {
    return message.localVideos;
  }
  return Array.isArray(message?.metadata?.videos) ? message.metadata.videos : [];
}
