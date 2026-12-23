export const maxVideoBytes = 20 * 1024 * 1024;
export const reelBucket = "mission-reels";
export function validVideoKey(key: unknown): key is string {
  return typeof key === "string" && /^[a-f0-9-]{36}\.(mp4|webm)$/.test(key);
}
export function videoFormat(bytes: Uint8Array, mime: string) {
  if (bytes.length < 12) return null;
  if (mime === "video/mp4" && String.fromCharCode(...bytes.slice(4,8)) === "ftyp") return "mp4";
  if (mime === "video/webm" && [26,69,223,163].every((v,i)=>bytes[i]===v)) return "webm";
  return null;
}
