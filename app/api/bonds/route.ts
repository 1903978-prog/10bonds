import { answer } from "@/lib/bondsAnswer";

export const dynamic = "force-dynamic";

// The answer itself lives in lib/bondsAnswer.ts.
export const GET = (req: Request) => answer(req);
