import type { Topic } from "./comparisons";
import type { Locale } from "./locales";

// Shared guide shapes (leaf module, no imports of guide content): lets the seed files and their registry avoid importing each other.
export type SeedGuide = {
  locale: Locale;
  topic: Topic; // shared by the language versions of the same guide
  slug: string;
  title: string;
  seoTitle: string;
  metaDescription: string;
  primaryKeyword: string;
  relatedKeywords: string[];
  relatedSlugs: string[];
  bodyHtml: string;
  group?: string; // translation group when it differs from the topic
  status?: "draft" | "published"; // outline drafts, or the owner's own approved articles; default "review"
};
