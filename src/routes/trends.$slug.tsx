// A Skintea trend page (stage 7). Content and rules: src/components/TrendPageView.tsx, src/lib/trends.ts.
import { createFileRoute, useParams } from "@tanstack/react-router";
import TrendPageView from "@/components/TrendPageView";

export const Route = createFileRoute("/trends/$slug")({
  component: TrendPage,
});

function TrendPage() {
  const { slug } = useParams({ from: "/trends/$slug" });
  return <TrendPageView slug={slug} />;
}
