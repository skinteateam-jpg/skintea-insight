// A Skintea person page (stage 9). Content and rules: src/components/PersonPageView.tsx, src/lib/lookPage.ts.
import { personShare } from "@/lib/shareData";
import { shareMeta } from "@/lib/shareMeta";
import { createFileRoute, useParams } from "@tanstack/react-router";
import PersonPageView from "@/components/PersonPageView";

export const Route = createFileRoute("/people/$slug")({
  // Share card (2026-12-20): title, a line and the picture, in the HTML for Instagram, LINE and iMessage.
  loader: ({ params }) => personShare(params.slug),
  head: ({ loaderData }) => ({ meta: shareMeta(loaderData ?? { title: "Looks" }) }),
  component: PersonPage,
});

function PersonPage() {
  const { slug } = useParams({ from: "/people/$slug" });
  return <PersonPageView slug={slug} />;
}
