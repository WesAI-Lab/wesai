import { AppMode } from '../types';
import { createAbortError, isAbortError } from './runtimeReliability';

export type AiExecutionRoute = 'remote' | 'local' | 'local_fallback';

export function isLoopbackHostname(hostname?: string | null): boolean {
  const normalized = String(hostname || '').trim().toLowerCase();
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === '[::1]'
  );
}

export function isLocalInferenceOriginAllowed(): boolean {
  if (typeof window === 'undefined') return false;
  return isLoopbackHostname(window.location?.hostname);
}

export function isLocalPrimaryCapableMode(mode: AppMode): boolean {
  return mode === AppMode.CHAT || mode === AppMode.FAST || mode === AppMode.THINKING;
}

export function isLocalFallbackCapableMode(mode: AppMode): boolean {
  return isLocalPrimaryCapableMode(mode) || mode === AppMode.SEARCH;
}

export interface ExecuteWithLocalFallbackParams<T> {
  preferLocal: boolean;
  isOnline: boolean;
  allowLocalPrimary: boolean;
  allowLocalFallback: boolean;
  signal?: AbortSignal;
  runRemote: () => Promise<T>;
  runLocal: () => Promise<T>;
}

/**
 * Coordinates Gemini primary calls and local llama.cpp routing:
 * - When `preferLocal` (or offline) is set and local primary is supported, tries local first and falls back to Gemini.
 * - Otherwise runs Gemini first, and if Gemini fails (and caller has not aborted), automatically falls back to local AI when supported.
 * - Never runs local twice in a single request and never masks the original remote error if local fallback is unavailable.
 */
export async function executeWithLocalFallback<T>(
  params: ExecuteWithLocalFallbackParams<T>
): Promise<{ result: T; route: AiExecutionRoute }> {
  if (params.signal?.aborted) {
    throw createAbortError();
  }

  let localAttempted = false;
  const shouldTryLocalFirst =
    params.allowLocalPrimary && (params.preferLocal || !params.isOnline);

  if (shouldTryLocalFirst) {
    localAttempted = true;
    try {
      const result = await params.runLocal();
      return { result, route: 'local' };
    } catch (localError) {
      if (params.signal?.aborted || isAbortError(localError) || !params.isOnline) {
        throw localError;
      }
      // Fall through to remote Gemini route when online
    }
  }

  try {
    const result = await params.runRemote();
    return { result, route: 'remote' };
  } catch (remoteError) {
    if (
      params.signal?.aborted ||
      isAbortError(remoteError) ||
      !params.allowLocalFallback ||
      localAttempted
    ) {
      throw remoteError;
    }

    try {
      const result = await params.runLocal();
      return { result, route: 'local_fallback' };
    } catch {
      throw remoteError;
    }
  }
}

export function normalizeGeneratedChatTitle(rawTitle: string): string {
  return String(rawTitle || '')
    .split(/\r?\n/)[0]
    .replace(/^title\s*:\s*/i, '')
    .replace(/^["'`*#_\-\s]+|["'`*#_\.\!\?\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

export function parseMemorySuggestionList(
  rawText: string,
  existingMemories: readonly string[] = []
): string[] {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!cleaned) return [];

  let parsed: any = null;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const objMatch = cleaned.match(/\{[\s\S]*\}/);
    const arrMatch = cleaned.match(/\[[\s\S]*\]/);
    const slice = objMatch?.[0] || arrMatch?.[0];
    if (!slice) return [];
    try {
      parsed = JSON.parse(slice);
    } catch {
      return [];
    }
  }

  const rawList: unknown[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.suggestions)
      ? parsed.suggestions
      : [];

  const existingSet = new Set(
    existingMemories.map((m) => String(m || '').trim().toLowerCase()).filter(Boolean)
  );

  const seen = new Set<string>();
  const results: string[] = [];

  for (const item of rawList) {
    if (typeof item !== 'string') continue;
    const normalized = item.trim().slice(0, 180);
    if (normalized.length < 6) continue;
    const key = normalized.toLowerCase();
    if (existingSet.has(key) || seen.has(key)) continue;
    seen.add(key);
    results.push(normalized);
    if (results.length >= 3) break;
  }

  return results;
}
