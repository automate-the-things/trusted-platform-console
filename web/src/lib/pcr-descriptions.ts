/**
 * What each PCR of a TPM measures, in the words every TPM page uses.
 *
 * PCR 8 names both of its uses: GRUB measures its commands and the kernel
 * command line into it.
 */
export const PCR_DESCRIPTIONS: Record<number, string> = {
  0: "BIOS/UEFI code",
  1: "BIOS/UEFI configuration",
  2: "Option ROM code",
  3: "Option ROM configuration",
  4: "Master Boot Record",
  5: "MBR/GPT configuration",
  6: "State transitions / wake events",
  7: "Secure Boot policy",
  8: "GRUB bootloader / kernel cmdline",
  9: "Kernel + initrd",
  10: "IMA measurements",
  11: "BitLocker / VSM",
  12: "Boot manager",
  13: "Authority for verifier",
  14: "MOK (Machine Owner Keys)",
  15: "OS-supplied measurements",
  16: "Application support (debug)",
  17: "DRTM - DCE/ACM",
  18: "DRTM - MLE",
  19: "DRTM - OS/MLE",
  20: "DRTM - platform specific",
  21: "DRTM - platform specific",
  22: "DRTM - platform specific",
  23: "Platform PCR (golden measurements)",
};
