import { describe, expect, it } from "vitest";
import { einOk, gstType, gstinCheck, ifscShapeOk, normName, panOk, routingCheck, sameName, w9Type } from "@/lib/checks/formats";
import { codesForState } from "@/lib/data/gst-states";
import { SAMPLES } from "@/lib/data/samples";

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

describe("GSTIN: right shape and check digit", () => {
  const mustPass = ["29AAKCK4821M1Z0", "37AAECC6142P1Z9", "27AADCS9154R1ZH"];

  it.each(mustPass)("%s passes", (g) => expect(gstinCheck(g)).toBe("ok"));

  it.each(mustPass)("%s fails with any other last character", (g) => {
    for (const c of CHARS) if (c !== g[14]) expect(gstinCheck(g.slice(0, 14) + c)).toBe("bad_check_digit");
  });

  it("every sample GSTIN passes", () => {
    for (const v of SAMPLES) if (v.gstin) expect(gstinCheck(v.gstin), v.key).toBe("ok");
  });

  it("wrong shapes fail", () => {
    expect(gstinCheck("29AAKCK4821M1Z")).toBe("bad_shape"); // too short
    expect(gstinCheck("29AAKCK4821M1X0")).toBe("bad_shape"); // 14th character must be Z
    expect(gstinCheck("2AAAKCK4821M1Z0")).toBe("bad_shape");
  });

  it("ignores spaces the reader may add", () => expect(gstinCheck("29 AAKCK4821M 1Z0")).toBe("ok"));
});

describe("PAN, EIN and IFSC formats", () => {
  it("PAN is five letters, four digits, one letter", () => {
    expect(panOk("AAECC6142P")).toBe(true);
    expect(panOk("AAEC6142PP")).toBe(false);
    expect(panOk("AAECC61420")).toBe(false);
  });
  it("EIN is two digits, a dash, seven digits", () => {
    expect(einOk("84-6201953")).toBe(true);
    expect(einOk("846201953")).toBe(false);
    expect(einOk("846-201953")).toBe(false);
  });
  it("IFSC is four letters, a zero, six characters", () => {
    expect(ifscShapeOk("ZZDU0004106")).toBe(true);
    expect(ifscShapeOk("ZZDU1004106")).toBe(false);
    expect(ifscShapeOk("ZZD0004106")).toBe(false);
  });
});

describe("US routing number check digit", () => {
  it("990000013 passes", () => expect(routingCheck("990000013")).toBe("ok"));
  it("990000014 fails", () => expect(routingCheck("990000014")).toBe("bad_check_digit"));
  it("eight digits is the wrong shape", () => expect(routingCheck("99000001")).toBe("bad_shape"));
});

describe("names: lower case, no punctuation, short forms written out, then equal", () => {
  it("expands Pvt, Ltd, Inc, Corp, Co and L.L.C.", () => {
    expect(sameName("Coromandel Tiles Pvt. Ltd.", "COROMANDEL TILES PRIVATE LIMITED")).toBe(true);
    expect(sameName("Harbor Lane Studio L.L.C.", "Harbor Lane Studio LLC")).toBe(true);
    expect(sameName("Harbor Lane Studio LLC", "Harbor Lane Studio Limited Liability Company")).toBe(true);
    expect(sameName("Bluepeak Software Inc.", "Bluepeak Software Incorporated")).toBe(true);
    expect(sameName("Acme Corp", "Acme Corporation")).toBe(true);
    expect(sameName("Acme & Co.", "Acme and Company")).toBe(true);
  });
  it("has no close-enough matching", () => {
    expect(sameName("Saffron Home", "Saffron Home Foods Pvt Ltd")).toBe(false);
    expect(sameName("Saffron Home Food Pvt Ltd", "Saffron Home Foods Pvt Ltd")).toBe(false);
    expect(sameName("Nilgiri Packs", "Nilgiri Packaging Pvt Ltd")).toBe(false);
  });
  it("normalises to one plain form", () => expect(normName("Saffron  Home-Foods (Pvt) Ltd")).toBe("saffron home foods private limited"));
});

describe("company type words", () => {
  it("maps GST certificate words to the form's options", () => {
    expect(gstType("Private Limited Company")?.allows).toEqual(["Private limited"]);
    expect(gstType("Public Limited Company")?.allows).toEqual(["Public limited"]);
    expect(gstType("Limited Liability Partnership")?.allows).toEqual(["LLP"]);
    expect(gstType("Partnership")?.allows).toEqual(["Partnership"]);
    expect(gstType("Proprietorship")?.allows).toEqual(["Sole proprietor"]);
    expect(gstType("Foreign Company")?.foreign).toBe(true);
    expect(gstType("Society/ Club/ Trust/ AOP")).toBeNull();
  });
  it("maps W-9 tax classifications, and lets a single owner tick individual", () => {
    expect(w9Type("Limited liability company")?.allows).toEqual(["LLC"]);
    expect(w9Type("C corporation")?.allows).toEqual(["Corporation"]);
    expect(w9Type("S Corp")?.allows).toEqual(["Corporation"]);
    expect(w9Type("Individual/sole proprietor")?.allows).toEqual(["Sole proprietor", "LLC"]);
    expect(w9Type("Trust/estate")).toBeNull();
  });
});

describe("GST state codes", () => {
  it("knows the sample states", () => {
    expect(codesForState("Andhra Pradesh")).toEqual(["37"]);
    expect(codesForState("Karnataka")).toEqual(["29"]);
    expect(codesForState("Telangana")).toEqual(["36"]);
    expect(codesForState("Tamil Nadu")).toEqual(["33"]);
    expect(codesForState("MAHARASHTRA")).toEqual(["27"]);
    expect(codesForState("Madhya Pradesh")).toEqual(["23"]);
  });
  it("accepts other spellings and says null for names it does not know", () => {
    expect(codesForState("Orissa")).toEqual(["21"]);
    expect(codesForState("Atlantis")).toBeNull();
  });
});
