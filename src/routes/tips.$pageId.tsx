// A Skintea tip page made from someone else's tip link (stage 3b). An own tip post is its own tip page.
import { pageShare } from "@/lib/shareData";
import { shareMeta } from "@/lib/shareMeta";
import { createFileRoute, useParams } from "@tanstack/react-router";
import PostPageView from "@/components/PostPageView";

export const Route = createFileRoute("/tips/$pageId")({
  // Share card (2026-12-20): title, a line and the picture, in the HTML for Instagram, LINE and iMessage.
  loader: ({ params }) => pageShare(params.pageId),
  head: ({ loaderData }) => ({ meta: shareMeta(loaderData ?? { title: "Tip" }) }),
  component: TipPage,
});

function TipPage() {
  const { pageId } = useParams({ from: "/tips/$pageId" });
  return <PostPageView pageId={pageId} kind="tip" />;
}
