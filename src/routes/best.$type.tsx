import { useState } from "react";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import AppFrame from "@/components/AppFrame";
import BottomNav from "@/components/BottomNav";
import { activeSkin, BigResult, FeedColumn, QuoteBox, ShareBar, SkinRow, SOFT_TEXT, TEXT_LINK } from "@/components/HomeParts";
import { getRankingData } from "@/lib/home.functions";
import { rankingTypeFor, skinNote, type RankedLine } from "@/lib/homeFeed";
import { MIN_TAGGED } from "@/lib/opinionAggregate";
import type { SkinTypeKey } from "@/lib/skinTypes";
import { useSkinPick } from "@/lib/useSkinPick";

const UNRANKED_SHOWN = 3;

export const Route = createFileRoute("/best/$type")({
  loader: async ({ params }) => {
    const data = await getRankingData({ data: { type: params.type } });
    if (!data) throw notFound();
    return data;
  },
  component: RankingPage,
  notFoundComponent: () => <div className="grid min-h-screen place-items-center bg-background px-6 text-center">We don't rank this category yet.</div>,
  errorComponent: () => <div className="grid min-h-screen place-items-center bg-background px-6 text-center">This ranking could not be loaded.</div>,
  head: ({ params }) => {
    const plural = rankingTypeFor(params.type)?.plural ?? "Products";
    const title = `${plural}, ranked by real opinions — Skintea`;
    const description = `${plural} ranked by how many people recommend them, with the people who don't left in.`;
    return { meta: [{ title }, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] };
  },
});

const noteFor = (line: RankedLine, skin: SkinTypeKey | null) =>
  `${line.shares.n} opinions${line.shadeCount > 1 ? ` across ${line.shadeCount} shades` : ""}.${skin ? ` ${skinNote(line.skin[skin], skin)}` : ""}`;

function RankingPage() {
  const data = Route.useLoaderData();
  const pick = useSkinPick();
  const skin = activeSkin(pick);
  const [showAll, setShowAll] = useState(false);
  const [top, ...others] = data.ranked;
  const quotes = data.quotes[skin ?? "none"];
  const unranked = showAll ? data.unranked : data.unranked.slice(0, UNRANKED_SHOWN);

  return (
    <AppFrame fluid>
      <FeedColumn>
        <div className="flex flex-col gap-3.5 px-4 pb-4 pt-1.5">
          <Link to="/" className="-ml-1 inline-flex h-11 items-center gap-1.5 self-start text-[15px] font-semibold text-brand-espresso no-underline"><ChevronLeft size={20} /> Home</Link>
          <div>
            <h1 className="text-[28px] font-bold leading-[1.15] tracking-tight">{data.plural}, ranked by real opinions</h1>
            <p className={`mt-1.5 text-[15px] ${SOFT_TEXT}`}>Most recommended first. No brand can pay for a spot.</p>
          </div>
          <SkinRow pick={pick} />
        </div>

        {top ? (
          <article>
            <Link to="/product-detail/$id" params={{ id: top.id }} className="block text-brand-espresso no-underline">
              <div className="relative h-[250px] bg-white">
                {top.image && <img src={top.image} alt={`${top.brand} ${top.name}`} className="h-full w-full object-contain p-3" />}
                <strong className="absolute left-4 top-3.5 text-[44px] leading-none">1</strong>
              </div>
              <div className="px-4 pt-4">
                <p className={`text-sm ${SOFT_TEXT}`}>{top.brand}</p>
                <h2 className="mt-0.5 text-[23px] font-bold leading-tight">{top.name}</h2>
              </div>
            </Link>
            <div className="flex flex-col gap-3.5 px-4 pb-5 pt-3.5">
              <BigResult shares={top.shares} note={noteFor(top, skin)} />
              {quotes.loved && <QuoteBox label="Loved it" quote={quotes.loved} tone="light" />}
              {quotes.notForThem && <QuoteBox label="Not for them" quote={quotes.notForThem} tone="deep" />}
            </div>
          </article>
        ) : <p className={`px-4 py-8 text-[15px] ${SOFT_TEXT}`}>Nothing here has {MIN_TAGGED} opinions yet, so there is no ranking to show.</p>}

        {others.length > 0 && (
          <ol start={2} className="px-4">
            {others.map((line, i) => (
              <li key={line.key} className="border-t border-brand-border">
                <Link to="/product-detail/$id" params={{ id: line.id }} className="flex gap-3.5 py-4 text-brand-espresso no-underline">
                  <strong className="w-6 shrink-0 text-xl leading-tight">{i + 2}</strong>
                  <span className="grid h-[84px] w-[72px] shrink-0 place-items-center overflow-hidden rounded-[10px] bg-white">{line.image && <img src={line.image} alt="" loading="lazy" className="h-full w-full object-contain p-1" />}</span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <span className={`text-[13px] ${SOFT_TEXT}`}>{line.brand}</span>
                    <strong className="text-base leading-tight">{line.name}</strong>
                    <span className="text-sm"><strong className="text-xl">{line.shares.rec}%</strong> recommend, {line.shares.no}% don't</span>
                    <ShareBar shares={line.shares} slim />
                    <span className={`text-[13px] leading-snug ${SOFT_TEXT}`}>{noteFor(line, skin)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        )}

        {data.unranked.length > 0 && (
          <section className="mt-2 bg-[#F6ECE3] px-4 py-5">
            <h2 className="text-[19px] font-bold">{data.unranked.length} {data.ranked.length ? "more, " : ""}not ranked yet</h2>
            <p className="mb-2 mt-1.5 text-sm text-[#5E5048]">We rank a product once it has {MIN_TAGGED} opinions.</p>
            {unranked.map((line) => (
              <Link key={line.key} to="/product-detail/$id" params={{ id: line.id }} className="flex min-h-11 justify-between gap-3 border-t border-[#DCC9BA] py-3 text-[15px] leading-snug text-brand-espresso no-underline">
                <span className="min-w-0">{line.brand}<strong className="block">{line.name}</strong></span>
                <span className="shrink-0 text-sm">{line.n ? `${line.n} so far` : "None yet"}</span>
              </Link>
            ))}
            {!showAll && data.unranked.length > UNRANKED_SHOWN && <button type="button" onClick={() => setShowAll(true)} className={TEXT_LINK}>See all {data.unranked.length}</button>}
          </section>
        )}
      </FeedColumn>
      <BottomNav />
    </AppFrame>
  );
}
