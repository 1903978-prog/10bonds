"use client";

import { useEffect, useState } from "react";
import type { PromoConfig } from "@/lib/promo";

/** Promo box: on/off, percent off the first month, start and end (UTC). Saved with the button. */
export default function PromoAdmin() {
  const [c, setC] = useState<PromoConfig | null>(null);
  const [state, setState] = useState("");
  useEffect(() => {
    fetch("/api/admin/promo", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => j?.promo && setC(j.promo)).catch(() => {});
  }, []);
  if (!c) return null;
  const inp = "rounded-lg border border-line px-2 py-1 text-[12px]";
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  // The year is taken from the current start date; the admin only picks day and month, and how many days the promo lasts.
  const start = new Date(c.startsAt);
  const year = start.getUTCFullYear();
  const days = Math.max(1, Math.round((Date.parse(c.endsAt) - Date.parse(c.startsAt)) / 86_400_000));
  const setStart = (month: number, day: number, n: number) => {
    const from = Date.UTC(year, month, day);
    setC({ ...c, startsAt: new Date(from).toISOString().replace(".000", ""), endsAt: new Date(from + n * 86_400_000 - 3_601_000).toISOString().replace(".000", "") });
  };
  async function save() {
    setState("saving");
    const r = await fetch("/api/admin/promo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ promo: c }) }).catch(() => null);
    setState(r?.ok ? "saved" : "error");
  }
  return (
    <div className="mb-3 rounded-lg border border-line bg-white p-4" data-testid="promo-admin">
      <h2 className="text-sm font-semibold">Halloween 2026 promo</h2>
      <p className="text-[11px] text-mute">Percent off the first month of Plus, Premium and Pro, shown crossed out on the Plans page and applied by Stripe. Pick the start day and month and how many days it lasts; it ends at the end of the last day (Rome time).</p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
        <label className="flex items-center gap-1"><input type="checkbox" checked={c.enabled} onChange={(e) => setC({ ...c, enabled: e.target.checked })} /> On</label>
        <label className="flex items-center gap-1"><input type="number" min={1} max={99} className={`${inp} w-16`} value={c.percent} onChange={(e) => setC({ ...c, percent: Number(e.target.value) })} />% off</label>
        <label className="flex items-center gap-1">starts
          <select className={inp} value={start.getUTCDate()} onChange={(e) => setStart(start.getUTCMonth(), Number(e.target.value), days)}>{Array.from({ length: 31 }, (_, k) => <option key={k + 1} value={k + 1}>{k + 1}</option>)}</select>
          <select className={inp} value={start.getUTCMonth()} onChange={(e) => setStart(Number(e.target.value), start.getUTCDate(), days)}>{MONTHS.map((m, k) => <option key={m} value={k}>{m}</option>)}</select>
        </label>
        <label className="flex items-center gap-1">valid for <input type="number" min={1} max={365} className={`${inp} w-16`} value={days} onChange={(e) => setStart(start.getUTCMonth(), start.getUTCDate(), Math.max(1, Number(e.target.value) || 1))} /> days</label>
        <button onClick={save} className="rounded-full bg-ink px-3 py-1 text-white">Save</button>
        <span className="w-12 text-mute">{state === "saved" ? "Saved" : state === "error" ? "Error" : ""}</span>
      </div>
    </div>
  );
}
