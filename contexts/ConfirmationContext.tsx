import React, { createContext, useCallback, useContext, useRef, useState, ReactNode } from 'react';
import ConfirmationModal from '../components/ConfirmationModal';
import {
  ConfirmationOptions,
  NormalizedConfirmationOptions,
  canDismissConfirmation,
  formatConfirmationError,
  normalizeConfirmationOptions,
} from '../utils/confirmationUtils';

export type ConfirmFn = (options: ConfirmationOptions) => Promise<boolean>;

interface ConfirmationContextValue {
  confirm: ConfirmFn;
  isConfirmOpen: boolean;
}

interface ActiveConfirmationRequest {
  options: NormalizedConfirmationOptions;
  resolve: (confirmed: boolean) => void;
}

const ConfirmationContext = createContext<ConfirmationContextValue | undefined>(undefined);

export const ConfirmationProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [activeRequest, setActiveRequest] = useState<ActiveConfirmationRequest | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const activeRequestRef = useRef<ActiveConfirmationRequest | null>(null);
  const isConfirmingRef = useRef(false);

  const confirm = useCallback<ConfirmFn>((rawOptions) => {
    if (activeRequestRef.current) {
      return Promise.resolve(false);
    }
    const normalized = normalizeConfirmationOptions(rawOptions);
    return new Promise<boolean>((resolve) => {
      const request: ActiveConfirmationRequest = { options: normalized, resolve };
      activeRequestRef.current = request;
      isConfirmingRef.current = false;
      setErrorMessage(null);
      setIsConfirming(false);
      setActiveRequest(request);
    });
  }, []);

  const handleClose = useCallback(() => {
    if (!canDismissConfirmation(isConfirmingRef.current)) return;
    const current = activeRequestRef.current;
    activeRequestRef.current = null;
    setActiveRequest(null);
    setErrorMessage(null);
    current?.resolve(false);
  }, []);

  const handleConfirm = useCallback(async () => {
    const current = activeRequestRef.current;
    if (!current || isConfirmingRef.current) return;

    const handler = current.options.onConfirm;
    if (!handler) {
      activeRequestRef.current = null;
      setActiveRequest(null);
      setErrorMessage(null);
      current.resolve(true);
      return;
    }

    isConfirmingRef.current = true;
    setIsConfirming(true);
    setErrorMessage(null);

    try {
      await handler();
      isConfirmingRef.current = false;
      activeRequestRef.current = null;
      setIsConfirming(false);
      setActiveRequest(null);
      current.resolve(true);
    } catch (err) {
      isConfirmingRef.current = false;
      setIsConfirming(false);
      setErrorMessage(formatConfirmationError(err));
    }
  }, []);

  return (
    <ConfirmationContext.Provider value={{ confirm, isConfirmOpen: Boolean(activeRequest) }}>
      {children}
      <ConfirmationModal
        isOpen={Boolean(activeRequest)}
        onClose={handleClose}
        onConfirm={handleConfirm}
        title={activeRequest?.options.title ?? ''}
        message={activeRequest?.options.message ?? ''}
        confirmLabel={activeRequest?.options.confirmLabel}
        cancelLabel={activeRequest?.options.cancelLabel}
        variant={activeRequest?.options.variant}
        isConfirming={isConfirming}
        errorMessage={errorMessage}
      />
    </ConfirmationContext.Provider>
  );
};

export const useConfirm = (): ConfirmFn => {
  const context = useContext(ConfirmationContext);
  if (!context) {
    throw new Error('useConfirm must be used within a ConfirmationProvider');
  }
  return context.confirm;
};

export const useIsConfirmOpen = (): boolean => {
  const context = useContext(ConfirmationContext);
  if (!context) {
    throw new Error('useIsConfirmOpen must be used within a ConfirmationProvider');
  }
  return context.isConfirmOpen;
};
