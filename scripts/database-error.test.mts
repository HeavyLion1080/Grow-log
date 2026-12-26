import { describe, expect, it } from "vitest";
import { databaseReason } from "./database-error.mts";

const failed = (cause?: Error) => new Error("Failed query: insert into events\nparams: a,b", { cause });

describe("databaseReason", () => {
  it("gives the database's reason, not the query", () => {
    expect(databaseReason(failed(new Error('violates check constraint "events_note_has_text"')))).toBe(
      'violates check constraint "events_note_has_text"',
    );
  });
  it("adds the constraint if the reason doesn't name it", () => {
    const cause = Object.assign(new Error("refused"), { constraint: "rooms_name_unique" });
    expect(databaseReason(failed(cause))).toBe("refused (rooms_name_unique)");
  });
  it("never prints the query, and keeps any other error as it is", () => {
    expect(databaseReason(failed())).toBe("a query failed");
    expect(databaseReason(new Error("Connection ended"))).toBe("Connection ended");
    expect(databaseReason("odd")).toBe("odd");
  });
});
