import { z } from "zod";

/**
 * Zod validation schema for a Client posting a damage assessment Job
 * with escrowed mEURC and a Registry ownership Credential proof.
 */
export const clientJobIntakeSchema = z.object({
  assetCategory: z.enum(["vehicle", "vessel", "commercial"], {
    required_error: "Select a Registry asset category.",
  }),
  escrowAmountMeurc: z
    .string()
    .trim()
    .refine(
      (val) => {
        const parsed = Number(val);
        return !Number.isNaN(parsed) && parsed >= 50 && parsed <= 100000;
      },
      {
        message: "Escrow deposit must be between 50.00 and 100,000.00 mEURC.",
      }
    ),
  incidentLatitude: z
    .string()
    .trim()
    .refine(
      (val) => {
        const parsed = Number(val);
        return !Number.isNaN(parsed) && parsed >= -90 && parsed <= 90;
      },
      { message: "Latitude must be between -90 and 90 degrees." }
    ),
  incidentLongitude: z
    .string()
    .trim()
    .refine(
      (val) => {
        const parsed = Number(val);
        return !Number.isNaN(parsed) && parsed >= -180 && parsed <= 180;
      },
      { message: "Longitude must be between -180 and 180 degrees." }
    ),
  damageNotes: z
    .string()
    .trim()
    .min(12, "Provide at least 12 characters describing the incident damage.")
    .max(500, "Damage summary must remain under 500 characters."),
  attachRegistryCredentialProof: z.boolean(),
  autoTriggerMatcher: z.boolean(),
});

export type ClientJobIntakeValues = z.infer<typeof clientJobIntakeSchema>;
