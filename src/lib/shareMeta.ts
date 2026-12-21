// What a Skintea page shows when it is shared to Instagram, LINE, iMessage or X (2026-12-20): its title, a short
// description and a picture. Pure. Built only from the page's own content; nothing is invented. Pages with no picture
// fall back to the site's default card (no image tag).

export type ShareInput = { title: string | null | undefined; description?: string | null; image?: string | null };

const SITE = "Skintea";
const DEFAULT_DESCRIPTION = "Real looks, honest reviews and the products behind them, on Skintea.";

function clip(text: string, max: number): string {
  const chars = Array.from(text.replace(/\s+/g, " ").trim());
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : chars.join("");
}

/** The page title in the browser tab and the share card: "<title> · Skintea". */
export function shareTitle(title: string | null | undefined): string {
  const clean = clip(title ?? "", 80);
  return clean ? `${clean} · ${SITE}` : SITE;
}

/** Meta tags for a shared page. The image must be an absolute https URL; anything else is left out. */
export function shareMeta(input: ShareInput): { title?: string; name?: string; property?: string; content?: string }[] {
  const title = shareTitle(input.title);
  const description = clip(input.description?.trim() || DEFAULT_DESCRIPTION, 160);
  const image = input.image && /^https:\/\/[^\s"]+$/.test(input.image) ? input.image : null;
  return [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "article" },
    ...(image ? [{ property: "og:image", content: image }] : []),
    { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
    ...(image ? [{ name: "twitter:image", content: image }] : []),
  ];
}
