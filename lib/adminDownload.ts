// The admin's two download buttons (29 Dec 2026). The owner's own admin only: the read-only test admin has admin
// powers for reading, which is not enough to take a copy of the whole database.
import { currentUser } from "./currentUser";

export async function canDownload(): Promise<boolean> {
  const u = await currentUser();
  return !!u?.isAdmin && !u.readOnly;
}
