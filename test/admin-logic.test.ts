import { describe, expect, it } from "vitest";
import { isAddress } from "viem";
import {
  OWNERSHIP_CREDENTIALS,
  REGISTRY_CATEGORIES,
  SAVED_PLATFORM_SETTINGS,
} from "@/components/admin/data";
import { toCsv } from "@/components/admin/csv";
import {
  TREASURY_ADDRESS_ERROR,
  WINDOW_PRESETS,
  analyzePlatformSettings,
  assessorStatus,
  computeDisputeSplit,
  describeCriteria,
  formatFeeBps,
  formatMeurc,
  matchWindowPreset,
  meurc,
  parseCriterion,
  parseDuration,
  parseFeePercent,
  parseHrDate,
  shortAddress,
  snapSplitPercent,
  validateAssetIdentifier,
  validateExpiryDate,
  validateRevokeReason,
  validateTreasuryAddress,
} from "@/components/admin/logic";

const VALID = "0x5e21b0c4d6e8f0a2b4c6d8e0f2a4b6c8d0a7c0d4";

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
});

describe("settings form analysis", () => {
  it("is clean and not savable without changes", () => {
    const a = analyzePlatformSettings(SAVED_PLATFORM_SETTINGS, SAVED_PLATFORM_SETTINGS);
    expect(a.valid).toBe(true);
    expect(a.dirty).toBe(false);
    expect(a.canSave).toBe(false);
    expect(a.disabledReason).toBe("Nema promjena za spremanje.");
  });

  it("treats equivalent values as unchanged", () => {
    const a = analyzePlatformSettings(
      { ...SAVED_PLATFORM_SETTINGS, fee: "10", treasury: SAVED_PLATFORM_SETTINGS.treasury.toUpperCase().replace("0X", "0x") },
      SAVED_PLATFORM_SETTINGS
    );
    expect(a.dirty).toBe(false);
  });

  it("tracks dirty sections separately and allows saving valid changes", () => {
    const a = analyzePlatformSettings(
      { ...SAVED_PLATFORM_SETTINGS, windows: { ...WINDOW_PRESETS.production } },
      SAVED_PLATFORM_SETTINGS
    );
    expect(a.windowsDirty).toBe(true);
    expect(a.feeDirty).toBe(false);
    expect(a.canSave).toBe(true);
    expect(a.disabledReason).toBeNull();
  });

  it("blocks saving when a field is invalid", () => {
    const a = analyzePlatformSettings({ ...SAVED_PLATFORM_SETTINGS, treasury: "0x5e21b0…a7c0d4" }, SAVED_PLATFORM_SETTINGS);
    expect(a.errors.treasury).toBe(TREASURY_ADDRESS_ERROR);
    expect(a.feeDirty).toBe(true);
    expect(a.canSave).toBe(false);
    expect(a.disabledReason).toBe("Ispravite označena polja prije spremanja.");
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
    const addresses = [
      ...OWNERSHIP_CREDENTIALS.map((c) => c.clientAddress),
      SAVED_PLATFORM_SETTINGS.treasury,
    ];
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
