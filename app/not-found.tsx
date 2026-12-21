import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl rounded-lg border border-line bg-white p-8 text-center">
      {/* React puts these in the page head; the not-found page cannot export metadata. */}
      <title>Page not found · 10BONDS</title>
      <meta name="robots" content="noindex" />
      <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="mt-3 text-mute">This address does not exist on 10BONDS.</p>
      <Link href="/" className="mt-6 inline-block rounded-full bg-accent px-5 py-2.5 text-[15px] font-medium text-white">
        Find bonds
      </Link>
    </div>
  );
}
