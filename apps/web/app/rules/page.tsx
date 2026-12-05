import { redirect } from "next/navigation";
import { DEFAULT_COURSE_SLUG } from "../../lib/policy";

export default function LegacyRulesRedirectPage() {
  redirect(`/courses/${DEFAULT_COURSE_SLUG}/rules`);
}
