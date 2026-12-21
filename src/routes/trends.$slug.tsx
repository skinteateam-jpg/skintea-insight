// A Skintea trend page (stage 7). Content and rules: src/components/TrendPageView.tsx, src/lib/trends.ts.
import { trendShare } from "@/lib/shareData";
import { shareMeta } from "@/lib/shareMeta";
import { createFileRoute, useParams } from "@tanstack/react-router";
import TrendPageView from "@/components/TrendPageView";

export const Route = createFileRoute("/trends/$slug")({
  // Share card (2026-12-20): title, a line and the picture, in the HTML for Instagram, LINE and iMessage.
  loader: ({ params }) => trendShare(params.slug),
  head: ({ loaderData }) => ({ meta: shareMeta(loaderData ?? { title: "Trend" }) }),
  component: TrendPage,
});

function TrendPage() {
  const { slug } = useParams({ from: "/trends/$slug" });
  return <TrendPageView slug={slug} />;
}
