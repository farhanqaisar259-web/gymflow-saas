export const AI_MAX_IMAGES = 4;
export const AI_MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const AI_MAX_TOTAL_IMAGE_BYTES = 6 * 1024 * 1024;
export const AI_IMAGE_TYPES = Object.freeze([
  "image/jpeg", "image/png", "image/webp", "image/gif",
]);

export function validateAiImageFiles(existing, selected) {
  const current = Array.isArray(existing) ? existing : [];
  const files = Array.from(selected || []);
  if (current.length + files.length > AI_MAX_IMAGES) {
    return `Attach no more than ${AI_MAX_IMAGES} images per message.`;
  }
  for (const file of files) {
    if (!AI_IMAGE_TYPES.includes(file?.type)) {
      return "Images must be JPEG, PNG, WEBP, or a non-animated GIF.";
    }
    if (!Number.isSafeInteger(file.size) || file.size <= 0) {
      return "Empty images cannot be attached.";
    }
    if (file.size > AI_MAX_IMAGE_BYTES) {
      return `Each image must be no larger than ${AI_MAX_IMAGE_BYTES / 1024 / 1024} MiB.`;
    }
  }
  const total = [...current, ...files].reduce((sum, file) => sum + file.size, 0);
  return total > AI_MAX_TOTAL_IMAGE_BYTES
    ? `Images must total no more than ${AI_MAX_TOTAL_IMAGE_BYTES / 1024 / 1024} MiB.`
    : "";
}

export function readAiImage(file, Reader = FileReader) {
  return new Promise((resolve, reject) => {
    const reader = new Reader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.onload = () => typeof reader.result === "string"
      ? resolve(reader.result)
      : reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

export async function serializeAiImages(attachments, Reader = FileReader) {
  return Promise.all((attachments || []).map(async ({ file }) => ({
    name: file.name,
    dataUrl: await readAiImage(file, Reader),
  })));
}

export function messageImageDescriptors(message) {
  if (Array.isArray(message?.localImages) && message.localImages.length) {
    return message.localImages;
  }
  return Array.isArray(message?.metadata?.images) ? message.metadata.images : [];
}
