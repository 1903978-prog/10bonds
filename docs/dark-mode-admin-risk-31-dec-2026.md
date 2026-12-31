# Admin pages in dark mode: risks found by reading the CSS only (31 Dec 2026)

Status: NOT VERIFIED in a browser. Admin pages need a signed-in admin session, which this review did not have. This list comes from reading
`app/globals.css` (the `html.dark` rules) and searching the components for colours that have no dark rule. Nothing below was changed.
Confirm each item with a signed-in admin in dark mode before fixing it (guessing is how a new bug appears).

## How dark mode works here
`html.dark` swaps the colour variables (ink, mute, line, canvas, accent, soft) and has a short list of overrides for fixed Tailwind colours.
A fixed colour with no override keeps its light value, so a pale box can end up under pale text.

## Covered by an override already
`bg-white`, `bg-[#f5f5f7]`, `bg-amber-50/100`, `bg-yellow-50/100`, `text-amber-700/800/900`, `border-amber-300/400`, yellow pills with `text-ink`,
and (added with this note's PR) red/green status text and tints, the gold chart marker, grey chart axis labels and the Bund/Treasury chart lines.

## Not covered: pale backgrounds that may sit under light text in dark mode (highest risk)
| Class | Where |
|---|---|
| `bg-slate-50` | `components/BesAdmin.tsx`, `components/PortfolioEfficiencyAdmin.tsx` |
| `bg-gray-100` | `components/CreditAnalysisPanel.tsx` |
| `bg-sky-50` | `components/DiscountCodeAdmin.tsx` |
| `bg-blue-50` with `text-blue-800` | `components/seo/admin/ui.tsx` (SEO admin tabs) |
| `bg-orange-100` with `text-orange-900` | `components/Spread.tsx` |

## Lower risk
- `bg-yellow-400/500` in `components/AdminTuner.tsx`: bright on purpose, the text on it should be dark. Check the text colour.
- `text-[#d97706]` in `components/UsTreasuryAdmin.tsx`: orange on dark, about 6:1, fine.
- `bg-red-500` / `bg-emerald-500` bars in `components/LegalRiskAdmin.tsx`: solid bars, fine if no text sits on them.
- Charts using a colour passed in as a prop (for example `UsTreasuryAdmin`, `BundAdmin`): lines were lifted for `#0a66c2` and `#b91c1c` only; other `color:` values were not reviewed.

## Suggested way to close this
One signed-in pass in dark mode at 390 and 1400 px over every `/admin/*` page, running axe (as `scripts/page-check.mjs` does) and saving a screenshot per page.
The five rows above are the first to look at.
