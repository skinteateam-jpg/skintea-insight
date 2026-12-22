import { coverUrl, gridThumbnail } from "./postMedia";

export type RelatedLook = { id: string; title: string | null; photoUrl: string | null; userId?: string | null };

export const firstLookPhoto = (photos: readonly string[] | null | undefined): string | null => photos?.[0]?.trim() || null;

/** A look's grid picture: its first own photo, else the stored cover of its link (never for a removed original). */
export function lookThumbnail(
  post: { photo_urls: readonly string[] | null | undefined; link_cover_path?: string | null; link_status?: string | null },
  storageBaseUrl: string | null | undefined,
): string | null {
  return gridThumbnail(post.photo_urls, coverUrl(storageBaseUrl, post.link_cover_path, post.link_status));
}

/** No-photo looks remain candidates: the UI uses their real title as the cover. */
export function relatedLookCandidates(
  posts: { id: string; user_id?: string | null; title: string | null; photo_urls: string[] | null; created_at: string | null; link_cover_path?: string | null; link_status?: string | null }[],
  storageBaseUrl: string | null = null,
) {
  return posts.map((post) => ({
    id: post.id,
    ...(post.user_id !== undefined ? { userId: post.user_id } : {}),
    title: post.title, photoUrl: lookThumbnail(post, storageBaseUrl), createdAt: post.created_at ?? "",
  }));
}
