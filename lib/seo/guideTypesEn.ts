import type { KcSection } from "./knowledge";

export type EnGuide = { slug: string; group: string; section: KcSection; title: string; seoTitle: string; metaDescription: string; primaryKeyword: string; bodyHtml: string; published?: string; updated?: string; relatedKeywords?: string[]; revisions?: { date: string; note: string }[] };
