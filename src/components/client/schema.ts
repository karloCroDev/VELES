import { z } from "zod";

export const PUBLIC_SUMMARY_MAX = 80;
export const DAMAGE_PHOTO_MAX_BYTES = 10 * 1024 * 1024;
export const DAMAGE_PHOTO_TYPES = ["image/jpeg", "image/png"] as const;

/**
 * "Objava posla" form: a Client posts a Job backed by a Registry ownership Credential.
 * Messages are Croatian UI copy shown under each field.
 */
export const clientJobPostSchema = z.object({
  credentialId: z.string().min(1, "Odaberite certifikat vlasništva."),
  publicSummary: z
    .string()
    .trim()
    .min(5, "Upišite kratak javni sažetak (najmanje 5 znakova).")
    .max(PUBLIC_SUMMARY_MAX, `Javni sažetak može imati najviše ${PUBLIC_SUMMARY_MAX} znakova.`),
  location: z
    .string()
    .trim()
    .min(3, "Upišite adresu ili mjesto gdje se vozilo nalazi."),
  detailedDescription: z
    .string()
    .trim()
    .min(20, "Opišite štetu detaljnije (najmanje 20 znakova).")
    .max(2000, "Detaljan opis može imati najviše 2000 znakova."),
});

export type ClientJobPostValues = z.infer<typeof clientJobPostSchema>;

export interface DamagePhotoLike {
  name: string;
  type: string;
  size: number;
}

/** Validate selected damage photos; returns a Croatian error message or null. */
export function validateDamagePhotos(files: DamagePhotoLike[]): string | null {
  for (const file of files) {
    if (!(DAMAGE_PHOTO_TYPES as readonly string[]).includes(file.type)) {
      return `Datoteka „${file.name}” nije JPG ili PNG.`;
    }
    if (file.size > DAMAGE_PHOTO_MAX_BYTES) {
      return `Datoteka „${file.name}” veća je od 10 MB.`;
    }
  }
  return null;
}

/** "Zatraži certifikat" dialog: request a Registry ownership Credential. */
export const credentialRequestSchema = z.object({
  categoryBit: z.string().min(1, "Odaberite kategoriju."),
  identifier: z
    .string()
    .trim()
    .min(5, "Upišite VIN, registraciju ili broj plovila (najmanje 5 znakova).")
    .max(40, "Oznaka može imati najviše 40 znakova."),
});

export type CredentialRequestValues = z.infer<typeof credentialRequestSchema>;
