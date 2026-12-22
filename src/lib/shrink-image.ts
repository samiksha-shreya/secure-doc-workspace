import { MAX_FILE_BYTES } from "./upload-limits";

const MAX_EDGE = 2000;

/** Phone photos are often larger than the upload limit, so big images are resized first. */
export async function shrinkImage(file: File): Promise<File> {
  if (file.type === "image/gif") return file; // Resizing would drop the animation.
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file; // The server explains unsupported formats.
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= MAX_FILE_BYTES) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.85));
  return blob ? new File([blob], file.name.replace(/\.\w+$/, ".webp"), { type: blob.type }) : file;
}
