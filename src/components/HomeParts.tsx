// Shared pieces of Home and the category ranking pages: the skin type row, the three-way result, quotes and card actions.
import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Bookmark, Share } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Quote, Shares } from "@/lib/homeFeed";
import { shareOrCopy } from "@/lib/lookSocial";
import { SKIN_TYPES } from "@/lib/opinionAggregate";
import { SKIN_TYPE_LABELS, type SkinTypeKey } from "@/lib/skinTypes";
import type { SkinPick } from "@/lib/useSkinPick";

export const SOFT_TEXT = "text-[#6B5D54]";
export const TEXT_LINK = "inline-flex min-h-11 items-center text-[15px] font-bold text-brand-espresso underline underline-offset-4";

/** The saved skin type while the filter is on. */
export const activeSkin = (pick: SkinPick): SkinTypeKey | null => (pick.off ? null : pick.saved);

export function SkinRow({ pick }: { pick: SkinPick }) {
  const active = activeSkin(pick);
  return (
    <div role="group" aria-label="Your skin type">
      <div className="mb-2 flex items-baseline justify-between text-sm">
        <span className="font-bold">{active ? "Your skin type" : "What's your skin type?"}</span>
        <Link to="/quiz" className={`-my-3 py-3 underline underline-offset-4 ${SOFT_TEXT}`}>Not sure?</Link>
      </div>
      <div className="flex gap-1.5">
        {SKIN_TYPES.map((skin) => {
          const on = active === skin;
          return (
            <button key={skin} type="button" aria-pressed={on} onClick={() => (on ? pick.clear() : pick.pick(skin))}
              className={`h-11 flex-auto rounded-full border px-1 text-[13px] max-[359px]:px-0 max-[359px]:text-[12px] ${on ? "border-brand-espresso bg-brand-espresso text-white" : "border-[#CDBDB0] text-brand-espresso"}`}>
              {SKIN_TYPE_LABELS[skin]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ShareBar({ shares, slim = false }: { shares: Shares; slim?: boolean }) {
  return (
    <div aria-hidden="true" className={`flex gap-0.5 overflow-hidden rounded-full ${slim ? "h-2" : "h-3.5"}`}>
      {shares.rec > 0 && <span className="bg-brand-espresso" style={{ width: `${shares.rec}%` }} />}
      {shares.no > 0 && <span className="bg-[#B5876A]" style={{ width: `${shares.no}%` }} />}
      {shares.mix > 0 && <span className="flex-1 bg-brand-border" />}
    </div>
  );
}

export function BigResult({ shares, note }: { shares: Shares; note: string }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between text-sm">
        <span><strong className="text-3xl tracking-tight">{shares.rec}%</strong> recommend</span>
        <span><strong className="text-3xl tracking-tight">{shares.no}%</strong> don't</span>
        <span className={SOFT_TEXT}><strong className="text-lg">{shares.mix}%</strong> mixed</span>
      </div>
      <ShareBar shares={shares} />
      <p className={`mt-2 text-[13px] leading-normal ${SOFT_TEXT}`}>{note}</p>
    </div>
  );
}

export function QuoteBox({ label, quote, tone }: { label: string; quote: Quote; tone: "light" | "deep" }) {
  return (
    <blockquote className={`rounded-xl px-3.5 py-3 text-[15px] leading-snug ${tone === "light" ? "bg-[#F6ECE3]" : "bg-[#EBD9CB]"}`}>
      <span className="block text-[13px] font-bold">{label}</span>
      <p className="break-words">"{quote.text}"</p>
      <a href={quote.url} target="_blank" rel="noopener noreferrer" className="-mb-2 inline-block py-2 text-[13px] text-[#5E5048] underline underline-offset-2">{quote.source}</a>
    </blockquote>
  );
}

export function ShareButton({ path, title }: { path: string; title: string }) {
  return (
    <button type="button" aria-label={`Share ${title}`} className="grid h-11 w-11 place-items-center" onClick={() => void shareOrCopy(path, title)}>
      <Share size={20} strokeWidth={1.8} />
    </button>
  );
}

/** Saves a product to the member's own list; signed-out visitors go to sign in. */
export function SaveButton({ productId, title, userId }: { productId: string; title: string; userId: string | null | undefined }) {
  const navigate = useNavigate();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setSaved(false);
    if (!userId) return;
    let alive = true;
    void supabase.from("saved_products").select("id").eq("user_id", userId).eq("product_id", productId).limit(1).then(({ data }) => {
      if (alive) setSaved(Boolean(data?.length));
    });
    return () => { alive = false; };
  }, [userId, productId]);

  const toggle = async () => {
    if (!userId) { void navigate({ to: "/login" }); return; }
    if (busy) return;
    setBusy(true);
    const { error } = saved
      ? await supabase.from("saved_products").delete().eq("user_id", userId).eq("product_id", productId)
      : await supabase.from("saved_products").insert({ user_id: userId, product_id: productId });
    setBusy(false);
    if (error) { toast(saved ? "Couldn't remove from saved" : "Couldn't save"); return; }
    setSaved(!saved);
    toast(saved ? "Removed from saved" : "Saved! View in your profile");
  };
  return (
    <button type="button" aria-label={`${saved ? "Remove" : "Save"} ${title}`} aria-pressed={saved} className="grid h-11 w-11 place-items-center" onClick={() => void toggle()}>
      <Bookmark size={20} strokeWidth={1.8} fill={saved ? "currentColor" : "none"} />
    </button>
  );
}

/** One centered column, edge to edge on a phone. */
export function FeedColumn({ children }: { children: React.ReactNode }) {
  return <main className="-mx-4 min-h-screen bg-background text-brand-espresso md:mx-auto md:max-w-[560px] md:border-x md:border-brand-border">{children}</main>;
}
