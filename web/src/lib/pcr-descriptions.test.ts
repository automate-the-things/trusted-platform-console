import { describe, expect, it } from "vitest";

import { PCR_DESCRIPTIONS } from "./pcr-descriptions";

// #13: the PCR, quote, seal and event log pages describe a PCR from this one
// table, so a PCR means the same thing on each of them.

describe("PCR_DESCRIPTIONS", () => {
  it("describes each of the 24 PCRs", () => {
    expect(Object.keys(PCR_DESCRIPTIONS).map(Number)).toEqual(Array.from({ length: 24 }, (_, i) => i));
    for (const description of Object.values(PCR_DESCRIPTIONS)) expect(description).not.toBe("");
  });

  it.each([
    [0, "BIOS/UEFI code"],
    [7, "Secure Boot policy"],
    // GRUB measures its commands and the kernel command line into PCR 8.
    [8, "GRUB bootloader / kernel cmdline"],
    [9, "Kernel + initrd"],
    [11, "BitLocker / VSM"],
    [12, "Boot manager"],
    [13, "Authority for verifier"],
    [15, "OS-supplied measurements"],
    [23, "Platform PCR (golden measurements)"],
  ])("describes PCR %i as %s", (index, description) => {
    expect(PCR_DESCRIPTIONS[index]).toBe(description);
  });
});
