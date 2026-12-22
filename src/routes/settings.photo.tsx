import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { User } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Note, S, SettingsShell, useSessionUser } from "@/components/SettingsParts";
import { setCachedAvatar } from "@/lib/currentAvatars";

export const Route = createFileRoute("/settings/photo")({
  component: PhotoSettings,
  head: () => ({ meta: [{ title: "Profile photo · Skintea" }, { name: "robots", content: "noindex" }] }),
});

// Profile photo (Chi, 2026-12-21). The photo is cropped to a centred square, resized to 512 x 512 JPEG in the
// browser, stored as post-photos/<user id>/avatar-<random>.jpg and its public URL saved to profiles.avatar_url.
// post-photos is the existing public bucket where members may write only inside their own folder (the workspace does
// not allow new public buckets); Delete account already removes that folder. Only files named avatar-* are ever
// removed from here, so a member's post photos are never touched. The previous photo is removed after a change.
const SIZE = 512;
const BUCKET = "post-photos";
const PREFIX = "avatar-";

function ownAvatarPath(url: string | null, userId: string): string | null {
  if (!url) return null;
  const marker = `/storage/v1/object/public/${BUCKET}/`;
  const i = url.indexOf(marker);
  if (i < 0) return null;
  const path = decodeURIComponent(url.slice(i + marker.length).split("?")[0]);
  // Only a file this screen made: <user id>/avatar-<uuid>.jpg, directly in the member's own folder.
  const own = new RegExp(`^${userId}/${PREFIX}[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.jpg$`);
  return own.test(path) ? path : null;
}

async function squareJpeg(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("This photo can't be opened here. Try a JPEG or PNG."));
      el.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) / 2;
    const canvas = document.createElement("canvas");
    canvas.width = SIZE; canvas.height = SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This photo can't be opened here.");
    ctx.drawImage(img, sx, sy, side, side, 0, 0, SIZE, SIZE);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't prepare the photo."))), "image/jpeg", 0.86));
  } finally {
    URL.revokeObjectURL(url);
  }
}

function PhotoSettings() {
  const { userId } = useSessionUser();
  const [avatar, setAvatar] = useState<string | null | undefined>(undefined);
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    void supabase.from("profiles").select("avatar_url").eq("user_id", userId).maybeSingle().then(({ data, error }) => {
      if (!alive) return;
      if (error) { setErr("Couldn't load your photo."); setState("error"); return; }
      setAvatar((data as { avatar_url: string | null } | null)?.avatar_url ?? null);
    });
    return () => { alive = false; };
  }, [userId]);

  async function saveUrl(next: string | null): Promise<string | null> {
    if (!userId) return "Not signed in.";
    const { error, count } = await supabase.from("profiles").update({ avatar_url: next }, { count: "exact" }).eq("user_id", userId);
    if (error) return error.message;
    if (count === 0) {
      const ins = await supabase.from("profiles").insert({ user_id: userId, avatar_url: next });
      if (ins.error) return ins.error.message;
    }
    return null;
  }

  async function onPick(file: File | undefined) {
    if (!file || !userId) return;
    setState("saving"); setErr(null);
    try {
      const blob = await squareJpeg(file);
      const path = `${userId}/${PREFIX}${crypto.randomUUID()}.jpg`;
      const up = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg" });
      if (up.error) throw new Error(`Couldn't upload: ${up.error.message}`);
      const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
      const saveError = await saveUrl(url);
      if (saveError) {
        void supabase.storage.from(BUCKET).remove([path]);
        throw new Error(`Couldn't save: ${saveError}`);
      }
      const old = ownAvatarPath(avatar ?? null, userId);
      if (old) void supabase.storage.from(BUCKET).remove([old]);
      setAvatar(url);
      setCachedAvatar(userId, url);
      setState("idle");
    } catch (e: any) {
      setErr(e?.message ?? "Something went wrong.");
      setState("error");
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  async function onRemove() {
    if (!userId || !avatar) return;
    setState("saving"); setErr(null);
    const saveError = await saveUrl(null);
    if (saveError) { setErr(`Couldn't remove: ${saveError}`); setState("error"); return; }
    const old = ownAvatarPath(avatar, userId);
    if (old) void supabase.storage.from(BUCKET).remove([old]);
    setAvatar(null);
    setCachedAvatar(userId, null);
    setState("idle");
  }

  const busy = state === "saving";
  return (
    <SettingsShell title="Profile photo" back={{ to: "/settings", label: "Back to Settings" }} userId={userId}>
      <div style={{ padding: "24px 16px", display: "grid", gap: 16, justifyItems: "center" }}>
        <div style={{ width: 120, height: 120, borderRadius: "50%", background: "#F2EEE9", overflow: "hidden", display: "grid", placeItems: "center", opacity: busy ? 0.6 : 1 }}>
          {avatar ? <img src={avatar} alt="Your profile photo" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            : <User size={44} color={S.muted} aria-hidden />}
        </div>
        <input ref={input} id="avatar-file" type="file" accept="image/*" style={{ display: "none" }}
          onChange={(e) => void onPick(e.target.files?.[0])} />
        <button type="button" onClick={() => input.current?.click()} disabled={busy || avatar === undefined}
          style={{ width: "100%", minHeight: 48, borderRadius: 10, border: "none", background: S.ink, color: "#fff", fontFamily: S.font, fontSize: 15, fontWeight: 700, cursor: "pointer" }}>
          {busy ? "Saving…" : avatar ? "Change photo" : "Add a photo"}
        </button>
        {avatar && (
          <button type="button" onClick={() => void onRemove()} disabled={busy}
            style={{ width: "100%", minHeight: 48, borderRadius: 10, border: `1px solid ${S.line}`, background: "#fff", color: S.ink, fontFamily: S.font, fontSize: 15, fontWeight: 600, cursor: "pointer" }}>
            Remove photo
          </button>
        )}
        {err && <div role="alert" style={{ fontSize: 13, color: S.accent, justifySelf: "stretch" }}>{err}</div>}
        <div style={{ justifySelf: "stretch" }}><Note>Shown on your profile, posts and comments. We crop it to a square.</Note></div>
      </div>
    </SettingsShell>
  );
}
