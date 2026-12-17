// A Skintea look page (stage 3b). Content and rules: src/components/PostPageView.tsx, src/lib/postPages.ts.
import { createFileRoute, useParams } from "@tanstack/react-router";
import PostPageView from "@/components/PostPageView";

export const Route = createFileRoute("/looks/$pageId")({
  component: LookPage,
});

function LookPage() {
  const { pageId } = useParams({ from: "/looks/$pageId" });
  return <PostPageView pageId={pageId} kind="look" />;
}
