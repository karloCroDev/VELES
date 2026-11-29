import { describe, expect, it } from "vitest";
import { isAddress } from "viem";
import {
  OWNERSHIP_CREDENTIALS,
  REGISTRY_CATEGORIES,
} from "@/components/admin/data";
import { toCsv } from "@/components/admin/csv";
import {
  SNARK_SCALAR_FIELD,
  TREASURY_ADDRESS_ERROR,
  WINDOW_PRESETS,
  adminSettingsTxErrorMessage,
  analyzeCategoryPrices,
  analyzePlatformSettings,
  assessorStatus,
  computeDisputeSplit,
  describeCriteria,
  formatCategoryPriceInput,
  formatDuration,
  formatEddsaKeyHex,
  formatFeeBps,
  formatMeurc,
  matchWindowPreset,
  meurc,
  parseCategoryPrice,
  parseCriterion,
  parseDuration,
  parseEddsaCoordinate,
  parseFeePercent,
  parseHrDate,
  sameEddsaKey,
  shortAddress,
  snapSplitPercent,
  validateAssetIdentifier,
  validateEddsaKeyPair,
  validateExpiryDate,
  validateRevokeReason,
  validateTreasuryAddress,
} from "@/components/admin/logic";

const VALID = "0x5e21b0c4d6e8f0a2b4c6d8e0f2a4b6c8d0a7c0d4";
const SAMPLE_PLATFORM_SETTINGS = {
  fee: "10 %",
  treasury: VALID,
  windows: { ...WINDOW_PRESETS.demo },
};

describe("platform fee parsing", () => {
  it("accepts Figma-style percentages and returns basis points", () => {
    expect(parseFeePercent("10 %")).toEqual({ ok: true, value: 1000 });
    expect(parseFeePercent("7,5")).toEqual({ ok: true, value: 750 });
    expect(parseFeePercent("0.25%")).toEqual({ ok: true, value: 25 });
    expect(parseFeePercent("0")).toEqual({ ok: true, value: 0 });
  });

  it("rejects empty, non-numeric, too precise and out-of-range values", () => {
    expect(parseFeePercent("").ok).toBe(false);
    expect(parseFeePercent("deset").ok).toBe(false);
    expect(parseFeePercent("1.234").ok).toBe(false);
    expect(parseFeePercent("25 %").ok).toBe(false);
    expect(parseFeePercent("-1").ok).toBe(false);
  });

  it("formats basis points back in Croatian locale", () => {
    expect(formatFeeBps(1000)).toBe("10 %");
    expect(formatFeeBps(750)).toBe("7,5 %");
  });
});

describe("treasury address validation", () => {
  it("checksums valid addresses", () => {
    const result = validateTreasuryAddress(` ${VALID} `);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.toLowerCase()).toBe(VALID);
  });

  it("rejects shortened, short and non-0x addresses with the Figma message", () => {
    for (const bad of ["0x5e21b0…a7c0d4", "0x1234", VALID.slice(2), `${VALID}00`, "0xZZ21b0c4d6e8f0a2b4c6d8e0f2a4b6c8d0a7c0d4"]) {
      expect(validateTreasuryAddress(bad)).toEqual({ ok: false, error: TREASURY_ADDRESS_ERROR });
    }
  });

  it("rejects the zero address", () => {
    expect(validateTreasuryAddress("0x0000000000000000000000000000000000000000").ok).toBe(false);
  });
});

describe("time windows", () => {
  it("parses durations in seconds", () => {
    expect(parseDuration("15 min")).toEqual({ ok: true, value: 900 });
    expect(parseDuration("24 h")).toEqual({ ok: true, value: 86400 });
    expect(parseDuration("5 dana")).toEqual({ ok: true, value: 432000 });
    expect(parseDuration("1,5 h")).toEqual({ ok: true, value: 5400 });
  });

  it("rejects unknown units and out-of-range windows", () => {
    expect(parseDuration("5 tjedana").ok).toBe(false);
    expect(parseDuration("30 s").ok).toBe(false);
    expect(parseDuration("31 dana").ok).toBe(false);
    expect(parseDuration("abc").ok).toBe(false);
  });

  it("detects which preset the values match", () => {
    expect(matchWindowPreset(WINDOW_PRESETS.demo)).toBe("demo");
    expect(matchWindowPreset({ ...WINDOW_PRESETS.production, accept: "1 dan" })).toBe("production");
    expect(matchWindowPreset({ ...WINDOW_PRESETS.demo, wave: "2 min" })).toBeNull();
  });

  it("formats on-chain seconds into Croatian labels matching presets", () => {
    expect(formatDuration(60)).toBe("1 min");
    expect(formatDuration(120n)).toBe("2 min");
    expect(formatDuration(180)).toBe("3 min");
    expect(formatDuration(300n)).toBe("5 min");
    expect(formatDuration(900)).toBe("15 min");
    expect(formatDuration(86400n)).toBe("24 h");
    expect(formatDuration(259200n)).toBe("72 h");
    expect(formatDuration(432000)).toBe("5 dana");
    expect(formatDuration(172800)).toBe("48 h");
    expect(formatDuration(5400)).toBe("90 min");
    expect(formatDuration(90)).toBe("90 s");
    expect(formatDuration(21 * 86400)).toBe("21 dan");
    expect(formatDuration(30 * 86400)).toBe("30 dana");

    expect(
      matchWindowPreset({
        wave: formatDuration(60n),
        accept: formatDuration(300n),
        report: formatDuration(180n),
        autoRelease: formatDuration(120n),
      })
    ).toBe("demo");
    expect(
      matchWindowPreset({
        wave: formatDuration(900n),
        accept: formatDuration(86400n),
        report: formatDuration(432000n),
        autoRelease: formatDuration(259200n),
      })
    ).toBe("production");
  });
});

describe("settings form analysis", () => {
  it("is clean and not savable without changes", () => {
    const a = analyzePlatformSettings(SAMPLE_PLATFORM_SETTINGS, SAMPLE_PLATFORM_SETTINGS);
    expect(a.valid).toBe(true);
    expect(a.dirty).toBe(false);
    expect(a.canSave).toBe(false);
    expect(a.disabledReason).toBe("Nema promjena za spremanje.");
  });

  it("treats equivalent values as unchanged", () => {
    const a = analyzePlatformSettings(
      { ...SAMPLE_PLATFORM_SETTINGS, fee: "10", treasury: SAMPLE_PLATFORM_SETTINGS.treasury.toUpperCase().replace("0X", "0x") },
      SAMPLE_PLATFORM_SETTINGS
    );
    expect(a.dirty).toBe(false);
  });

  it("tracks dirty sections separately and allows saving valid changes", () => {
    const a = analyzePlatformSettings(
      { ...SAMPLE_PLATFORM_SETTINGS, windows: { ...WINDOW_PRESETS.production } },
      SAMPLE_PLATFORM_SETTINGS
    );
    expect(a.windowsDirty).toBe(true);
    expect(a.feeDirty).toBe(false);
    expect(a.canSave).toBe(true);
    expect(a.disabledReason).toBeNull();
  });

  it("blocks saving when a field is invalid", () => {
    const a = analyzePlatformSettings({ ...SAMPLE_PLATFORM_SETTINGS, treasury: "0x5e21b0…a7c0d4" }, SAMPLE_PLATFORM_SETTINGS);
    expect(a.errors.treasury).toBe(TREASURY_ADDRESS_ERROR);
    expect(a.feeDirty).toBe(true);
    expect(a.canSave).toBe(false);
    expect(a.disabledReason).toBe("Ispravite označena polja prije spremanja.");
  });
});

describe("category price list", () => {
  it("parses Croatian and decimal mEURC prices into 6-decimal bigint micro-units", () => {
    expect(parseCategoryPrice("100")).toEqual({ ok: true, value: 100_000_000n });
    expect(parseCategoryPrice("125,5")).toEqual({ ok: true, value: 125_500_000n });
    expect(parseCategoryPrice("125.50 mEURC")).toEqual({ ok: true, value: 125_500_000n });
    expect(parseCategoryPrice("1.200,25")).toEqual({ ok: true, value: 1_200_250_000n });
    expect(parseCategoryPrice("0,000001")).toEqual({ ok: true, value: 1n });
  });

  it("rejects zero, negative, empty, non-numeric and >6-decimal prices", () => {
    for (const bad of ["", "0", "0,00", "-10", "abc", "1,1234567"]) {
      expect(parseCategoryPrice(bad).ok, bad).toBe(false);
    }
  });

  it("formats bigint micro-units back into editable Croatian strings", () => {
    expect(formatCategoryPriceInput(100_000_000n)).toBe("100");
    expect(formatCategoryPriceInput(125_500_000n)).toBe("125,5");
    expect(formatCategoryPriceInput(1_000_001n)).toBe("1,000001");
  });

  it("diffs only changed categories across all 14 asset categories", () => {
    const saved: Record<number, bigint> = {};
    const inputs: Record<number, string> = {};
    for (let bit = 0; bit < 14; bit++) {
      const price = bit === 0 ? 100_000_000n : bit === 2 ? 200_000_000n : bit < 7 ? 80_000_000n : 300_000_000n;
      saved[bit] = price;
      inputs[bit] = formatCategoryPriceInput(price);
    }

    const clean = analyzeCategoryPrices(inputs, saved);
    expect(clean.valid).toBe(true);
    expect(clean.dirty).toBe(false);
    expect(clean.canSave).toBe(false);
    expect(clean.changes).toEqual([]);

    // Equivalent formatting ("100,00") is not dirty
    const equiv = analyzeCategoryPrices({ ...inputs, 0: "100,00" }, saved);
    expect(equiv.dirty).toBe(false);
    expect(equiv.changes).toEqual([]);

    // Modified rows are batched into changes in bit order
    const edited = analyzeCategoryPrices({ ...inputs, 0: "150", 8: "350,5" }, saved);
    expect(edited.valid).toBe(true);
    expect(edited.dirty).toBe(true);
    expect(edited.canSave).toBe(true);
    expect(edited.changes).toEqual([
      { category: 0, price: 150_000_000n },
      { category: 8, price: 350_500_000n },
    ]);

    // Invalid row blocks saving
    const invalid = analyzeCategoryPrices({ ...inputs, 3: "0" }, saved);
    expect(invalid.valid).toBe(false);
    expect(invalid.canSave).toBe(false);
    expect(invalid.errors[3]).toBeTruthy();
  });
});

describe("EdDSA public key validation and comparison", () => {
  it("parses decimal and 0x-prefixed hex coordinates below SNARK_SCALAR_FIELD", () => {
    expect(parseEddsaCoordinate("123456789")).toEqual({ ok: true, value: 123456789n });
    expect(parseEddsaCoordinate("0x01ff")).toEqual({ ok: true, value: 511n });
    expect(parseEddsaCoordinate((SNARK_SCALAR_FIELD - 1n).toString())).toEqual({
      ok: true,
      value: SNARK_SCALAR_FIELD - 1n,
    });
  });

  it("rejects empty, malformed, negative and out-of-field coordinates", () => {
    for (const bad of ["", "0x", "-1", "0xZZ", "12 34", SNARK_SCALAR_FIELD.toString(), (SNARK_SCALAR_FIELD + 1n).toString()]) {
      expect(parseEddsaCoordinate(bad).ok, bad).toBe(false);
    }
  });

  it("rejects (0, 0) key pairs and accepts non-zero valid pairs", () => {
    const zero = validateEddsaKeyPair("0", "0x0");
    expect(zero.valid).toBe(false);
    expect(zero.errors.pair).toBeTruthy();

    const valid = validateEddsaKeyPair("0x10", "42");
    expect(valid).toEqual({ valid: true, ax: 16n, ay: 42n, errors: {} });
  });

  it("compares keys and formats 32-byte hex", () => {
    expect(sameEddsaKey({ ax: 1n, ay: 2n }, { ax: 1n, ay: 2n })).toBe(true);
    expect(sameEddsaKey({ ax: 1n, ay: 2n }, { ax: 1n, ay: 3n })).toBe(false);
    expect(sameEddsaKey(null, { ax: 1n, ay: 2n })).toBe(false);
    expect(formatEddsaKeyHex(255n)).toBe(`0x${"0".repeat(62)}ff`);
  });

  it("maps known admin contract reverts and wallet rejections to Croatian messages", () => {
    expect(adminSettingsTxErrorMessage(new Error("reverted with custom error 'InvalidFeeBps()'"))).toMatch(/20 %/);
    expect(adminSettingsTxErrorMessage(new Error("AccessControlUnauthorizedAccount"))).toMatch(/SUPER_ADMIN/);
    expect(adminSettingsTxErrorMessage(new Error("InvalidWindow"))).toMatch(/1 min/);
    expect(adminSettingsTxErrorMessage(new Error("InvalidRegistryPublicKey"))).toMatch(/BN254/);
    expect(adminSettingsTxErrorMessage(new Error("ZeroTreasuryAddress"))).toMatch(/nulta/);
    expect(adminSettingsTxErrorMessage(new Error("User rejected the request."))).toMatch(/otkazana/);
  });
});

describe("dispute split", () => {
  it("matches the Figma example (300 mEURC, 60 % to Assessor, 10 % fee)", () => {
    const s = computeDisputeSplit(meurc(300), 60, 1000);
    expect(formatMeurc(s.clientRefund)).toBe("120 mEURC");
    expect(formatMeurc(s.assessorGross)).toBe("180 mEURC");
    expect(formatMeurc(s.platformFee, { sign: "minus" })).toBe("−18 mEURC");
    expect(formatMeurc(s.assessorNet)).toBe("162 mEURC");
    expect(s.assessorBps).toBe(6000);
  });

  it("conserves the escrow and snaps to 5 % steps", () => {
    expect(snapSplitPercent(62)).toBe(60);
    expect(snapSplitPercent(63)).toBe(65);
    expect(snapSplitPercent(140)).toBe(100);
    expect(snapSplitPercent(Number.NaN)).toBe(0);
    for (const pct of [0, 35, 50, 100]) {
      const s = computeDisputeSplit(meurc(300), pct, 1000);
      expect(s.clientRefund + s.platformFee + s.assessorNet).toBe(meurc(300));
    }
  });
});

describe("dates, reasons and Registry inputs", () => {
  const today = new Date(Date.UTC(2026, 10, 28));

  it("parses Croatian dates and rejects impossible ones", () => {
    expect(parseHrDate("30. 6. 2027.")?.toISOString()).toBe("2027-06-30T00:00:00.000Z");
    expect(parseHrDate("31. 2. 2027.")).toBeNull();
    expect(parseHrDate("2027-06-30")).toBeNull();
  });

  it("requires a future Credential expiry", () => {
    expect(validateExpiryDate("30. 6. 2027.", today).ok).toBe(true);
    expect(validateExpiryDate("28. 11. 2026.", today).ok).toBe(false);
  });

  it("requires a meaningful revoke reason", () => {
    expect(validateRevokeReason("kratko").ok).toBe(false);
    expect(validateRevokeReason("Licenca suspendirana odlukom HKPS-a od 25. 11. 2026.").ok).toBe(true);
  });

  it("validates criteria and identifiers and describes them like Figma", () => {
    expect(parseCriterion("powerKw", "85")).toEqual({ ok: true, value: 85 });
    expect(parseCriterion("powerKw", "8,5").ok).toBe(false);
    expect(parseCriterion("lengthM", "7,5")).toEqual({ ok: true, value: 7.5 });
    expect(describeCriteria({ code: "M1" }, { powerKw: 85 })).toBe("M1 · 85 kW");
    expect(describeCriteria({}, { lengthM: 7.5, powerKw: 40 })).toBe("7,5 m · 40 kW");
    expect(describeCriteria({ code: "N2" }, { payloadT: 8 })).toBe("N2 · nosivost 8 t");
    expect(validateAssetIdentifier("zg 1234-ab")).toEqual({ ok: true, value: "ZG 1234-AB" });
    expect(validateAssetIdentifier("x").ok).toBe(false);
  });

  it("shortens addresses as in Figma", () => {
    expect(shortAddress("0x71b4c2d09a5e1f3b6c7d8e9f0a1b2c3d4e5fe03d")).toBe("0x71b4…e03d");
  });
});

describe("fixtures", () => {
  it("use valid EVM addresses", () => {
    const addresses = OWNERSHIP_CREDENTIALS.map((c) => c.clientAddress);
    for (const address of addresses) expect(isAddress(address, { strict: false }), address).toBe(true);
  });

  it("cover all 14 Credential categories in bit order", () => {
    expect(REGISTRY_CATEGORIES.map((c) => c.bit)).toEqual([...Array(14).keys()]);
    expect(REGISTRY_CATEGORIES.every((c) => c.criteria.length > 0)).toBe(true);
  });
});

describe("csv export", () => {
  it("escapes separators and keeps diacritics", () => {
    const csv = toCsv(["Ime", "Kategorije"], [["Ivana Horvat", "Osobni, teretna"]]);
    expect(csv).toBe('﻿Ime,Kategorije\r\nIvana Horvat,"Osobni, teretna"');
  });
});

describe("Assessor status", () => {
  const now = 1_800_000_000;
  const day = 86_400;
  const base = { active: true, revokedAt: null, expiry: now + 90 * day };

  it("is unregistered until the register receipt is recorded", () => {
    expect(assessorStatus({ ...base, active: false, expiry: 0 }, now)).toBe("unregistered");
  });

  it("is active with a Credential valid for more than 30 days", () => {
    expect(assessorStatus(base, now)).toBe("active");
  });

  it("is expiring within 30 days and expired afterwards", () => {
    expect(assessorStatus({ ...base, expiry: now + 29 * day }, now)).toBe("expiring");
    expect(assessorStatus({ ...base, expiry: now - 1 }, now)).toBe("expired");
  });

  it("is revoked once a revocation is recorded", () => {
    expect(assessorStatus({ ...base, active: false, revokedAt: "2026-11-29T00:00:00.000Z" }, now)).toBe("revoked");
  });
});
