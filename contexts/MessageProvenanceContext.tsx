import React, { createContext, useContext, useMemo } from 'react';

export interface MessageProvenance {
  sessionId?: string;
  messageId?: string;
}

const MessageProvenanceContext = createContext<MessageProvenance>({});

export const MessageProvenanceProvider: React.FC<{
  sessionId?: string;
  messageId?: string;
  children: React.ReactNode;
}> = ({ sessionId, messageId, children }) => {
  const value = useMemo<MessageProvenance>(
    () => ({ sessionId, messageId }),
    [sessionId, messageId]
  );
  return (
    <MessageProvenanceContext.Provider value={value}>
      {children}
    </MessageProvenanceContext.Provider>
  );
};

export function useMessageProvenance(): MessageProvenance {
  return useContext(MessageProvenanceContext);
}
