import type { Metadata } from "next";
import LinkChunkAnchor from "@/components/LinkChunkAnchor";
import TermsText from "@/components/TermsText";
import { OG_IMAGES } from "@/lib/ogImage";

export const metadata: Metadata = {
  title: "Terms of Use and Risk Disclosure · 10BONDS",
  description: "Terms of use of 10BONDS and the main risks of investing in bonds. 10BONDS is an information and comparison tool, not investment advice.",
  alternates: { canonical: "/terms" },
  openGraph: { images: OG_IMAGES, title: "Terms of Use and Risk Disclosure · 10BONDS", description: "Terms of use of 10BONDS and the main risks of investing in bonds. 10BONDS is an information and comparison tool, not investment advice.", url: "/terms" },
};

export default function Terms() {
  return (
    <article className="mx-auto max-w-6xl rounded-lg border border-line bg-white p-7 sm:p-10">
      <h1 className="mb-6 text-3xl font-semibold tracking-tight">Terms of Use and Risk Disclosure</h1>
      <TermsText />
    <LinkChunkAnchor />
    </article>
  );
}
