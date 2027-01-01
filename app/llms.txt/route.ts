import { buildLlmsTxt } from "@/lib/seo/llms";

// Built per request, not at build time: the links use the live SITE_URL (a build without it wrote the fly.dev address into every link).
export const dynamic = "force-dynamic";

export function GET() {
  return new Response(buildLlmsTxt(), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
