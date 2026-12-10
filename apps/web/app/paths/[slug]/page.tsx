import { notFound } from "next/navigation";
import { LEARNING_PATH_ID, PUBLISHED_PATHS } from "../../../lib/learning-path";
import { LearningPathView } from "../_components/learning-path-view";

export function generateStaticParams() {
  return PUBLISHED_PATHS.map((path) => ({ slug: path.id }));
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
