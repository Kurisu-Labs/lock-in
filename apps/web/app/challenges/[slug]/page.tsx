import { notFound } from "next/navigation";
import { CHALLENGE_SLUG } from "../../../lib/reputation-challenge";
import { ChallengeWorkspace } from "../_components/challenge-workspace";

export function generateStaticParams() {
  return [{ slug: CHALLENGE_SLUG }];
}

export default async function ChallengeDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (slug !== CHALLENGE_SLUG) {
    notFound();
  }

  return <ChallengeWorkspace />;
}
