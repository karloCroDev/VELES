import { describe, expect, it } from "vitest";
import {
  acceptWindowState,
  matchingProgress,
  toJobAssessor,
  CLIENT_ASSESSMENT_REPORTS,
  CLIENT_CREDENTIALS,
  CLIENT_JOBS,
  CLIENT_NOTIFICATIONS,
  countJobsByGroup,
  filterCredentials,
  filterJobs,
  formatMeurc,
  getClientJob,
  getJobGroup,
  shortHash,
  splitEscrow,
} from "@/components/client/data";
import {
  clientJobPostSchema,
  credentialRequestSchema,
  validateDamagePhotos,
} from "@/components/client/schema";
import { ROLE_NAV } from "@/components/shell/nav-config";

describe("Client Job fixtures and filtering", () => {
  it("matches the Figma tab counts (Svi 6 · Aktivni 3 · Treba vašu akciju 1 · Završeni 2)", () => {
    expect(countJobsByGroup(CLIENT_JOBS)).toEqual({ all: 6, active: 3, action: 1, finished: 2 });
  });

  it("groups Job statuses", () => {
    expect(getJobGroup("Izvještaj predan")).toBe("action");
    expect(getJobGroup("Dodijeljen")).toBe("active");
    expect(getJobGroup("Otvoren")).toBe("active");
    expect(getJobGroup("Istekao")).toBe("finished");
  });

  it("filters by tab and by diacritic-insensitive search", () => {
    expect(filterJobs(CLIENT_JOBS, "action").map((j) => j.id)).toEqual(["1042"]);
    expect(filterJobs(CLIENT_JOBS, "all", "rijeka").map((j) => j.id)).toEqual(["1044"]);
    expect(filterJobs(CLIENT_JOBS, "all", "OSTECEN").length).toBeGreaterThan(0);
    expect(filterJobs(CLIENT_JOBS, "all", "#1031").map((j) => j.id)).toEqual(["1031"]);
    expect(filterJobs(CLIENT_JOBS, "finished", "brodica")).toEqual([]);
  });

  it("looks Jobs up by id", () => {
    expect(getClientJob("1042")?.assessor?.name).toBe("Ivana Horvat");
    expect(getClientJob("9999")).toBeUndefined();
  });

  it("sidebar counts agree with the fixtures", () => {
    const counts = Object.fromEntries(ROLE_NAV.client.items.map((i) => [i.href, i.count]));
    expect(counts["/client/reports"]).toBe(CLIENT_ASSESSMENT_REPORTS.length);
    expect(counts["/client/notifications"]).toBe(CLIENT_NOTIFICATIONS.filter((n) => n.unread).length);
  });
});

describe("escrow helpers", () => {
  it("splits 10 % platform fee", () => {
    expect(splitEscrow(100)).toEqual({ assessor: 90, fee: 10 });
    expect(splitEscrow(80)).toEqual({ assessor: 72, fee: 8 });
  });

  it("formats mEURC the Croatian way", () => {
    expect(formatMeurc(1240)).toBe("1.240 mEURC");
    expect(formatMeurc(100)).toBe("100 mEURC");
  });

  it("shortens tx hashes", () => {
    expect(shortHash("0x8a1f3b5c7d9e0f1a2b3c4d5e6f708192a3b4c42e")).toBe("0x8a1f…c42e");
  });
});

describe("Credential filtering", () => {
  it("splits valid (incl. expiring) and expired", () => {
    expect(filterCredentials(CLIENT_CREDENTIALS, "valid").map((c) => c.status)).toEqual(["Valjan", "Ističe uskoro"]);
    expect(filterCredentials(CLIENT_CREDENTIALS, "expired").map((c) => c.categoryLabel)).toEqual(["Motocikl"]);
    expect(filterCredentials(CLIENT_CREDENTIALS, "all", "brod").length).toBe(1);
  });
});

describe("Objava posla form schema", () => {
  const valid = {
    credentialId: "cred-m1",
    publicSummary: "Sudar na raskrižju, prednji dio",
    location: "Ilica 242, Zagreb",
    detailedDescription: "Udarac u prednji lijevi dio pri skretanju. Oštećeni su branik i far.",
  };

  it("accepts the Figma example values", () => {
    expect(clientJobPostSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects missing fields with Croatian messages", () => {
    const result = clientJobPostSchema.safeParse({ credentialId: "", publicSummary: "", location: "", detailedDescription: "" });
    expect(result.success).toBe(false);
    if (!result.success) {
      const fields = result.error.flatten().fieldErrors;
      expect(fields.credentialId?.[0]).toBe("Odaberite certifikat vlasništva.");
      expect(fields.location?.[0]).toMatch(/adresu/);
      expect(fields.publicSummary).toBeDefined();
      expect(fields.detailedDescription).toBeDefined();
    }
  });

  it("caps the public summary at 80 characters", () => {
    expect(clientJobPostSchema.safeParse({ ...valid, publicSummary: "x".repeat(81) }).success).toBe(false);
    expect(clientJobPostSchema.safeParse({ ...valid, publicSummary: "x".repeat(80) }).success).toBe(true);
  });

  it("validates damage photos", () => {
    expect(validateDamagePhotos([{ name: "a.jpg", type: "image/jpeg", size: 1000 }])).toBeNull();
    expect(validateDamagePhotos([{ name: "a.gif", type: "image/gif", size: 1000 }])).toMatch(/JPG ili PNG/);
    expect(validateDamagePhotos([{ name: "b.png", type: "image/png", size: 11 * 1024 * 1024 }])).toMatch(/10 MB/);
  });

  it("validates Credential requests", () => {
    expect(credentialRequestSchema.safeParse({ categoryBit: "0", identifier: "ZG1234AB" }).success).toBe(true);
    expect(credentialRequestSchema.safeParse({ categoryBit: "", identifier: "ab" }).success).toBe(false);
  });
});

describe("Client Job matching, contact and expiry", () => {
  it("shows the Matcher wave and its radius note", () => {
    expect(matchingProgress(0)).toEqual({ current: 1, note: "Matcher još nije objavio prvi val." });
    expect(matchingProgress(2)).toEqual({
      current: 2,
      note: "Pozvani su procjenitelji do 50 km. Prvi koji prihvati dobiva posao.",
    });
    expect(matchingProgress(3).note).toBe("Posao je otvoren svim procjeniteljima s vjerodajnicom za ovu kategoriju.");
  });

  it("allows expireJob only from the acceptDeadline on", () => {
    expect(acceptWindowState(1_000, 940)).toEqual({ expirable: false, secondsLeft: 60 });
    expect(acceptWindowState(1_000, 1_000)).toEqual({ expirable: true, secondsLeft: 0 });
    expect(acceptWindowState(1_000, 1_200)).toEqual({ expirable: true, secondsLeft: 0 });
  });

  it("maps the assigned Assessor contact to the Procjenitelj card", () => {
    expect(
      toJobAssessor({
        walletAddress: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
        name: "Ivan Horvat",
        email: "ivan@example.hr",
        phone: "+385 91 123 4567",
      })
    ).toEqual({
      name: "Ivan Horvat",
      initials: "IH",
      qualification: "Novčanik 0x90F7…b906",
      email: "ivan@example.hr",
      phone: "+385 91 123 4567",
    });
  });
});
