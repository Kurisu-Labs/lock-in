import { notFound } from "next/navigation";
import { LEARNING_PATH_ID } from "../../../lib/learning-path";
import { LearningPathView } from "../_components/learning-path-view";

export function generateStaticParams() {
  return [{ slug: LEARNING_PATH_ID }];
}

export default async function LearningPathDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (slug !== LEARNING_PATH_ID) {
    notFound();
  }

  return <LearningPathView />;
}
