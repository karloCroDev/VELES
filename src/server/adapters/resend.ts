/** Resend e-mail adapter. Tests stub this module. */
export async function sendEmail(email: { to: string; subject: string; text: string }): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error("RESEND_API_KEY is not configured");
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.RESEND_FROM_EMAIL || "noreply@example.com", ...email }),
  });
  if (!response.ok) {
    throw new Error(`Resend send failed with HTTP ${response.status}`);
  }
}
