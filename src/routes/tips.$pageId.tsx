// A Skintea tip page made from someone else's tip link (stage 3b). An own tip post is its own tip page.
import { createFileRoute, useParams } from "@tanstack/react-router";
import PostPageView from "@/components/PostPageView";

export const Route = createFileRoute("/tips/$pageId")({
  component: TipPage,
});

function TipPage() {
  const { pageId } = useParams({ from: "/tips/$pageId" });
  return <PostPageView pageId={pageId} kind="tip" />;
}
