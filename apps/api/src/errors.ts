export type ErrorCode =
  | "validation_error"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "category_name_taken"
  | "default_category"
  | "method_not_allowed"
  | "payload_too_large"
  | "too_many_streams"
  | "internal_error";

const STATUS: Record<ErrorCode, number> = {
  validation_error: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  method_not_allowed: 405,
  category_name_taken: 409,
  default_category: 409,
  payload_too_large: 413,
  internal_error: 500,
  too_many_streams: 503,
};

/** An error whose message is safe to show to a person as-is. */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = STATUS[code];
  }
}

export const validation = (message: string) => new AppError("validation_error", message);
export const notFound = (message: string) => new AppError("not_found", message);

export const INTERNAL_MESSAGE = "Something went wrong.";

export function errorBody(code: ErrorCode, message: string) {
  return { error: { code, message } };
}
