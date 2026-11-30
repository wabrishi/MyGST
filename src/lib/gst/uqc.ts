/** Unit quantity codes the GST portal accepts in the HSN summary. */
export const GST_UQC = new Set(
  "BAG BAL BDL BKL BOU BOX BTL BUN CAN CBM CCM CMS CTN DOZ DRM GGK GMS GRS GYD KGS KLR KME LTR MLT MTR MTS NOS OTH PAC PCS PRS QTL ROL SET SQF SQM SQY TBS TGM THD TON TUB UGS UNT YDS".split(" "),
);

/** UQC for the HSN summary: services (SAC 99…) are "NA"; units the portal doesn't know become "OTH". */
export function uqcFor(hsnSac: string, unit: string) {
  if (hsnSac.startsWith("99")) return "NA";
  const u = unit.trim().toUpperCase();
  return GST_UQC.has(u) ? u : "OTH";
}
