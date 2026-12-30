import type { Attachment } from '../types';
import { getCurrentUserIdToken } from './authService';

export type DecisionQuestionType = 'noul' | 'choice' | 'score';

export interface NoulQuestionSpec {
  type: 'noul';
  instructions: string;
  criteria?: {
    true_description?: string;
    false_description?: string;
  };
}

export interface ChoiceQuestionSpec {
  type: 'choice';
  instructions: string;
  criteria: Record<string, string>;
}

export interface ScoreQuestionSpec {
  type: 'score';
  instructions: string;
  criteria: string[];
}

export type DecisionQuestionSpec =
  | NoulQuestionSpec
  | ChoiceQuestionSpec
  | ScoreQuestionSpec;

export interface NoulDecisionOutcome {
  type: 'noul';
  noul: number;
  confidence: number;
}

export interface ChoiceDecisionOutcome {
  type: 'choice';
  choice: string;
  confidence: number;
  probabilities?: Record<string, number>;
}

export interface ScoreDecisionOutcome {
  type: 'score';
  score: number | string;
  confidence: number;
  probabilities?: Record<string, number>;
  legend?: Record<string, string>;
}

export type DecisionOutcome =
  | NoulDecisionOutcome
  | ChoiceDecisionOutcome
  | ScoreDecisionOutcome;

export interface EvaluateDecisionResponse {
  model: string;
  latencyMs: number;
  decisions: Record<string, DecisionOutcome>;
}

export interface BatchDecisionItemInput {
  id: string;
  label: string;
  input: string;
}

export interface BatchDecisionItemResult {
  id: string;
  label: string;
  ok: boolean;
  decisions?: Record<string, DecisionOutcome>;
  latencyMs: number;
  error?: string;
}

export interface EvaluateDecisionBatchResponse {
  model: string;
  totalLatencyMs: number;
  results: BatchDecisionItemResult[];
}

export async function evaluateDecision(params: {
  input: string;
  attachments?: Attachment[];
  questions: Record<string, DecisionQuestionSpec>;
}): Promise<EvaluateDecisionResponse> {
  const idToken = await getCurrentUserIdToken();
  const response = await fetch('/api/gemini/decide', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    },
    body: JSON.stringify({
      input: params.input,
      attachments: params.attachments ?? [],
      questions: params.questions,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof payload?.error === 'string' && payload.error
        ? payload.error
        : `Decision evaluation failed (${response.status}).`
    );
  }

  return payload as EvaluateDecisionResponse;
}

export async function evaluateDecisionBatch(params: {
  items: BatchDecisionItemInput[];
  questions: Record<string, DecisionQuestionSpec>;
}): Promise<EvaluateDecisionBatchResponse> {
  const idToken = await getCurrentUserIdToken();
  const response = await fetch('/api/gemini/decide/batch', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    },
    body: JSON.stringify({
      items: params.items,
      questions: params.questions,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      typeof payload?.error === 'string' && payload.error
        ? payload.error
        : `Batch evaluation failed (${response.status}).`
    );
  }

  return payload as EvaluateDecisionBatchResponse;
}
