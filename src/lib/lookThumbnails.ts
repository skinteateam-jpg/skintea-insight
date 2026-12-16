export type RelatedLook = { id: string; title: string | null; photoUrl: string | null };

export const firstLookPhoto = (photos: readonly string[] | null | undefined): string | null => photos?.[0]?.trim() || null;

/** No-photo looks remain candidates: the UI uses their real title as the cover. */
export function relatedLookCandidates(posts: { id: string; title: string | null; photo_urls: string[] | null; created_at: string | null }[]) {
  return posts.map((post) => ({ id: post.id, title: post.title, photoUrl: firstLookPhoto(post.photo_urls), createdAt: post.created_at ?? "" }));
}
