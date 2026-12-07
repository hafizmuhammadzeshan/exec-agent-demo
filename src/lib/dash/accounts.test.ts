import { describe, expect, it } from "vitest";
import { accountResolver, mailboxKeyOf } from "./accounts";

const KEY = `mbx${"a1".repeat(13)}`;

describe("mailboxKeyOf", () => {
  it("finds an extra account's key in its ids, and nothing in the main accounts' ids", () => {
    expect(mailboxKeyOf(`${KEY}~19a2b3c4d5e6f708`)).toBe(KEY);
    expect(mailboxKeyOf(`outlook:${KEY}~AAMkAD=`)).toBe(KEY);
    expect(mailboxKeyOf("gmail:19a2b3c4d5e6f708")).toBeNull();
    expect(mailboxKeyOf("outlook:AAMkADAwATM0MDAAMi1h~x")).toBeNull();
    expect(mailboxKeyOf("mbxshort~1")).toBeNull();
    expect(mailboxKeyOf(null)).toBeNull();
  });
});

describe("accountResolver", () => {
  it("labels nothing while there is one mailbox", () => {
    expect(accountResolver([])).toBeUndefined();
    expect(accountResolver(null)).toBeUndefined();
  });

  it("names the extra account, or the main one by its source", () => {
    const of = accountResolver([{ key: KEY, email: "work@acme.com" }])!;
    expect(of("outlook", `outlook:${KEY}~m1`)).toBe("work@acme.com");
    expect(of(null, "r1", `${KEY}~t1`)).toBe("work@acme.com");
    expect(of("gmail", "gmail:m2")).toBe("main Google account");
    expect(of("outlook_calendar", "ev3")).toBe("main Outlook account");
    expect(of("twenty", "task-1")).toBeUndefined();
    expect(of(null, "m4")).toBeUndefined();
    expect(of("outlook", `mbx${"z".repeat(26)}~m5`)).toBe("an account that was removed");
  });
});
