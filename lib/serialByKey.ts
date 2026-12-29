// Runs jobs with the same key one after the other (jobs with different keys run side by side). In memory, one machine.
// Used where "read the count, then write a row" must not run twice at the same moment for one account (daily search allowance).
const tails = new Map<string, Promise<unknown>>();

export function serialByKey<T>(key: string, job: () => Promise<T>): Promise<T> {
  const run = (tails.get(key) ?? Promise.resolve()).then(job, job);
  const tail = run.catch(() => {});
  tails.set(key, tail);
  void tail.then(() => { if (tails.get(key) === tail) tails.delete(key); });
  return run;
}
