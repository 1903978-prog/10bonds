"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FinderLang } from "@/lib/finderText";
import { trackOnce } from "@/lib/track";
import LANDING_BONDS from "@/lib/landingBonds.json";
import LANDING_LEVELS from "@/lib/landingLevels.json";
import ONE_BOND from "@/lib/landingOneBond.json";
import type { BenchmarkBond } from "@/lib/benchmarkPortfolio";
import { BENCH_MAX_AGE_DAYS, LANDING_SNAPSHOT, benchShownToCustomers } from "@/lib/landingSnapshot";
import { loadMe } from "@/lib/me";
import { formatDate } from "@/lib/formatDate";
import { NAV_TEXT } from "@/lib/navText";
import { LANDING_NUM, LANDING_TEXT, type LandingText } from "@/lib/landingText";
import { compareCopy } from "@/lib/landingCompare";
import { TERMS } from "@/lib/limits";
import type { StartChoice, StartRisk } from "@/lib/finderStart";
import LandingCarousel, { actionTitle, ListScreen, MultiYearScreen, HeatMapScreen, OneBondScreen, ScreenSlide, SlideCard } from "@/components/LandingCarousel";

// The owner's landing design (23/10/2026): navy, emerald and a soft green-grey, on white cards.
const NAVY = "#112D3B";
// Darkened a touch from the spec's #168264 and #667F8B so small text passes the WCAG AA contrast check (4.5:1).
const GREEN = "var(--land-green, #127052)"; // text colours are variables so dark mode can lighten them (globals.css)
const MUTE = "var(--land-mute, #52666F)";

// The comparison (the owner, 24/10/2026): the admin's provisional bond ETF benchmark (no provider named in public) against
// one 10bonds slider list, both stored in lib/landingSnapshot.ts (no request on load). Not equal risk or duration. No disclaimer text on the page (the owner, 24/10/2026):
// the caveats, fee wording and "illustrative" live in the Disclaimer page (lib/disclaimer.ts), linked from the footer.
type Bench = { ret: number; risk: number; duration: number; portfolio: { ytm: number; avgRisk: number; duration: number | null; bonds?: BenchmarkBond[]; asOf?: string | null; position?: number } | null };

/** First-visit landing page, kept minimal (the owner, 24/10/2026): the headline, a 2-portfolio comparison, the free test plus sign up / sign in. */
// The two charts below use fixed sample shapes, so they say so (audit, 29 Dec 2026).
const EXAMPLE: Record<FinderLang, string> = { en: "Example, not real figures", it: "Esempio, non dati reali", fr: "Exemple, chiffres non réels", de: "Beispiel, keine echten Werte" };

export default function Landing({ lang, heading = true, onClose }: { lang: FinderLang; heading?: boolean; onClose: (choice?: StartChoice) => void }) {
  const t = LANDING_TEXT[lang];
  const Title = heading ? "h1" : "h2";
  const num = (n: number, d = 2) => n.toLocaleString(LANDING_NUM[lang], { minimumFractionDigits: d, maximumFractionDigits: d });

  useEffect(() => trackOnce("landing_view", { variant: "a" }), []);
  // "Faster first view" (owner, 19 Dec 2026): horizon and risk are chosen here, next to the button, so "for these settings" is true.
  // Defaults are the finder's own (Medium term, middle of the Return & risk slider); same on the server and the first client paint.
  const [term, setTerm] = useState<number>(TERMS[1].duration);
  const [riskPick, setRiskPick] = useState<StartRisk>("mid");
  // The ETF comparison is shown to customers only while it is verified and its ETF data are at most 14 days old
  // (audit 19 Dec 2026: a 29 Sep 2026 benchmark was shown as "today"); the admin still sees it, marked in yellow.
  // The page is rendered per request, so the server and the browser agree on the day; the state keeps it fixed after the first paint.
  const [admin, setAdmin] = useState(false);
  useEffect(() => { loadMe().then((m) => setAdmin(!!m?.isAdmin && !m.asUser)).catch(() => {}); }, []);
  const [benchPublic] = useState(() => benchShownToCustomers(LANDING_SNAPSHOT));
  const showBench = benchPublic || admin;
  const etfAsOf = formatDate(LANDING_SNAPSHOT.etfAsOf + "T12:00:00Z", "UTC");
  // The first slide comes from the stored snapshot, so it is there on the first paint and nothing is calculated or fetched
  // for it (the owner, 25/10/2026). Only the top 10 slide's bond names are fetched, once the page is idle.
  const [live, setLive] = useState<{ bonds: BenchmarkBond[]; asOf: string | null; position?: number } | undefined>(undefined);
  const snap = LANDING_BONDS as { asOf: string | null; position: number; bonds: BenchmarkBond[] };
  const bench: Bench = { ret: LANDING_SNAPSHOT.ret, risk: LANDING_SNAPSHOT.risk, duration: LANDING_SNAPSHOT.duration, portfolio: LANDING_SNAPSHOT.portfolio };
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = (tries: number) =>
      fetch("/api/benchmark").then((r) => (r.ok ? r.json() : null)).then((b: Bench | null) => {
        if (stop || !b) return;
        // The live list (published weekly snapshot) replaces the stored one once it arrives (10 Dec 2026); two short retries at most. Only a full list of 10 replaces it.
        if (b.portfolio?.bonds && b.portfolio.bonds.length >= 10) setLive({ bonds: b.portfolio.bonds, asOf: b.portfolio.asOf ?? null, position: b.portfolio.position });
        else if (tries < 2) timer = setTimeout(() => load(tries + 1), 5000);
      }).catch(() => {});
    timer = setTimeout(() => load(0), 2500);
    return () => { stop = true; clearTimeout(timer); };
  }, []);
  // Escape skips to the finder, as the old intro did.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Phones: headline, card, buttons, one under the other. Desktop: headline and button on the left, card on the right.
  return (
    <div data-testid="intro" data-landing-fit className="landing finder-wide [@media(max-width:639px)]:flex [@media(max-width:639px)]:min-h-0 [@media(max-width:639px)]:flex-1 [@media(max-width:639px)]:flex-col mx-auto max-w-[1400px] lg:max-w-none lg:!w-[min(calc(100vw_/_var(--z)_-_3rem),1320px)] text-[#132D3B] lg:flex lg:min-h-[calc(100vh_/_var(--z)_-_302px)] lg:items-center">
      <section className="grid items-center gap-5 pt-2 [@media(max-width:639px)]:flex [@media(max-width:639px)]:min-h-0 [@media(max-width:639px)]:flex-1 [@media(max-width:639px)]:flex-col [@media(max-width:639px)]:items-stretch [@media(max-width:639px)]:gap-3 [@media(max-width:639px)_and_(max-height:760px)]:gap-2 lg:grid-cols-[0.9fr_1.1fr] lg:gap-x-12 lg:w-full lg:gap-y-8">
        <div className="min-w-0 break-words lg:col-start-1 lg:row-start-1 lg:self-end">
        <Title className={`text-[clamp(26px,8vw,40px)] [@media(max-width:639px)_and_(max-height:760px)]:text-[24px] font-bold leading-[1.02] tracking-[-0.035em] sm:text-[48px] ${Math.max(t.h1a.length, t.h1b.length) <= 17 ? "lg:text-[58px]" : Math.max(t.h1a.length, t.h1b.length) <= 26 ? "lg:text-[42px]" : "lg:text-[34px]"}`}>
          <span className="block" style={{ color: "var(--land-navy, #112D3B)" }}>{t.h1a}</span>
          <span className="block" style={{ color: GREEN }}>{t.h1b}</span>
        </Title>
        {/* Short phones (height up to 760 px): this line gives way to the horizon and risk choice, so the page still fits one screen (19 Dec 2026). */}
        <p className="mt-1 text-[12px] leading-[1.25] text-mute [@media(max-width:639px)_and_(max-height:760px)]:hidden sm:mt-2 sm:text-[16px] sm:leading-snug lg:max-w-[34rem]" data-testid="landing-plain">{t.plain} <a href="/methodology/10bonds-quant-methodology.pdf" target="_blank" rel="noopener" className="whitespace-nowrap font-semibold underline underline-offset-2 sm:hidden" style={{ color: GREEN }}>{t.paperShort} ↓</a></p>
        </div>
        <div className="order-3 min-w-0 [@media(max-width:639px)]:flex [@media(max-width:639px)]:min-h-0 [@media(max-width:639px)]:flex-1 [@media(max-width:639px)]:flex-col lg:order-none lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {/* ETF vs AI first, then one bond's curve, the reason to sign up (the owner, 24/10/2026). */}
          <LandingCarousel t={t} slides={[
            ...(showBench ? [{ key: "compare", node: benchPublic ? <Comparison t={t} lang={lang} num={num} bench={bench} asOf={etfAsOf} /> : (
              <div className="rounded-lg ring-2 ring-yellow-300" data-testid="bench-admin-only">
                <p className="rounded-t-3xl bg-yellow-200 px-3 py-1 text-center text-[11px] font-medium text-ink">{LANDING_SNAPSHOT.verified ? `Admin only: hidden from customers, ETF data older than ${BENCH_MAX_AGE_DAYS} days (${etfAsOf})` : "Admin only: hidden from customers until the benchmark is verified"}</p>
                <Comparison t={t} lang={lang} num={num} bench={bench} asOf={etfAsOf} />
              </div>
            ) }] : []),
            { key: "multi", node: <ScreenSlide title={actionTitle(t.carousel.multi.title)}><MultiYearScreen example={EXAMPLE[lang]} sub={t.carousel.multi.sub} subShort={t.carousel.multi.subShort} insightShort={t.carousel.multi.insightShort} yLabel={t.carousel.multi.y} xLabel={t.carousel.multi.x} insightK={t.carousel.multi.insightK} insight={t.carousel.multi.insight} /></ScreenSlide> },
            { key: "heat", node: <ScreenSlide title={actionTitle(t.carousel.heat.title)}><HeatMapScreen example={EXAMPLE[lang]} sub={t.carousel.heat.sub} subShort={t.carousel.heat.subShort} insightShort={t.carousel.heat.insightShort} insightK={t.carousel.multi.insightK} insight={t.carousel.heat.insight} retLabel={t.carousel.multi.y} yrs={t.carousel.yrs} legend={{ loss: NAV_TEXT[lang].heatLoss, best: NAV_TEXT[lang].heatBest }} /></ScreenSlide> },
            { key: "list", node: <ScreenSlide title={t.carousel.act.list[1]}><ListScreen lang={lang} bonds={live?.bonds ?? (snap.bonds.length ? snap.bonds : undefined)} mix={live?.position ?? snap.position} asOf={(live ? live.asOf : snap.asOf) ? formatDate((live ? live.asOf! : snap.asOf!).slice(0, 10) + "T12:00:00Z", "UTC") : undefined} /></ScreenSlide> },
            { key: "one", node: <ScreenSlide title={actionTitle(t.carousel.act.curve)}><OneBondScreen lang={lang} data={ONE_BOND} locale={LANDING_NUM[lang]} asOf={formatDate(ONE_BOND.asOf.slice(0, 10) + "T12:00:00Z", "UTC")} /></ScreenSlide> },
          ]} />
        </div>
        {/* The free test is the only button: sign up and sign in are in the header (the owner, 24/10/2026). */}
        <div className="order-2 lg:order-none lg:col-start-1 lg:row-start-2 lg:self-start">
        <div className="mb-2.5 grid gap-2 sm:mb-3 sm:gap-2.5 lg:max-w-[30rem] [@media(max-width:639px)_and_(max-height:760px)]:mb-2 [@media(max-width:639px)_and_(max-height:760px)]:grid-cols-2 [@media(max-width:639px)_and_(max-height:760px)]:gap-1.5" data-testid="landing-settings">
          <Choice label={t.pickHorizon} testId="landing-horizon" value={String(term)} onChange={(v) => setTerm(Number(v))}
            options={TERMS.map((x) => ({ value: String(x.duration), name: t.terms[x.key], sub: t.termYears(x.from, x.to) }))} />
          <Choice label={t.pickRisk} testId="landing-risk" value={riskPick} onChange={(v) => setRiskPick(v as StartRisk)}
            options={(["low", "mid", "high"] as const).map((k) => ({ value: k, name: t.riskPicks[k] }))} />
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          <button type="button" onClick={() => { trackOnce("cta_click", { variant: "a" }); onClose({ duration: term, risk: riskPick }); }} data-testid="intro-skip"
            className="flex flex-1 items-center min-w-0 justify-between gap-3 whitespace-nowrap rounded-lg px-3 py-3.5 [@media(max-width:639px)_and_(max-height:760px)]:py-2.5 text-[13px] min-[360px]:px-4 min-[360px]:text-[14px] min-[400px]:text-[15px] sm:flex-none sm:gap-6 sm:px-5 lg:px-7 lg:py-4 lg:text-[17px] font-semibold text-white shadow-sm transition hover:opacity-90"
            style={{ background: NAVY }}>
            <span className="flex items-center gap-2 min-w-0"><svg aria-hidden viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="currentColor"><path d="M12 2l1.9 6.1L20 10l-6.1 1.9L12 18l-1.9-6.1L4 10l6.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>{t.cta}</span> <span aria-hidden className="hidden min-[400px]:inline">↗</span>
          </button>
        </div>
        {/* The quant methodology paper, for everyone (the owner, 24/10/2026). One small line, so the page still fits one screen. */}
        <a href="/methodology/10bonds-quant-methodology.pdf" target="_blank" rel="noopener" data-testid="landing-paper"
          className="mt-3 hidden text-[13px] lg:text-[15px] font-medium underline decoration-1 underline-offset-2 hover:opacity-80 sm:inline-block" style={{ color: GREEN }}>
          {t.paper} ↓
        </a>
        </div>
      </section>
    </div>
  );
}

/** A compact three-way choice for the hero (radio group); every option is at least 44 px high for touch.
 *  On short phones (height up to 760 px) the two choices sit side by side and the labels are read by screen readers only, so the comparison card above keeps its full height (landing-fit-check). */
function Choice({ label, testId, value, options, onChange }: { label: string; testId: string; value: string; options: { value: string; name: string; sub?: string }[]; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2 sm:block [@media(max-width:639px)_and_(max-height:760px)]:block">
      <p className="w-[4.5rem] shrink-0 text-[11px] font-semibold leading-tight sm:mb-1 sm:w-auto sm:text-[13px] [@media(max-width:639px)_and_(max-height:760px)]:sr-only" style={{ color: MUTE }} id={`${testId}-label`}>{label}</p>
      <div role="radiogroup" aria-labelledby={`${testId}-label`} data-testid={testId} className="grid min-w-0 flex-1 grid-cols-3 gap-1 rounded-lg border border-[#e3ebe7] bg-[#F7F9F8] p-0.5 sm:p-1">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button key={o.value} type="button" role="radio" aria-checked={on} data-value={o.value} onClick={() => onChange(o.value)}
              className={`flex min-h-[44px] min-w-0 flex-col items-center justify-center rounded-md px-1 [@media(max-width:639px)_and_(max-height:760px)]:px-0.5 text-center leading-tight transition ${on ? "bg-white shadow-sm ring-1 ring-[#112D3B]" : "hover:bg-white/60"}`}
              style={{ color: on ? "var(--land-navy, #112D3B)" : MUTE }}>
              <span className="block max-w-full text-[12px] font-semibold sm:truncate sm:text-[13px] [@media(max-width:639px)_and_(max-height:760px)]:text-[10.5px] [@media(max-width:639px)_and_(max-height:760px)]:leading-[1.15] [@media(max-width:639px)_and_(max-height:760px)]:[hyphens:auto] [@media(max-width:639px)_and_(max-height:760px)]:[overflow-wrap:anywhere]">{o.name}</span>
              {o.sub && <span className="block max-w-full truncate text-[10.5px] sm:text-[11px] [@media(max-width:639px)_and_(max-height:760px)]:text-[9.5px] [@media(max-width:639px)_and_(max-height:760px)]:tracking-[-0.01em]" style={{ color: MUTE }}>{o.sub}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

type Num = (n: number, d?: number) => string;

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Phones: the comparison card keeps its result in view whatever the screen height (the owner, 29/10/2026: no scrolling).
 * First the small print goes, then the explanatory line, then the whole card scales down (never below 60%). Larger screens are left alone.
 * `outer` is the box the card gives us, `inner` the content measured at full size.
 */
function useFitHeight(outer: React.RefObject<HTMLDivElement | null>, inner: React.RefObject<HTMLDivElement | null>, deps: unknown[]) {
  useIsoLayoutEffect(() => {
    const w = outer.current, c = inner.current;
    if (!w || !c) return;
    const fit = () => {
      c.style.zoom = "";
      if (!window.matchMedia("(max-width: 639px)").matches) { w.dataset.fit = "0"; return; }
      for (const level of ["0", "1", "2"]) {
        w.dataset.fit = level;
        if (c.offsetHeight <= w.clientHeight) return;
      }
      c.style.zoom = String(Math.max(0.6, Math.floor((w.clientHeight / c.offsetHeight) * 97) / 100));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(w);
    window.addEventListener("resize", fit);
    return () => { ro.disconnect(); window.removeEventListener("resize", fit); };
  }, deps);
}

function Comparison({ t, lang, num, bench, asOf }: { t: LandingText; lang: FinderLang; num: Num; bench: Bench | null; asOf: string }) {
  // The 10bonds side is the stored top-10 list shown on the carousel's list slide (picked by scripts/landing-snapshot.ts as the
  // list closest to the ETF's risk level, then duration), so both slides tell the same story.
  const base = bench?.portfolio ?? null;
  // Stored lists of the same term at four risk levels (lib/landingLevels.json). The card opens on level 3 (the owner, 29/10/2026)
  // and the visitor can switch; every figure is the stored list's own, nothing is calculated here.
  const levels = LANDING_LEVELS.levels;
  const [pick, setPick] = useState<number | null>(null);
  const at = pick ?? Math.min(2, levels.length - 1);
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  useFitHeight(outerRef, innerRef, [pick, lang]);
  const lv = levels[at];
  const p = base && lv ? { ...base, ytm: lv.ytm, avgRisk: lv.avgRisk, duration: lv.duration } : null;
  const copy = p && bench && p.duration != null ? compareCopy(lang, { ytm: p.ytm, risk: p.avgRisk, duration: p.duration }, { ytm: bench.ret, risk: bench.risk, duration: bench.duration }, undefined, lv.expectedLoss / lv.duration) : null;
  const dp = (d: number) => (Number.isInteger(Math.round(d * 100) / 10) ? 1 : 2);
  const yrs = (d: number | null | undefined) => (d == null ? ["–", "–"] : [t.years(num(d, dp(d))), `${num(d, dp(d))}y`]);
  const rows = (dark: boolean, duration: number | null | undefined, risk: string | null, word: string) => (
    <dl className={`mt-3 space-y-1.5 border-t pt-3 text-[11.5px] min-[380px]:text-[12px] lg:mt-3 lg:text-[12.5px] ${dark ? "border-white/15 text-white/70" : "border-[#e3ebe7]"}`} style={dark ? undefined : { color: MUTE }}>
      {/* Phones get the short words, so nothing is cut at 320 px. */}
      {[
        [t.duration, t.duration, ...yrs(duration)],
        [t.creditRisk, t.creditRiskShort, risk === null ? "–" : `${risk} ${word}`.trim(), risk ?? "–"],
      ].map(([k, ks, v, vs]) => (
        <div key={k} className="flex justify-between gap-2">
          <dt className="min-w-0 truncate"><span className="sm:hidden">{ks}</span><span className="hidden sm:inline">{k}</span></dt>
          <dd className={`shrink-0 font-semibold ${dark ? "text-white" : "text-[#132D3B]"}`}><span className="sm:hidden">{vs}</span><span className="hidden sm:inline">{v}</span></dd>
        </div>
      ))}
    </dl>
  );
  const big = (v: number | null | undefined, dark: boolean) => (
    <p className={`mt-3 text-[clamp(28px,9vw,40px)] font-bold leading-none tracking-tight lg:mt-4 lg:text-[40px] ${dark ? "text-white" : ""}`}>
      {v == null ? "–" : num(v)}<span className="text-[0.5em] font-semibold">%</span>
    </p>
  );
  return (
    <SlideCard title={actionTitle(t.carousel.act.compare)}>
      {/* Centred in the card, which now grows with the free height. */}
      <div ref={outerRef} className="cmp-fit flex min-h-0 flex-1 flex-col justify-center" data-fit="0">
      <div ref={innerRef}>
      {copy && <p className="text-[12px] leading-snug lg:text-[13px]" style={{ color: MUTE }} data-testid="compare-sub">{copy.sub}</p>}
      <div className="mt-2 flex h-7 items-center gap-1.5 text-[11px]" style={{ color: MUTE }} role="group" aria-label={t.compare.level} data-testid="compare-levels">
        <span className="min-w-0 truncate">{t.compare.level}</span>
        {levels.map((l, i) => (
          <button key={l.position} type="button" onClick={() => setPick(i)} aria-pressed={i === at} data-testid={`compare-level-${i}`}
            className={`relative h-6 min-w-[40px] shrink-0 rounded-full border px-2.5 text-[12px] font-semibold before:absolute before:-inset-x-[3px] before:-inset-y-[10px] before:content-[''] ${i === at ? "border-transparent text-white" : "border-[#e3ebe7] bg-white"}`}
            style={i === at ? { background: NAVY } : { color: "var(--land-navy, #112D3B)" }}>{num(l.avgRisk, 1)}</button>
        ))}
      </div>
      <div className="mt-1.5 grid grid-cols-2 gap-2.5 lg:gap-3">
        <div className="rounded-[14px] border border-[#e3ebe7] bg-[#F7F9F8] p-2.5 min-[380px]:p-3 lg:p-4">
          <p className="text-[10px] font-semibold uppercase leading-[1.3] tracking-[0.08em] sm:line-clamp-2 sm:min-h-[2.6em]" style={{ color: MUTE }}><span className="sm:hidden">{t.benchShort}</span><span className="hidden sm:inline">{t.bench}</span></p>
          {big(bench?.ret, false)}
          <p className="mt-1.5 text-[12px]" style={{ color: MUTE }}>{t.grossYtm}</p>
          <p className="text-[10px] leading-[1.1]" style={{ color: MUTE }} data-testid="compare-etf-asof">{t.compare.etfAsOf(asOf)}</p>
          {rows(false, bench?.duration, bench ? `≈ ${num(bench.risk, 1)}` : null, t.notMatched)}
        </div>
        <div className="rounded-[14px] p-2.5 min-[380px]:p-3 shadow-[0_8px_24px_rgba(17,45,59,0.25)] lg:p-4" style={{ background: NAVY }}>
          <p className="text-[10px] font-semibold uppercase leading-[1.3] tracking-[0.08em] text-[#8fe0b8] sm:line-clamp-2 sm:min-h-[2.6em]"><span className="sm:hidden">{t.aiShort}</span><span className="hidden sm:inline">{t.ai}</span></p>
          {big(p?.ytm, true)}
          <p className="mt-1.5 text-[12px] text-white/70">{t.illGrossYtm}</p>
          <p aria-hidden className="invisible text-[10px] leading-[1.1]">&nbsp;</p>
          {rows(true, p?.duration, p ? num(p.avgRisk, 1) : null, t.modelEstimated)}
        </div>
      </div>
      <div className="mt-3 rounded-[14px] border border-[#cfe6da] bg-[#EDF6F1] px-4 py-2.5 text-center">
        <p className="text-[24px] font-bold tracking-tight lg:text-[30px]" style={{ color: p && bench && p.ytm < bench.ret ? MUTE : GREEN }}>{p && bench ? `${p.ytm >= bench.ret ? "+" : "−"}${num(Math.abs(p.ytm - bench.ret))}` : "–"}<span className="text-[0.7em]"> pp</span></p>
        {copy && <p className="text-[11.5px] leading-snug lg:text-[12.5px]" style={{ color: MUTE }} data-testid="compare-gross">{copy.gross}</p>}
        {copy && <p className="mt-1 text-[12px] font-semibold leading-snug lg:text-[13px]" style={{ color: "var(--land-navy, #112D3B)" }} data-testid="compare-net">{copy.net}</p>}
      </div>
      {copy && <p className="mt-2 text-[9.5px] leading-snug lg:text-[10px]" style={{ color: MUTE }} data-testid="compare-fine">{copy.fine}</p>}
      </div>
      </div>
    </SlideCard>
  );
}
