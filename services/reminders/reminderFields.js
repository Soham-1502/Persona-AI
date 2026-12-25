import { ApiError, text } from "@/lib/api";

const PRIORITIES = ["low", "medium", "high"];
const STATUSES = ["pending", "completed"];

/** Picks and checks the fields a user may set. Owner, type and deletion flags are never taken from the request. */
export function reminderFields(body, { partial = false } = {}) {
  const fields = {};
  if (!partial || body.title !== undefined) fields.title = text(body.title, "Title", { max: 200 });
  if (!partial || body.date !== undefined) {
    const date = new Date(body.date ?? "");
    if (Number.isNaN(date.getTime())) throw new ApiError(400, "A valid date is required");
    fields.date = date;
  }
  if (body.module !== undefined) fields.module = text(body.module, "Module", { max: 100, required: false }) || "General";
  if (body.description !== undefined) {
    fields.description = text(body.description, "Description", { max: 2000, required: false });
  }
  if (body.priority !== undefined) {
    if (!PRIORITIES.includes(body.priority)) throw new ApiError(400, "Invalid priority");
    fields.priority = body.priority;
  }
  if (partial && body.status !== undefined) {
    if (!STATUSES.includes(body.status)) throw new ApiError(400, "Invalid status");
    fields.status = body.status;
    fields.completedAt = body.status === "completed" ? new Date() : null;
  }
  return fields;
}
