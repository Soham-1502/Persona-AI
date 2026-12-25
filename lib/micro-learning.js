import { ApiError } from "@/lib/api";

export function videoIdField(value) {
  if (typeof value !== "string" || !/^[\w-]{11}$/.test(value)) throw new ApiError(400, "Invalid videoId");
  return value;
}
