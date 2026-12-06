"use client";

import { useCallback, useEffect, useState } from "react";

type Row = { code: string; email: string | null; percentOff: number | null; months: number; createdAt: string; usedAt: string | null };

/** Make a shareable discount code for a new customer: pick the % and the months, get a code to send. One use, first purchase only. */
export default function DiscountCodeAdmin() {
  const [percent, setPercent] = useState(20);
  const [months, setMonths] = useState(3);
  const [made, setMade] = useState("");
  const [state, setState] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const load = useCallback(() => {
    fetch("/api/admin/discount-codes", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => j?.codes && setRows(j.codes)).catch(() => {});
  }, []);
  useEffect(load, [load]);
  async function make() {
    setState("working"); setMade("");
    const r = await fetch("/api/admin/discount-codes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "percent", value: percent, months }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (r?.ok && j.code) { setMade(j.code); setState(j.note ?? ""); load(); } else setState(j.error ?? "Error");
  }
  const inp = "rounded-lg border border-line px-2 py-1 text-[12px]";
  const open = rows.filter((x) => !x.email);
  return (
    <div className="mb-3 rounded-lg border border-line bg-white p-4" data-testid="discount-admin">
      <h2 className="text-sm font-semibold">Discount code for a new customer</h2>
      <p className="text-[11px] text-mute">Choose the percent and how many months it lasts, then press Make code and send the code. It works once, on a first purchase, and is entered on the Stripe checkout page.</p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
        <label className="flex items-center gap-1"><input type="number" min={1} max={100} className={`${inp} w-16`} value={percent} onChange={(e) => setPercent(Number(e.target.value))} />% off</label>
        <label className="flex items-center gap-1">for <input type="number" min={1} max={36} className={`${inp} w-16`} value={months} onChange={(e) => setMonths(Number(e.target.value))} /> months</label>
        <button onClick={make} disabled={state === "working"} className="rounded-full bg-ink px-3 py-1 text-white">Make code</button>
        {made && (
          <>
            <code className="rounded bg-sky-50 px-2 py-1 text-[13px] font-semibold" data-testid="discount-made">{made}</code>
            <button onClick={() => navigator.clipboard?.writeText(made).then(() => setState("Copied")).catch(() => {})} className="rounded-full border border-line px-3 py-1">Copy</button>
          </>
        )}
        <span className="text-mute">{state === "working" ? "Making…" : state}</span>
      </div>
      {open.length > 0 && (
        <ul className="mt-3 space-y-0.5 text-[11px] text-mute">
          {open.slice(0, 10).map((x) => <li key={x.code}><code>{x.code}</code> · {x.percentOff ?? "?"}% for {x.months} months · {x.usedAt ? "used" : "not used yet"}</li>)}
        </ul>
      )}
    </div>
  );
}
