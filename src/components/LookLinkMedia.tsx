// A post's linked video on the card (stage 2b): the stored cover with a play mark, the platform's own player, and the
// quote box for someone else's link. Players load only on the feed card and the detail page, never in grids.
import * as React from "react";
import { useServerFn } from "@tanstack/react-start";
import { Play } from "lucide-react";
import { BORDER, CAPTION, CARD_WHITE, ESPRESSO, NEUTRAL_FILL, SANS, WARM_WHITE } from "@/components/TalkPostCard";
import { PLATFORM_LABEL } from "@/lib/postLink";
import type { QuoteBox, VideoMedia } from "@/lib/postMedia";
import { recheckPostLink } from "@/lib/postLinks.functions";
import { watchAutoplay } from "@/lib/videoAutoplay";

const PLAYER_ORIGINS: Readonly<Record<string, readonly string[]>> = {
  tiktok: ["https://www.tiktok.com"],
  youtube: ["https://www.youtube.com"],
};

function stop(event: React.MouseEvent) {
  event.stopPropagation();
}

/** True when a message from a player's own origin reports that the video cannot be played. */
function isPlayerError(platform: string, data: unknown): boolean {
  let message: unknown = data;
  if (typeof data === "string") {
    try { message = JSON.parse(data); } catch { return false; }
  }
  if (!message || typeof message !== "object") return false;
  const record = message as Record<string, unknown>;
  if (platform === "youtube") return record["event"] === "onError";
  if (platform === "tiktok") return record["x-tiktok-player"] === true && record["type"] === "onError";
  return false;
}

/**
 * One linked video, filling its 4:5 parent. TikTok and YouTube Shorts play muted while they are the most visible
 * video on screen; YouTube long videos and Instagram load when the cover is tapped; with reduced motion nothing
 * plays by itself. When a player reports an error the server is asked to re-check the original: the browser alone
 * never decides that a post was removed.
 */
export function LookLinkVideo({
  video, postId, label, onRemoved,
}: {
  video: VideoMedia;
  postId: string;
  /** What the video is, for screen readers (the post's or the original's title). */
  label: string;
  onRemoved: () => void;
}) {
  const box = React.useRef<HTMLDivElement>(null);
  const frame = React.useRef<HTMLIFrameElement>(null);
  const [tapped, setTapped] = React.useState(false);
  const [onScreen, setOnScreen] = React.useState(false);
  const recheck = useServerFn(recheckPostLink);
  const reported = React.useRef(false);
  const platformLabel = PLATFORM_LABEL[video.platform];

  React.useEffect(() => {
    if (video.mode !== "autoplay" || !box.current) return;
    return watchAutoplay(box.current, setOnScreen);
  }, [video.mode]);

  const playing = video.mode === "inline" || tapped || (video.mode === "autoplay" && onScreen);

  React.useEffect(() => {
    if (!playing) return;
    const origins = PLAYER_ORIGINS[video.platform];
    if (!origins) return;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || !origins.includes(event.origin)) return;
      if (!isPlayerError(video.platform, event.data) || reported.current) return;
      reported.current = true;
      void recheck({ data: { postId } }).then((result) => { if (result.status === "removed") onRemoved(); }, () => {});
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [playing, video.platform, postId, recheck, onRemoved]);

  return (
    <div ref={box} onClick={stop} style={{ position: "relative", width: "100%", height: "100%", background: video.coverUrl ? NEUTRAL_FILL : WARM_WHITE, overflow: "hidden" }}>
      {video.coverUrl && (
        <img src={video.coverUrl} alt="" loading="lazy" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
      )}
      {playing ? (
        <iframe
          ref={frame}
          src={video.embedUrl}
          title={`${platformLabel} video: ${label}`}
          loading="lazy"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => {
            // YouTube only reports errors to a page that says it is listening.
            if (video.platform === "youtube") frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: postId }), "https://www.youtube.com");
          }}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: "none", background: video.mode === "inline" ? CARD_WHITE : "transparent" }}
        />
      ) : (
        <button
          type="button"
          aria-label={`Play ${platformLabel} video: ${label}`}
          onClick={(event) => { event.stopPropagation(); setTapped(true); }}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, border: "none", background: "transparent", cursor: "pointer", fontFamily: SANS }}
        >
          <span style={{ width: 56, height: 56, borderRadius: "50%", background: "rgba(44, 24, 16, 0.72)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Play size={24} color={WARM_WHITE} fill={WARM_WHITE} aria-hidden="true" style={{ marginLeft: 3 }} />
          </span>
          {!video.coverUrl && <span style={{ color: CAPTION, fontSize: 13 }}>{platformLabel} video</span>}
        </button>
      )}
    </div>
  );
}

/** The small way to open the original: "Open on TikTok ›", or "from X ›". */
export function LookSourceLink({ source, padding }: { source: { label: string; url: string }; padding: string }) {
  return (
    <div style={{ padding }}>
      <a
        href={source.url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={stop}
        style={{ display: "inline-flex", alignItems: "center", minHeight: 44, margin: "-12px 0", color: CAPTION, fontSize: 13, textDecoration: "underline", textUnderlineOffset: 3 }}
      >
        {source.label}
      </a>
    </div>
  );
}

/** Someone else's original, quoted under the poster's own words. */
export function LookQuoteBox({
  quote, source, postId, onRemoved,
}: {
  quote: QuoteBox;
  source: { label: string; url: string } | null;
  postId: string;
  onRemoved: () => void;
}) {
  return (
    <section aria-label={`Quoted post: ${quote.byline}`} onClick={stop} style={{ marginTop: 12, border: `1px solid ${BORDER}`, borderRadius: 12, overflow: "hidden", background: CARD_WHITE }}>
      {quote.video && (
        <div style={{ aspectRatio: "4 / 5" }}>
          <LookLinkVideo video={quote.video} postId={postId} label={quote.title ?? quote.byline} onRemoved={onRemoved} />
        </div>
      )}
      <div style={{ padding: "10px 12px 12px" }}>
        <div style={{ color: ESPRESSO, fontSize: 13, fontWeight: 600, overflowWrap: "anywhere" }}>{quote.byline}</div>
        {quote.title && (
          <p className="line-clamp-3" style={{ margin: "4px 0 0", color: ESPRESSO, fontSize: 13, lineHeight: 1.45, overflowWrap: "anywhere" }}>{quote.title}</p>
        )}
        {source && <LookSourceLink source={source} padding="12px 0 0" />}
      </div>
    </section>
  );
}
