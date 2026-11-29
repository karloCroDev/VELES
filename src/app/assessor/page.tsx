import { redirect } from "next/navigation";
import { sessionToken } from "@/server/siwe-session";
import { assessorHomeHref, getViewerRoles } from "@/server/viewer";

/** Sends the Assessor to their onboarding step: sign-in, application, registration or offers. */
export default async function AssessorHome() {
  redirect(assessorHomeHref(await getViewerRoles(await sessionToken())));
}
