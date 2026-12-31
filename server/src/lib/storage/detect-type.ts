/** An uploaded image's or PDF's real type from its leading bytes; "" when it's none of those. */
export async function detectType(file: File): Promise<string> {
  const head = Buffer.from(await file.slice(0, 12).arrayBuffer());
  if (head.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (head.toString("latin1", 0, 4) === "RIFF" && head.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  if (head.toString("latin1", 0, 5) === "%PDF-") return "application/pdf";
  return "";
}
