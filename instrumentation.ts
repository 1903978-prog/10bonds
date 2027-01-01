// Runs once when the server starts (Node only): see instrumentation-node.ts.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    (await import("./lib/keepVary")).keepVaryTokens();
    await (await import("./instrumentation-node")).warmAtBoot();
  }
}
