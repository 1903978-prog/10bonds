import type { TableKind } from "./schemaParse";
import { UNAPPROVED_LEGACY_TABLES } from "./schemaBaseline";

// The table register: one entry per table in schema "app" (docs/database-schema.txt). Read by scripts/schema-map.ts (builds docs/schema-map.md),
// scripts/schema-review.ts and lib/schemaGuard.test.ts. Rules: SCHEMA-CHECKLIST and TABLE-GATE in CLAUDE.md.
//  - purpose: one plain-English sentence;
//  - area: the part of the product it belongs to (AREAS below);
//  - kind: entity (main thing), list (closed list), link (joins two tables), log (history/audit), settings (key/value), cache (rebuildable copy);
//  - related: tables it works with (links in the database, or the table it is built from);
//  - approval: the DEC-#### in docs/decisions.md in which the owner approved the table, or null when no approval is recorded. Never invent one:
//    null is listed in docs/schema-map.md as "no recorded approval" until the owner decides;
//  - plannedUse: only for a table no code touches yet (SCHEMA-CHECKLIST f);
//  - isNew: true for tables made after 04 Dec 2026; the naming patterns are enforced for these only.

export const AREAS = [
  "Accounts and plans", "Privacy and usage", "Bond data and prices", "Credit research and ratings", "Bond efficiency and portfolios",
  "Risk premium", "Yield curves", "Brokers", "Guides and SEO", "E-mail", "Admin and operations",
] as const;
export type Area = (typeof AREAS)[number];

export type RegisterEntry = { purpose: string; area: Area; kind: TableKind; related: string[]; approval: string | null; plannedUse?: string; isNew?: boolean };

const r = (area: Area, kind: TableKind, purpose: string, related: string[] = []): RegisterEntry => ({ purpose, area, kind, related, approval: null });

export const REGISTER: Record<string, RegisterEntry> = {
  // Accounts and plans
  users: r("Accounts and plans", "entity", "One row per customer account: sign-in details, plan, terms accepted, newsletter choice and two-factor settings.", ["pro_access", "consents", "search_usage", "discount_codes", "trial_codes", "user_exclusions", "weekly_email_sends", "events"]),
  pro_access: r("Accounts and plans", "entity", "A customer's request for professional access, kept to check that Pro users are regulated professionals.", ["users"]),
  discount_codes: r("Accounts and plans", "entity", "Discount codes made by the admin, with the Stripe coupon behind each and who used it.", ["users"]),
  trial_codes: r("Accounts and plans", "entity", "One-month Premium trial codes made by the admin, redeemable once.", ["users"]),
  plan_features: r("Accounts and plans", "list", "Which features each plan (free, plus, premium, pro) includes.", ["plan_limits"]),
  plan_limits: r("Accounts and plans", "settings", "Search limits per plan, as key and value.", ["plan_features"]),
  user_exclusions: r("Accounts and plans", "entity", "Bonds and issuers a customer never wants to see in the portfolios built for them.", ["users"]),
  search_usage: r("Accounts and plans", "log", "One row per counted search, used for the weekly free-search allowance (kept 30 days).", ["users"]),
  // Privacy and usage
  consents: r("Privacy and usage", "log", "Proof of what a visitor or customer agreed to, with the exact text shown and the date.", ["users", "visitors"]),
  visitors: r("Privacy and usage", "entity", "One anonymous row per visitor (with consent): first and last visit, country and device, no IP address.", ["events", "consents"]),
  events: r("Privacy and usage", "log", "Usage statistics, recorded only with consent, kept 13 months.", ["visitors", "users"]),
  daily_counts: r("Privacy and usage", "log", "Anonymous daily page counts by kind, path and country.", []),
  correction_requests: r("Privacy and usage", "entity", "Corrections about a bond sent through the public form, with the sender's name and e-mail.", ["bond_credit_analysis"]),
  // Bond data and prices
  best_bonds: r("Bond data and prices", "cache", "The best bonds per horizon and risk level, rebuilt from the bond copy after each load so pages are fast.", []),
  bond_codes: r("Bond data and prices", "entity", "The short internal code given to each bond (by ISIN), so a bond keeps one code for life.", ["bond_code_counters"]),
  bond_code_counters: r("Bond data and prices", "settings", "The last number handed out for bond codes in each currency.", ["bond_codes"]),
  ytm_history: r("Bond data and prices", "log", "One yield per rated euro bond per day, for the weekly and monthly price-move figures (kept 120 days).", []),
  bond_price_weeks: r("Bond data and prices", "log", "Weekly lowest and highest yield of each bond, for the 52-week price high.", []),
  bond_daily_prices: r("Bond data and prices", "log", "Daily yield and indicative price of each bond, for the admin Price drops page (kept about 40 days).", []),
  bond_import_batches: r("Bond data and prices", "log", "One row per bonds spreadsheet imported by the admin, so the same file is not imported twice.", ["bond_import_rows"]),
  bond_import_rows: r("Bond data and prices", "entity", "The rows of an imported bonds spreadsheet, every column kept as received.", ["bond_import_batches"]),
  bond_import_settings: r("Bond data and prices", "settings", "Small settings of the bond import, as key and value.", []),
  settings: r("Bond data and prices", "settings", "Small values the app keeps for itself (for example the Stripe webhook key and one-time markers).", []),
  assessment_evidence: r("Bond data and prices", "log", "The published calculation behind each bond assessment, kept as evidence.", []),
  // Credit research and ratings
  bond_credit_analysis: r("Credit research and ratings", "entity", "The current credit analysis of each bond: ratings, recommendation and exclusion reason.", ["bond_credit_analysis_history"]),
  bond_credit_analysis_history: r("Credit research and ratings", "log", "Earlier versions of each bond's credit analysis, copied before it changes.", ["bond_credit_analysis"]),
  credit_reference_cases: r("Credit research and ratings", "entity", "Reference cases of issuers (with LEI) used to check the research results.", []),
  credit_research_jobs: r("Credit research and ratings", "entity", "The queue of bonds waiting for credit research, with priority, status and who claimed each.", ["credit_research_workers", "credit_research_runs"]),
  credit_research_runs: r("Credit research and ratings", "log", "One row per research attempt on a bond: worker, model, time and result.", ["credit_research_jobs", "credit_research_workers"]),
  credit_research_workers: r("Credit research and ratings", "entity", "The research workers (the Lenovo machine) that have connected, with their last sign of life.", ["credit_research_jobs", "credit_research_runs"]),
  credit_research_tokens: r("Credit research and ratings", "entity", "Hashed access tokens that let a research worker call the site.", []),
  credit_research_settings: r("Credit research and ratings", "settings", "Settings of credit research, as key and value.", []),
  credit_worker_kb: r("Credit research and ratings", "settings", "Knowledge texts given to the research worker, as key and value.", []),
  gpt_ratings: r("Credit research and ratings", "entity", "Ratings pasted back from the AI on the admin finder, one per bond, never shown to customers.", ["bond_runs"]),
  bond_runs: r("Credit research and ratings", "log", "History of each AI rating run on a bond: model, answer and whether it could be read.", ["gpt_ratings"]),
  llm_calls: r("Credit research and ratings", "log", "A count of AI calls per bond, used for the daily cap.", ["llm_settings"]),
  llm_settings: r("Credit research and ratings", "settings", "AI settings and skill texts, as key and value.", ["llm_calls"]),
  historical_default_probabilities: r("Credit research and ratings", "list", "Published default-rate tables by rating, currency and horizon, used as the reference for credit losses.", ["bes_bonds"]),
  // Bond efficiency and portfolios
  bes_runs: r("Bond efficiency and portfolios", "log", "One row per Bond Efficiency Score calculation run on a price batch.", ["bes_bonds", "pe_runs", "efficient_portfolio_holdings"]),
  bes_bonds: r("Bond efficiency and portfolios", "entity", "The result for each bond in a Bond Efficiency run: spreads, expected loss and score.", ["bes_runs"]),
  pe_runs: r("Bond efficiency and portfolios", "log", "One row per Portfolio Efficiency run (Methodology 5), built on a Bond Efficiency run.", ["bes_runs", "pe_positions"]),
  pe_positions: r("Bond efficiency and portfolios", "entity", "The 90 portfolio positions of a Portfolio Efficiency run with their bonds and net spread.", ["pe_runs"]),
  pe_reference_samples: r("Bond efficiency and portfolios", "log", "Net-spread samples of earlier price batches per position, used as a reference.", ["pe_runs"]),
  efficient_portfolio_snapshots: r("Bond efficiency and portfolios", "entity", "One published set of the 90 slider portfolios, swapped in as a whole.", ["efficient_portfolio_positions", "efficient_portfolio_holdings", "efficient_portfolio_jobs"]),
  efficient_portfolio_positions: r("Bond efficiency and portfolios", "entity", "The 90 positions (horizon and risk level) of a slider snapshot with their figures.", ["efficient_portfolio_snapshots"]),
  efficient_portfolio_holdings: r("Bond efficiency and portfolios", "entity", "The bonds held inside each slider portfolio of a snapshot.", ["efficient_portfolio_snapshots", "bes_runs", "bond_codes"]),
  efficient_portfolio_jobs: r("Bond efficiency and portfolios", "log", "The build jobs of slider snapshots, with status and log.", ["efficient_portfolio_snapshots"]),
  efficient_portfolio_migrations: r("Bond efficiency and portfolios", "log", "Record of one-time data migrations already applied to the slider tables.", []),
  portfolio_builds: r("Bond efficiency and portfolios", "log", "The nightly portfolio build: one row per run with time, memory and counts.", []),
  frontier_cache: r("Bond efficiency and portfolios", "cache", "Finished portfolio lists kept so a restart does not solve them again.", []),
  risk_band_config: r("Bond efficiency and portfolios", "settings", "The risk band table editable by the admin.", []),
  shortlists: r("Bond efficiency and portfolios", "entity", "Admin shortlists of bonds (lists of ISINs) with their bids.", []),
  shortlist_seeds: r("Bond efficiency and portfolios", "settings", "Markers that a one-time seed of the shortlists was done.", ["shortlists"]),
  // Risk premium
  risk_premium_versions: r("Risk premium", "entity", "Versions of the risk-premium curve (draft, active, retired) with the premiums and who approved them.", ["risk_calc_runs", "risk_spread_reviews", "risk_premium_audit"]),
  risk_premium_audit: r("Risk premium", "log", "Append-only record of every change to a risk-premium curve, with the reason.", ["risk_premium_versions"]),
  risk_calc_runs: r("Risk premium", "log", "One row per risk calculation over the bonds, naming the curve version used.", ["risk_premium_versions", "risk_calc_results"]),
  risk_calc_results: r("Risk premium", "entity", "The risk-adjusted yield of each bond in a risk calculation run.", ["risk_calc_runs", "risk_premium_versions"]),
  risk_spread_reviews: r("Risk premium", "log", "The admin's decision on a bond's spread, with note and the curve version.", ["risk_premium_versions"]),
  // Yield curves
  benchmark_curve: r("Yield curves", "entity", "Government yield curves (Bund, US Treasury) per day and maturity, used as the risk-free benchmark.", ["benchmark_imports"]),
  benchmark_imports: r("Yield curves", "log", "A log of each yield-curve download: when, how many rows new, changed or unchanged.", ["benchmark_curve"]),
  // Brokers
  broker_profiles: r("Brokers", "entity", "Broker profiles for the comparison pages.", ["broker_tariffs"]),
  broker_tariffs: r("Brokers", "entity", "Versioned broker tariffs (draft and approved) per country.", ["broker_profiles"]),
  broker_settings: r("Brokers", "settings", "Settings of the broker pages, as key and value.", []),
  // Guides and SEO
  seo_guides: r("Guides and SEO", "entity", "The public guides in each language, with text, status and reviewer.", ["seo_people", "seo_guide_log", "seo_guide_backups", "seo_shares"]),
  seo_guide_log: r("Guides and SEO", "log", "Status changes of each guide, with who and when.", ["seo_guides"]),
  seo_guide_backups: r("Guides and SEO", "log", "Saved earlier versions of a guide's text.", ["seo_guides"]),
  seo_shares: r("Guides and SEO", "log", "Where each guide was shared (channel and link) and whether it worked.", ["seo_guides"]),
  seo_people: r("Guides and SEO", "entity", "Authors and reviewers shown on guides, with their credentials.", ["seo_guides"]),
  seo_keywords: r("Guides and SEO", "entity", "Search keywords tracked per market, with volume, position and next action.", ["seo_keyword_history"]),
  seo_keyword_history: r("Guides and SEO", "log", "Position, clicks and impressions of each keyword over time.", ["seo_keywords"]),
  seo_backlinks: r("Guides and SEO", "entity", "Links from other sites to ours, with their quality and status.", []),
  seo_assessments: r("Guides and SEO", "entity", "SEO assessments of the site: overall score by market and date.", ["seo_criterion_results"]),
  seo_criterion_results: r("Guides and SEO", "entity", "The result of each criterion inside an SEO assessment.", ["seo_assessments"]),
  seo_manual: r("Guides and SEO", "entity", "Manual SEO ratings and overrides entered by the admin.", ["seo_assessments"]),
  seo_actions: r("Guides and SEO", "entity", "The SEO to-do list and the status of each action.", []),
  seo_opportunities: r("Guides and SEO", "entity", "SEO opportunities found (sites, directories, partners) and what happened to each.", []),
  seo_daily: r("Guides and SEO", "log", "Daily totals from Google and Bing search statistics.", ["seo_daily_stats"]),
  seo_daily_stats: r("Guides and SEO", "log", "Daily search-engine figures per source.", ["seo_daily"]),
  // E-mail
  weekly_email_sends: r("E-mail", "log", "Which customer got the weekly newsletter in which week, so nobody gets it twice.", ["users"]),
  email_log: r("E-mail", "log", "A log of sent e-mails with the address masked.", []),
  outreach: r("E-mail", "entity", "Outreach e-mail drafts to firms, never sent without the owner.", []),
  // Admin and operations
  refresh_requests: r("Admin and operations", "log", "Requests to refresh prices, picked up by the main data app (lm-op-model).", []),
};

// DEC-0007 (31 Dec 2026): the owner accepted the tables that existed before TABLE-GATE as the starting schema. Only those tables; a new table still needs its own approval.
for (const n of UNAPPROVED_LEGACY_TABLES) if (REGISTER[n] && !REGISTER[n].approval && !REGISTER[n].isNew) REGISTER[n].approval = "DEC-0007";
