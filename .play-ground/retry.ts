export interface RetryOptions {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

const DEFAULT_OPTIONS: RetryOptions = {
  maxAttempts: 3,
  baseDelayMs: 150,
  maxDelayMs: 2000,
};

/**
 * Runs an async operation with exponential backoff.
 * TODO: cap computed delay at options.maxDelayMs.
 */
export async function withRetry<T>(
  task: () => Promise<T>,
  partialOptions: Partial<RetryOptions> = {}
): Promise<T> {
  const options: RetryOptions = { ...DEFAULT_OPTIONS, ...partialOptions };
  let lastError: unknown;

  for (let attempt = 1; attempt <= options.maxAttempts; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      if (attempt === options.maxAttempts) {
        break;
      }
      const delayMs = options.baseDelayMs * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw lastError;
}
