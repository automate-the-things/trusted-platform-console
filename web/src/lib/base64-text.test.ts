import { describe, expect, it } from "vitest";
import { base64ToHexDump, base64ToUtf8, nvBase64ToUtf8 } from "./base64-text";

describe("base64ToUtf8", () => {
  it.each([
    ["w6k=", "é"],
    ["5ryi5a2X", "漢字"],
    ["4oKs", "€"],
    ["8J+YgA==", "😀"],
    ["", ""],
  ])("decodes %s", (b64, text) => {
    expect(base64ToUtf8(b64)).toBe(text);
  });

  it("keeps a byte order mark", () => {
    expect(base64ToUtf8("77u/YQ==")).toBe("\ufeffa");
  });

  it("returns null for bytes that are not UTF-8, and for input that is not base64", () => {
    expect(base64ToUtf8(btoa("caf\u00e9"))).toBeNull();
    expect(base64ToUtf8("%%%")).toBeNull();
  });
});

describe("nvBase64ToUtf8", () => {
  const nv = (text: string, filler: number[]) =>
    btoa(String.fromCharCode(...new TextEncoder().encode(text), ...filler));

  it("leaves out the filler after a text shorter than the index", () => {
    expect(nvBase64ToUtf8(nv("漢字", [0xff, 0xff, 0xff]))).toBe("漢字");
    expect(nvBase64ToUtf8(nv("漢字", [0, 0, 0]))).toBe("漢字");
    expect(nvBase64ToUtf8(nv("漢字", []))).toBe("漢字");
    expect(nvBase64ToUtf8(nv("", [0xff, 0xff]))).toBe("");
  });

  it("returns null when the bytes before the filler are not UTF-8", () => {
    expect(nvBase64ToUtf8(btoa("caf\u00e9\u0000\u0000"))).toBeNull();
    expect(nvBase64ToUtf8(btoa("a\u00ff\u00ffb"))).toBeNull();
  });
});

describe("base64ToHexDump", () => {
  it("shows every byte, 16 to a line", () => {
    expect(base64ToHexDump(btoa("caf\u00e9"))).toBe("6361 66e9");
    expect(base64ToHexDump(btoa("\u0000".repeat(17)))).toBe(`${Array(8).fill("0000").join(" ")}\n00`);
  });
});
