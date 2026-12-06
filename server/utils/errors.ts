import { createError } from "h3";

export function fail(status: number, message: string, data?: Record<string, unknown>): never {
  throw createError({ statusCode: status, statusMessage: message.slice(0, 80), message, data });
}
