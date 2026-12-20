// A Skintea person page (stage 9). Content and rules: src/components/PersonPageView.tsx, src/lib/lookPage.ts.
import { createFileRoute, useParams } from "@tanstack/react-router";
import PersonPageView from "@/components/PersonPageView";

export const Route = createFileRoute("/people/$slug")({
  component: PersonPage,
});

function PersonPage() {
  const { slug } = useParams({ from: "/people/$slug" });
  return <PersonPageView slug={slug} />;
}
