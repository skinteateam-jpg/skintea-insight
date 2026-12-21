// A Skintea look page (stage 3b). Content and rules: src/components/PostPageView.tsx, src/lib/postPages.ts.
import { pageShare } from "@/lib/shareData";
import { shareMeta } from "@/lib/shareMeta";
import { createFileRoute, useParams } from "@tanstack/react-router";
import PostPageView from "@/components/PostPageView";

export const Route = createFileRoute("/looks/$pageId")({
  // Share card (2026-12-20): title, a line and the picture, in the HTML for Instagram, LINE and iMessage.
  loader: ({ params }) => pageShare(params.pageId),
  head: ({ loaderData }) => ({ meta: shareMeta(loaderData ?? { title: "Look" }) }),
  component: LookPage,
});

function LookPage() {
  const { pageId } = useParams({ from: "/looks/$pageId" });
  return <PostPageView pageId={pageId} kind="look" />;
}
