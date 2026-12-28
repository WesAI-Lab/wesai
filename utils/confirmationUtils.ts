export type ConfirmationVariant = 'danger' | 'warning' | 'primary';

export interface ConfirmationOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ConfirmationVariant;
  onConfirm?: () => void | Promise<void>;
}

export interface NormalizedConfirmationOptions {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  variant: ConfirmationVariant;
  onConfirm?: () => void | Promise<void>;
}

export function normalizeConfirmationOptions(
  options: ConfirmationOptions
): NormalizedConfirmationOptions {
  const variant: ConfirmationVariant = options.variant ?? 'danger';
  const defaultConfirmLabel = variant === 'danger' ? 'Delete' : 'Confirm';

  return {
    title: options.title.trim() || 'Confirm action?',
    message: options.message.trim() || 'Are you sure you want to continue?',
    confirmLabel: options.confirmLabel?.trim() || defaultConfirmLabel,
    cancelLabel: options.cancelLabel?.trim() || 'Cancel',
    variant,
    onConfirm: options.onConfirm,
  };
}

export function canDismissConfirmation(isConfirming: boolean): boolean {
  return !isConfirming;
}

export function formatConfirmationError(
  error: unknown,
  fallback = 'Action failed. Please try again.'
): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message.trim();
  }
  if (typeof error === 'string' && error.trim()) {
    return error.trim();
  }
  return fallback;
}

export function truncateConfirmationLabel(text: string, maxLength = 96): string {
  const clean = text.trim();
  if (!clean) return '';
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
}

export function shouldConfirmClearInstruction(value: string): boolean {
  return value.trim().length > 0;
}
