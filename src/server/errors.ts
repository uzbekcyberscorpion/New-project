/** Foydalanuvchiga ko'rsatiladigan biznes xatosi. */
export class AppError extends Error {
  constructor(
    public readonly code: AppErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export type AppErrorCode =
  | "VALIDATION"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "UNAUTHORIZED"
  | "CONFLICT"
  | "INSUFFICIENT_STOCK"
  | "CREDIT_LIMIT"
  | "INVALID_STATE"
  | "LOCKED";

export const notFound = (what: string) => new AppError("NOT_FOUND", `${what} topilmadi`);
export const invalid = (msg: string) => new AppError("VALIDATION", msg);
export const invalidState = (msg: string) => new AppError("INVALID_STATE", msg);
