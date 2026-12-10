import { assertSuccess, record, text } from "./contracts";
import { getSessionGeneration } from "./client";
const pending = new Set<string>();
export async function confirmedMutation(
  key: string,
  execute: () => Promise<unknown>,
) {
  const identity = getSessionGeneration() + ":" + key;
  if (pending.has(identity))
    throw new Error("A save is already in progress for this record.");
  pending.add(identity);
  try {
    const value = await execute();
    assertSuccess(value);
    if (value === true || (typeof value === "number" && value > 0)) {
      return value;
    }
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (
        /^(true|yes|ok|success|saved|updated)$/i.test(trimmed) ||
        /success|shifted|saved|updated|completed/i.test(trimmed) ||
        (Number(trimmed) > 0 && Number.isInteger(Number(trimmed)))
      ) {
        return value;
      }
    }
    const row = record(value),
      nested = record(row.data);
    const confirmed = (item: Record<string, unknown>) =>
      item.success === true ||
      item.success === "true" ||
      item.success === 1 ||
      item.status === true ||
      item.status === "true" ||
      item.status === 1 ||
      [200, 201].includes(
        Number(item.status_code ?? item.statusCode ?? item.status ?? item.code),
      ) ||
      /^(SUCCESS|OK|SAVED|UPDATED|TRUE|YES)$/i.test(text(item, "status")) ||
      /success|shifted|saved|updated|completed|added|created|ok/i.test(
        text(item, "status", "message", "response", "result"),
      ) ||
      (Number.isInteger(Number(item.id)) && Number(item.id) >= 0) ||
      (Number.isInteger(Number(item.data)) && Number(item.data) >= 0) ||
      (Number.isInteger(Number(item.count)) && Number(item.count) >= 0) ||
      (Number.isInteger(Number(item.affectedRows)) && Number(item.affectedRows) >= 0) ||
      (Object.keys(item).length > 0 && !item.error && item.success !== false && item.status !== false);
    if (!confirmed(row) && !confirmed(nested))
      throw new Error(
        "The server did not confirm this save. Refresh records before retrying.",
      );
    return value;
  } finally {
    pending.delete(identity);
  }
}
