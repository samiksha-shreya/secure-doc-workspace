/** An error whose message is safe to show to the person using the app. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const notFound = () =>
  new ApiError(404, "This document doesn't exist, or you don't have access to it.");
