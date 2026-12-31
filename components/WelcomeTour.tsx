
import React, { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronRight, Layers, Map, Check, Code2 } from 'lucide-react';
import clsx from 'clsx';
import { useDialogFocus } from '../hooks/useDialogFocus';

interface Step {
  targetId?: string;
  title: string;
  content: string;
  position?: 'top' | 'bottom' | 'left' | 'right' | 'center';
  showStarterActions?: boolean;
}

const TOUR_STEPS: Step[] = [
  {
    title: 'Welcome to WesAI',
    content:
      'Your workspace for deep reasoning, structured data analysis, and live browser sandboxes. Here is a quick 60-second look at the core flow.',
    position: 'center',
  },
  {
    targetId: 'tour-input-container',
    title: 'The Command Capsule',
    content:
      'Type prompts, paste code or CSVs, or drag-and-drop documents and images right here. Type / for quick commands.',
    position: 'top',
  },
  {
    targetId: 'tour-skills-trigger',
    title: 'Skills & Auto Mode',
    content:
      'Pick from 14 sandbox-ready built-in skills—including Interactive UI & Tool Builder, Sandbox App Builder (app.manifest.json), and Data & Spreadsheet Analyst—or switch on Auto so WesAI picks per turn.',
    position: 'top',
  },
  {
    targetId: 'tour-mode-selector',
    title: 'Multimodal Engine',
    content:
      'Click the + menu to switch modes across Standard Chat, Deep Reasoning (Think), cited Web Search, Image Generation, Video Analysis, or Live Voice.',
    position: 'top',
  },
  {
    targetId: 'tour-sidebar',
    title: 'History, Projects & Artifacts',
    content:
      'Your threads, saved HTML/React artifacts, reusable templates, and account-isolated memory stay organized here across sessions.',
    position: 'right',
  },
  {
    title: 'Ready for Your First Sandbox Run',
    content:
      'Jump straight into a runnable HTML tool starter, browse all 14 built-in skills, or finish and explore at your own pace.',
    position: 'center',
    showStarterActions: true,
  },
];

interface WelcomeTourProps {
  onComplete: () => void;
  isOpen: boolean;
  onStartStarterSkill?: () => void;
  onOpenSkillsLibrary?: () => void;
}

const WelcomeTour: React.FC<WelcomeTourProps> = ({
  onComplete,
  isOpen,
  onStartStarterSkill,
  onOpenSkillsLibrary,
}) => {
  const [currentStep, setCurrentStep] = useState(0);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const [windowSize, setWindowSize] = useState({ w: 0, h: 0 });
  const [tooltipSize, setTooltipSize] = useState({ w: 320, h: 0 });
  const tooltipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      setCurrentStep(0);
    }
  }, [isOpen]);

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

  const handleNext = useCallback(() => {
    if (isLastStep) {
      onComplete();
    } else {
      setCurrentStep((prev) => prev + 1);
    }
  }, [isLastStep, onComplete]);

  const handleBack = useCallback(() => {
    if (currentStep > 0) {
      setCurrentStep((prev) => prev - 1);
    }
  }, [currentStep]);

  useEffect(() => {
    if (!isOpen) return;
    const handleArrowKeys = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleBack();
      }
    };
    window.addEventListener('keydown', handleArrowKeys);
    return () => window.removeEventListener('keydown', handleArrowKeys);
  }, [isOpen, handleNext, handleBack]);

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
          <div 
            className="absolute transition-all duration-300 ease-out motion-reduce:transition-none"
            style={getTooltipStyle()}
          >
             <div
               ref={tooltipRef}
               tabIndex={-1}
               role="dialog"
               aria-modal="true"
               aria-labelledby="tour-step-title"
               className="modal-surface w-[min(340px,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-200 motion-reduce:animate-none outline-none"
             >
                
                {/* Header Icon Area */}
                <div className="shrink-0 bg-accent-gradient-soft p-6 pb-4 border-b border-zinc-100 dark:border-white/5">
                    <div className="flex items-start justify-between">
                        <div className="p-2 rounded-lg bg-white dark:bg-white/10 shadow-sm text-accent-ink">
                             <Map size={20} aria-hidden="true" />
                        </div>
                        <button 
                            type="button"
                            onClick={onComplete} 
                            className="p-1 rounded-md text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors"
                            aria-label="Close tour"
                        >
                            <X size={16} aria-hidden="true" />
                        </button>
                    </div>
                    <p className="mt-3 text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                      Step {currentStep + 1} of {TOUR_STEPS.length}
                    </p>
                    <h2 id="tour-step-title" className="mt-1 text-lg font-bold text-zinc-900 dark:text-white leading-tight">
                        {step.title}
                    </h2>
                </div>

                {/* Content */}
                <div className="p-6 pt-4 overflow-y-auto min-h-0 custom-scrollbar space-y-4" aria-live="polite" aria-atomic="true">
                    <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                        {step.content}
                    </p>

                    {step.showStarterActions && (onStartStarterSkill || onOpenSkillsLibrary) && (
                      <div className="flex flex-col gap-2 pt-1">
                        {onStartStarterSkill && (
                          <button
                            type="button"
                            onClick={() => {
                              onComplete();
                              onStartStarterSkill();
                            }}
                            className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg bg-accent-gradient px-3.5 py-2 text-xs font-semibold hover:opacity-90 transition-opacity"
                          >
                            <Code2 size={14} aria-hidden="true" />
                            <span>Start Interactive Tool Builder</span>
                          </button>
                        )}
                        {onOpenSkillsLibrary && (
                          <button
                            type="button"
                            onClick={() => {
                              onComplete();
                              onOpenSkillsLibrary();
                            }}
                            className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.08] transition-colors"
                          >
                            <Layers size={14} aria-hidden="true" />
                            <span>Browse 14 Built-in Skills</span>
                          </button>
                        )}
                      </div>
                    )}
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
                                        ? "bg-accent-gradient w-3" 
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
