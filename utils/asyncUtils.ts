
export interface RetryConfig {
  maxRetries?: number;
  baseDelay?: number;
  isRetryable?: (error: any) => boolean;
  signal?: AbortSignal;
  onRetry?: (attempt: number, delay: number, error: any) => void;
}

/**
 * Executes an async operation with exponential backoff retry logic.
 * 
 * @param operation The async function to execute.
 * @param config Configuration for retries.
 */
export const retryOperation = async <T>(
  operation: () => Promise<T>,
  config: RetryConfig = {}
): Promise<T> => {
  const {
    maxRetries = 3,
    baseDelay = 1000,
    isRetryable = () => true,
    signal,
    onRetry
  } = config;

  let lastError: any;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) {
      throw new Error("Aborted by user");
    }

    try {
      return await operation();
    } catch (error: any) {
      lastError = error;

      if (signal?.aborted) {
        throw new Error("Aborted by user");
      }

      // If it's the last attempt or the error isn't retryable, throw immediately
      if (attempt === maxRetries || !isRetryable(error)) {
        throw error;
      }

      // Calculate delay with exponential backoff
      const delay = baseDelay * Math.pow(2, attempt - 1);
      
      if (onRetry) {
        onRetry(attempt, delay, error);
      } else {
        console.warn(`Operation failed (Attempt ${attempt}/${maxRetries}). Retrying in ${delay}ms...`, error.message);
      }

      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }

  throw lastError || new Error("Operation failed after maximum retries.");
};
