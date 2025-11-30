import React, { memo } from 'react';
import WesAILogo from './WesAILogo';

/**
 * The animated Avatar icon used in the chat stream.
 * Extracted to separate file for cleaner ChatMessage component.
 */
const WesAIIcon = () => (
    <div className="flex items-center justify-center pt-1 animate-in fade-in duration-500 gpu-accelerated">
       <WesAILogo variant="icon" size="small" />
    </div>
);

export default memo(WesAIIcon);