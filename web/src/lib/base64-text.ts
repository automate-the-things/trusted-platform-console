/** The bytes of a base64 string, or null when it is not base64. */
function base64Bytes(b64: string): Uint8Array | null {
  try {
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

function decodeUtf8(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** The UTF-8 text of base64 bytes, or null when they are not valid UTF-8. No byte is replaced. */
export function base64ToUtf8(b64: string): string | null {
  const bytes = base64Bytes(b64);
  return bytes && decodeUtf8(bytes);
}

/**
 * The text at the start of a whole NV index, or null when it is not valid
 * UTF-8. The bytes after a text shorter than the index are the erased state
 * of the memory: 0xFF (never part of UTF-8) or 0x00, depending on the TPM.
 */
export function nvBase64ToUtf8(b64: string): string | null {
  const bytes = base64Bytes(b64);
  if (!bytes) return null;
  let end = bytes.length;
  while (end > 0 && bytes[end - 1] === 0xff) end--;
  while (end > 0 && bytes[end - 1] === 0x00) end--;
  return decodeUtf8(bytes.subarray(0, end));
}

/** Every byte as hex, in pairs, 16 bytes to a line. Input that is not base64 comes back as it is. */
export function base64ToHexDump(b64: string): string {
  const bytes = base64Bytes(b64);
  if (!bytes) return b64;
  let out = "";
  bytes.forEach((b, i) => {
    out += b.toString(16).padStart(2, "0");
    if ((i + 1) % 16 === 0) out += "\n";
    else if ((i + 1) % 2 === 0) out += " ";
  });
  return out.trim();
}
