"use client";

import { useEffect } from "react";

// Last-resort page when the root layout itself fails (app/error.tsx cannot catch that). It replaces the whole document, so it
// carries its own html/body and plain inline styles: nothing here depends on the site's CSS, fonts or data. The error is logged, never shown.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[global]", error.digest ?? "", error.message);
  }, [error]);
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif", background: "#f6f7f9", color: "#111827" }}>
        <title>Something went wrong · 10BONDS</title>
        <meta name="robots" content="noindex" />
        <main style={{ maxWidth: 520, margin: "15vh auto", padding: 32, background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, textAlign: "center" }}>
          <h1 style={{ fontSize: 24, fontWeight: 600, margin: 0 }}>Something went wrong</h1>
          <p style={{ marginTop: 12, color: "#6b7280" }}>10BONDS could not load this page. Please try again in a moment.</p>
          <div style={{ marginTop: 24, display: "flex", gap: 12, justifyContent: "center" }}>
            <button onClick={reset} style={{ border: 0, borderRadius: 999, background: "#0066cc", color: "#fff", padding: "10px 20px", fontSize: 15, fontWeight: 500, cursor: "pointer" }}>Try again</button>
            {/* A plain link on purpose: this page replaces the whole document, so next/link has no router to use. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" style={{ borderRadius: 999, background: "#eef0f3", color: "#111827", padding: "10px 20px", fontSize: 15, fontWeight: 500, textDecoration: "none" }}>Home</a>
          </div>
        </main>
      </body>
    </html>
  );
}
