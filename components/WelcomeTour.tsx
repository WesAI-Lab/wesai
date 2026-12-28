
import React, { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronRight, ChevronLeft, Map, Check } from 'lucide-react';
import clsx from 'clsx';
import { useDialogFocus } from '../hooks/useDialogFocus';

interface Step {
  targetId?: string;
  title: string;
  content: string;
  position?: 'top' | 'bottom' | 'left' | 'right' | 'center';
}

const TOUR_STEPS: Step[] = [
  {
    title: "Welcome to the Codex",
    content: "WesAI is your strategic partner for deep work. This interface is designed for high-velocity reasoning, content creation, and system building. Let's get you oriented.",
    position: 'center'
  },
  {
    targetId: 'tour-input-container',
    title: "The Command Capsule",
    content: "This is your primary interface. Type natural language commands, paste code, or drag-and-drop images and text files here to begin.",
    position: 'top'
  },
  {
    targetId: 'tour-mode-selector',
    title: "Multimodal Engine",
    content: "Click the '+' to switch specialized modes: Standard Chat, Deep Reasoning (Thinking), Image Generation, Video Analysis, or Web Search.",
    position: 'top'
  },
  {
    targetId: 'tour-sidebar',
    title: "Knowledge Base",
    content: "Your conversation history lives here. Create new threads for different projects or search through past insights. Data is synced securely.",
    position: 'right'
  },
  {
    targetId: 'tour-settings',
    title: "Account & Settings",
    content: "Manage your profile photo, switch between light and dark themes, customize instructions, export chats, or jump into Personal Intelligence.",
    position: 'right'
  }
];

interface WelcomeTourProps {
  onComplete: () => void;
  isOpen: boolean;
}

const WelcomeTour: React.FC<WelcomeTourProps> = ({ onComplete, isOpen }) => {
  const [currentStep, setCurrentStep] = useState(0);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const [windowSize, setWindowSize] = useState({ w: 0, h: 0 });
  const [tooltipSize, setTooltipSize] = useState({ w: 320, h: 0 });
  const tooltipRef = useRef<HTMLDivElement>(null);

  // Handle window resize to update spotlight
  useEffect(() => {
    const handleResize = () => {
        setWindowSize({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', handleResize);
    handleResize(); // Init
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Update rect when step changes or window resizes
  const updateRect = useCallback(() => {
    const step = TOUR_STEPS[currentStep];
    if (step.targetId) {
        const el = document.getElementById(step.targetId);
        if (el) {
            const rect = el.getBoundingClientRect();
            // Add a little padding
            const paddedRect = new DOMRect(
                rect.x - 4,
                rect.y - 4,
                rect.width + 8,
                rect.height + 8
            );
            setTargetRect(paddedRect);
            return;
        }
    }
    setTargetRect(null);
  }, [currentStep, windowSize]);

  useLayoutEffect(() => {
    if (isOpen) {
        // Small delay to ensure DOM is ready (e.g. sidebar transition)
        const timer = setTimeout(updateRect, 300); 
        return () => clearTimeout(timer);
    }
  }, [currentStep, isOpen, updateRect]);

  useLayoutEffect(() => {
    if (!isOpen || !tooltipRef.current) return;

    const updateTooltipSize = () => {
      if (!tooltipRef.current) return;
      const rect = tooltipRef.current.getBoundingClientRect();
      setTooltipSize({ w: rect.width, h: rect.height });
    };

    updateTooltipSize();
    window.addEventListener('resize', updateTooltipSize);
    return () => window.removeEventListener('resize', updateTooltipSize);
  }, [currentStep, isOpen, windowSize]);

  useDialogFocus(isOpen, tooltipRef, onComplete);

  if (!isOpen) return null;

  const step = TOUR_STEPS[currentStep];
  const isLastStep = currentStep === TOUR_STEPS.length - 1;

  const handleNext = () => {
    if (isLastStep) {
        onComplete();
    } else {
        setCurrentStep(prev => prev + 1);
    }
  };

  const handleBack = () => {
    if (currentStep > 0) {
        setCurrentStep(prev => prev - 1);
    }
  };

  // Calculate Tooltip Position
  const getTooltipStyle = () => {
    if (!targetRect || step.position === 'center') {
        return {
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
        };
    }

    const margin = 16;
    let top = 0;
    let left = 0;

    switch (step.position) {
        case 'top':
            top = targetRect.top - margin - tooltipSize.h;
            left = targetRect.left + (targetRect.width / 2);
            left -= tooltipSize.w / 2;
            break;
        case 'bottom':
            top = targetRect.bottom + margin;
            left = targetRect.left + (targetRect.width / 2);
            left -= tooltipSize.w / 2;
            break;
        case 'left':
            top = targetRect.top + (targetRect.height / 2);
            top -= tooltipSize.h / 2;
            left = targetRect.left - margin - tooltipSize.w;
            break;
        case 'right':
            top = targetRect.top + (targetRect.height / 2);
            top -= tooltipSize.h / 2;
            left = targetRect.right + margin;
            break;
    }

    const maxTop = Math.max(margin, window.innerHeight - tooltipSize.h - margin);
    const maxLeft = Math.max(margin, window.innerWidth - tooltipSize.w - margin);
    return {
      top: Math.min(Math.max(top, margin), maxTop),
      left: Math.min(Math.max(left, margin), maxLeft),
      transform: 'none',
    };
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] overflow-hidden">
      {/* SVG Spotlight Overlay */}
      <svg aria-hidden="true" focusable="false" className="absolute inset-0 w-full h-full pointer-events-none transition-all duration-500 ease-in-out">
        <defs>
          <mask id="tour-mask">
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {targetRect && (
              <rect
                x={targetRect.x}
                y={targetRect.y}
                width={targetRect.width}
                height={targetRect.height}
                rx="12"
                fill="black"
                className="transition-all duration-300 ease-in-out"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="rgba(0,0,0,0.65)"
          mask="url(#tour-mask)"
        />
        {/* Highlight Border */}
        {targetRect && (
             <rect
             x={targetRect.x}
             y={targetRect.y}
             width={targetRect.width}
             height={targetRect.height}
             rx="12"
             fill="none"
             stroke="rgba(52, 211, 153, 0.6)"
             strokeWidth="2"
             className="transition-all duration-300 ease-in-out"
           />
        )}
      </svg>

      {/* Interactive Tooltip Layer */}
      <div className="absolute inset-0 pointer-events-auto">
          {/* Click outside to skip? Maybe better to block interaction to force tour */}
          <div 
            className="absolute transition-all duration-500 ease-out"
            style={getTooltipStyle()}
          >
             <div
               ref={tooltipRef}
               tabIndex={-1}
               role="dialog"
               aria-modal="true"
               aria-labelledby="tour-step-title"
               className="modal-surface w-[min(320px,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-300 outline-none"
             >
                
                {/* Header Image/Icon Area */}
                <div className="shrink-0 bg-gradient-to-r from-[#34d399]/15 to-[#22d3ee]/15 p-6 pb-4 border-b border-zinc-100 dark:border-white/5">
                    <div className="flex items-start justify-between">
                        <div className="p-2 rounded-lg bg-white dark:bg-white/10 shadow-sm text-emerald-700 dark:text-[#34d399]">
                             <Map size={20} />
                        </div>
                        <button 
                            onClick={onComplete} 
                            className="text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors"
                            aria-label="Close tour"
                        >
                            <X size={16} />
                        </button>
                    </div>
                    <h2 id="tour-step-title" className="mt-4 text-lg font-bold text-zinc-900 dark:text-white leading-tight">
                        {step.title}
                    </h2>
                </div>

                {/* Content */}
                <div className="p-6 pt-4 overflow-y-auto min-h-0 custom-scrollbar" aria-live="polite" aria-atomic="true">
                    <span className="sr-only">Step {currentStep + 1} of {TOUR_STEPS.length}: {step.title}. </span>
                    <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                        {step.content}
                    </p>
                </div>

                {/* Footer Controls */}
                <div className="shrink-0 p-4 bg-zinc-50 dark:bg-black/20 flex items-center justify-between border-t border-zinc-100 dark:border-white/5">
                    <div className="flex gap-1">
                        {TOUR_STEPS.map((_, idx) => (
                            <div 
                                key={idx} 
                                className={clsx(
                                    "w-1.5 h-1.5 rounded-full transition-all duration-300",
                                    idx === currentStep 
                                        ? "bg-gradient-to-r from-[#34d399] to-[#22d3ee] w-3" 
                                        : "bg-zinc-300 dark:bg-zinc-700"
                                )}
                            />
                        ))}
                    </div>

                    <div className="flex items-center gap-2">
                        {currentStep > 0 && (
                            <button 
                                onClick={handleBack}
                                className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-white/5 transition-colors"
                            >
                                Back
                            </button>
                        )}
                        <button 
                            onClick={handleNext}
                            className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-zinc-900 dark:bg-white dark:text-black hover:opacity-90 transition-all shadow-sm"
                        >
                            {isLastStep ? 'Finish' : 'Next'}
                            {isLastStep ? <Check size={12} /> : <ChevronRight size={12} />}
                        </button>
                    </div>
                </div>

             </div>
          </div>
      </div>
    </div>,
    document.body
  );
};

export default WelcomeTour;
