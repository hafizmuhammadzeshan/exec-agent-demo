import type { Mailbox } from "@/types/dash";

/**
 * Which mailbox an item belongs to, once the owner has added more than one (ops/mailboxes). An
 * extra account's ids carry its key: "<key>~<id>", or "outlook:<key>~<id>" for a signal. An item
 * without a key is from the main Google or Outlook account.
 */
const KEY = /(?:^|:)(mbx[a-z0-9]{26})~/;

export function mailboxKeyOf(id: string | null | undefined): string | null {
  const m = id ? KEY.exec(id) : null;
  return m ? m[1]! : null;
}

const MAIN: Record<string, string> = {
  gmail: "main Google account",
  google_calendar: "main Google account",
  outlook: "main Outlook account",
  outlook_calendar: "main Outlook account",
};

/** The account's address (or "main Google account"); undefined for an item that isn't mail or calendar. */
export type AccountOf = (
  source: string | null | undefined,
  ...ids: (string | null | undefined)[]
) => string | undefined;

/** Undefined while there are no extra accounts: with one mailbox, nothing needs a label. */
export function accountResolver(
  mailboxes: readonly Pick<Mailbox, "key" | "email">[] | null | undefined,
): AccountOf | undefined {
  if (!mailboxes?.length) return undefined;
  const byKey = new Map(mailboxes.map((m) => [m.key, m.email]));
  return (source, ...ids) => {
    for (const id of ids) {
      const key = mailboxKeyOf(id);
      if (key) return byKey.get(key) ?? "an account that was removed";
    }
    return source ? MAIN[source] : undefined;
  };
}
