const startsWith = (data: Buffer, text: string, at = 0) =>
  data.subarray(at, at + text.length).toString("latin1") === text;

/** Identifies an image from its contents. The name and the browser's claim can't be trusted. */
export function imageType(data: Buffer): string | null {
  if (startsWith(data, "\x89PNG\r\n\x1a\n")) return "image/png";
  if (startsWith(data, "\xff\xd8\xff")) return "image/jpeg";
  if (startsWith(data, "GIF87a") || startsWith(data, "GIF89a")) return "image/gif";
  if (startsWith(data, "RIFF") && startsWith(data, "WEBP", 8)) return "image/webp";
  return null;
}
