import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Search } from "lucide-react";
import AppFrame from "@/components/AppFrame";
import BottomNav from "@/components/BottomNav";
import { activeSkin, BigResult, FeedColumn, QuoteBox, SaveButton, ShareButton, SkinRow, SOFT_TEXT, TEXT_LINK } from "@/components/HomeParts";
import { claimQuizResult } from "@/lib/account.functions";
import { getHomeData, type HomeTreatment } from "@/lib/home.functions";
import { RANKING_TYPES, type ClinicList, type ProductCardData } from "@/lib/homeFeed";
import { getLeadSessionId } from "@/lib/leadSession";
import { useSessionUser } from "@/lib/session";
import { useSkinPick } from "@/lib/useSkinPick";

const DESCRIPTION = "Real opinions from TikTok, Reddit and Instagram, sorted by skin type. Negatives left in.";

export const Route = createFileRoute("/")({
  loader: () => getHomeData(),
  component: HomePage,
  head: () => ({
    meta: [
      { title: "Skintea — What actually happened to skin like yours" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Skintea — What actually happened to skin like yours" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

// Home (Chi, 2026-12-21): what everyone said, one big answer at a time. Search, skin type and "What did you run out
// of?" on top, then the day's cards. Posts by one person live on Tea, never here.
function HomePage() {
  const home = Route.useLoaderData();
  const pick = useSkinPick();
  const { userId } = useSessionUser();
  useClaimQuizResult(userId);
  const [first, ...rest] = home.cards[activeSkin(pick) ?? "none"];

  return (
    <AppFrame fluid>
      <FeedColumn>
        <h1 className="sr-only">Skintea: real opinions on skincare and treatments, by skin type</h1>
        <div className="flex flex-col gap-3.5 px-4 pb-4 pt-3.5">
          <div className="flex items-start justify-between">
            <div>
              <Link to="/" className="font-display text-[28px] font-bold italic leading-none text-brand-espresso no-underline md:hidden">Skin<span className="text-brand-crimson">tea</span></Link>
              <p className={`mt-1 text-[13px] ${SOFT_TEXT}`}>Real opinions. Negatives left in.</p>
            </div>
            {userId === null && <Link to="/login" className="-mt-1.5 flex min-h-11 items-center text-sm font-semibold text-brand-espresso no-underline">Sign in</Link>}
          </div>
          <SearchBar concerns={home.concerns} />
          <SkinRow pick={pick} />
          <RunOut />
        </div>
        {first && <ProductCard key={first.id} card={first} userId={userId} eager />}
        <Concerns concerns={home.concerns} />
        {rest.map((card) => <ProductCard key={card.id} card={card} userId={userId} />)}
        {home.treatment && <TreatmentCard treatment={home.treatment} />}
        {home.treatment?.clinics && <Clinics treatment={home.treatment} list={home.treatment.clinics} />}
      </FeedColumn>
      <BottomNav />
    </AppFrame>
  );
}

// A quiz taken before signing in is attached to the account on the first visit to Home after sign in.
function useClaimQuizResult(userId: string | null | undefined) {
  const claimQuiz = useServerFn(claimQuizResult);
  useEffect(() => {
    if (!userId) return;
    try {
      const stored = localStorage.getItem("skintea.quizResult");
      const shareSlug = stored ? (JSON.parse(stored) as { shareSlug?: string }).shareSlug : undefined;
      // The claim needs the quiz-taking browser session, not only the public share slug.
      const sessionId = shareSlug ? getLeadSessionId() : null;
      if (shareSlug && sessionId) claimQuiz({ data: { shareSlug, sessionId } }).catch((error) => console.error("Quiz claim failed", error));
    } catch (error) {
      console.error("Quiz claim failed", error);
    }
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps
}

function SearchBar({ concerns }: { concerns: Array<{ slug: string; label: string }> }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const submit = () => {
    const q = query.trim();
    if (!q) return;
    const concern = concerns.find((c) => c.label.toLowerCase() === q.toLowerCase());
    if (concern) void navigate({ to: "/concerns/$slug", params: { slug: concern.slug } });
    else void navigate({ to: "/browse", search: { q, sort: "popular", page: 1 } });
  };
  return (
    <form role="search" onSubmit={(event) => { event.preventDefault(); submit(); }} className="flex h-12 items-center gap-2 rounded-full border border-brand-espresso pl-1.5 pr-4">
      <button type="submit" aria-label="Search" className="grid h-11 w-10 shrink-0 place-items-center"><Search size={18} strokeWidth={2.2} /></button>
      <input type="search" enterKeyHint="search" aria-label="Search a product, brand or concern" placeholder="Search a product, brand or concern" value={query}
        onChange={(event) => setQuery(event.target.value)} className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-[#6B5D54]" />
    </form>
  );
}

const ICONS: Record<string, string> = {
  toner: "M10 3h4v4h-4zM8 7h8v14H8zM8 12h8",
  sunscreen: "M7 3h10l-1.5 14h-7zM9 17h6v4H9z",
  moisturizer: "M4 6h16v4H4zM5 10h14v9H5z",
  serum: "M10 2h4v5h-4zM9 7h6M12 10c3 4 4 5.5 4 7.5a4 4 0 0 1-8 0C8 15.5 9 14 12 10z",
  cleanser: "M10 3h6M12 3v5M8 8h8v13H8z",
  lip: "M9 11h6v10H9zM10 11V6l4-3v8",
  more: "M5 12h.01M12 12h.01M19 12h.01",
};

function RunOut() {
  const item = "flex w-[72px] shrink-0 flex-col items-center gap-1.5 text-[13px] font-medium text-brand-espresso no-underline";
  const icon = (name: string) => (
    <span className="grid h-[52px] w-[52px] place-items-center rounded-2xl bg-[#F6ECE3]">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === "more" ? 3 : 1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>
    </span>
  );
  return (
    <section aria-labelledby="run-out">
      <h2 id="run-out" className="mb-2.5 mt-1 text-[17px] font-bold">What did you run out of?</h2>
      <div className="no-scrollbar -mr-4 flex gap-2.5 overflow-x-auto pr-4">
        {RANKING_TYPES.map((type) => <Link key={type.slug} to="/best/$type" params={{ type: type.slug }} className={item}>{icon(type.slug)}{type.label}</Link>)}
        <Link to="/products" className={item}>{icon("more")}More</Link>
      </div>
    </section>
  );
}

function Concerns({ concerns }: { concerns: Array<{ slug: string; label: string }> }) {
  if (!concerns.length) return null;
  return (
    <section className="border-b-8 border-[#F6ECE3] px-4 pb-6 pt-6">
      <h2 className="text-[23px] font-bold leading-tight">What's bothering you?</h2>
      <p className={`mb-4 mt-1.5 text-[15px] ${SOFT_TEXT}`}>See the products and treatments linked to it.</p>
      <div className="flex flex-wrap gap-2">
        {concerns.map((c) => <Link key={c.slug} to="/concerns/$slug" params={{ slug: c.slug }} className="flex min-h-12 items-center rounded-full bg-[#F6ECE3] px-[18px] text-base font-semibold text-brand-espresso no-underline">{c.label}</Link>)}
      </div>
    </section>
  );
}

function ProductCard({ card, userId, eager = false }: { card: ProductCardData; userId: string | null | undefined; eager?: boolean }) {
  const title = `${card.brand} ${card.name}`.trim();
  return (
    <article className="border-b-8 border-[#F6ECE3]">
      <Link to="/product-detail/$id" params={{ id: card.id }} className="block text-brand-espresso no-underline">
        <div className="h-[236px] bg-white md:h-[320px]"><img src={card.image} alt={title} loading={eager ? "eager" : "lazy"} className="h-full w-full object-contain p-3" /></div>
        <div className="px-4 pt-4">
          <p className={`mb-1 text-sm ${SOFT_TEXT}`}>{card.kicker}</p>
          <h2 className="text-[23px] font-bold leading-tight">{title}</h2>
        </div>
      </Link>
      <div className="flex flex-col gap-3.5 px-4 pb-2.5 pt-3.5">
        <BigResult shares={card.shares} note={card.note} />
        <QuoteBox label="Loved it" quote={card.loved} tone="light" />
        <QuoteBox label="Not for them" quote={card.notForThem} tone="deep" />
      </div>
      <div className="flex items-center pb-3 pl-4 pr-1.5">
        <Link to="/product-detail/$id" params={{ id: card.id }} className={TEXT_LINK}>See the full breakdown</Link>
        <span className="ml-auto flex">
          <ShareButton path={`/product-detail/${card.id}`} title={title} />
          <SaveButton productId={card.id} title={title} userId={userId} />
        </span>
      </div>
    </article>
  );
}

function TreatmentCard({ treatment }: { treatment: HomeTreatment }) {
  const title = `${treatment.name}: would they do it again?`;
  return (
    <article className="border-b-8 border-[#F6ECE3]">
      <div className="flex flex-col gap-3.5 px-4 pb-2.5 pt-6">
        <div>
          <p className={`mb-1 text-sm ${SOFT_TEXT}`}>Before you book</p>
          <h2 className="text-[23px] font-bold leading-tight">{title}</h2>
        </div>
        <QuoteBox label="Yes" quote={treatment.quotes.yes} tone="light" />
        <QuoteBox label="No" quote={treatment.quotes.no} tone="deep" />
        <p className={`text-[13px] leading-normal ${SOFT_TEXT}`}>From {treatment.storyCount} Reddit stories. No percentage until we have enough balanced stories. Not medical advice.</p>
      </div>
      <div className="flex items-center pb-3 pl-4 pr-1.5">
        <Link to="/treatments/$slug" params={{ slug: treatment.slug }} className={TEXT_LINK}>Read both sides</Link>
        <span className="ml-auto"><ShareButton path={`/treatments/${treatment.slug}`} title={title} /></span>
      </div>
    </article>
  );
}

// A separate card from the stories above on purpose: a list of who offers it, never a recommendation.
function Clinics({ treatment, list }: { treatment: HomeTreatment; list: ClinicList }) {
  return (
    <section className="px-4 pb-4 pt-6">
      <h2 className="text-[23px] font-bold leading-tight">Where to get {treatment.name} in LA</h2>
      <p className={`mb-3 mt-1.5 text-sm ${SOFT_TEXT}`}>{list.rows.length ? "Lowest listed price first. This is a list, not a recommendation." : "This is a list, not a recommendation. We have no confirmed prices right now."}</p>
      {list.rows.map((row) => (
        <Link key={row.id} to="/clinics/$id" params={{ id: row.id }} className="flex items-center justify-between gap-3.5 border-t border-brand-border py-3.5 text-brand-espresso no-underline">
          <span className="min-w-0"><strong className="block text-base leading-snug">{row.name}</strong><span className={`text-sm ${SOFT_TEXT}`}>{row.area}</span></span>
          <strong className="shrink-0 text-base">{row.price}</strong>
        </Link>
      ))}
      {list.pricedAt && <p className={`border-t border-brand-border pt-2.5 text-[13px] ${SOFT_TEXT}`}>Prices from the clinics' own sites, {list.pricedAt}. Check with the clinic.</p>}
      <Link to="/treatments/$slug" params={{ slug: treatment.slug }} hash="clinics" className={TEXT_LINK}>{list.total === 1 ? "See the clinic" : `See all ${list.total} clinics`}</Link>
    </section>
  );
}
