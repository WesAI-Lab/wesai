
import React, { useState, useEffect, useLayoutEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronRight, ChevronLeft, Map, Check } from 'lucide-react';
import clsx from 'clsx';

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
    title: "Neural Imprint",
    content: "Configure your profile here. Add your own API key for privacy, switch themes, or set 'Custom Instructions' to mold the AI's persona to your specific needs.",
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
    let transform = '';

    // Basic positioning logic
    switch (step.position) {
        case 'top':
            top = targetRect.top - margin;
            left = targetRect.left + (targetRect.width / 2);
            transform = 'translate(-50%, -100%)';
            break;
        case 'bottom':
            top = targetRect.bottom + margin;
            left = targetRect.left + (targetRect.width / 2);
            transform = 'translate(-50%, 0)';
            break;
        case 'left':
            top = targetRect.top + (targetRect.height / 2);
            left = targetRect.left - margin;
            transform = 'translate(-100%, -50%)';
            break;
        case 'right':
            top = targetRect.top + (targetRect.height / 2);
            left = targetRect.right + margin;
            transform = 'translate(0, -50%)';
            break;
    }

    return { top, left, transform };
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] overflow-hidden">
      {/* SVG Spotlight Overlay */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none transition-all duration-500 ease-in-out">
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
             stroke="rgba(59, 130, 246, 0.5)"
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
             <div className="w-[320px] bg-white dark:bg-[#1a1a1a] rounded-2xl shadow-2xl border border-zinc-200 dark:border-white/10 overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-300">
                
                {/* Header Image/Icon Area */}
                <div className="bg-gradient-to-r from-blue-500/10 to-purple-500/10 p-6 pb-4 border-b border-zinc-100 dark:border-white/5">
                    <div className="flex items-start justify-between">
                        <div className="p-2 rounded-lg bg-white dark:bg-white/10 shadow-sm text-blue-600 dark:text-blue-400">
                             <Map size={20} />
                        </div>
                        <button 
                            onClick={onComplete} 
                            className="text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors"
                        >
                            <X size={16} />
                        </button>
                    </div>
                    <h3 className="mt-4 text-lg font-bold text-zinc-900 dark:text-white leading-tight">
                        {step.title}
                    </h3>
                </div>

                {/* Content */}
                <div className="p-6 pt-4">
                    <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                        {step.content}
                    </p>
                </div>

                {/* Footer Controls */}
                <div className="p-4 bg-zinc-50 dark:bg-black/20 flex items-center justify-between border-t border-zinc-100 dark:border-white/5">
                    <div className="flex gap-1">
                        {TOUR_STEPS.map((_, idx) => (
                            <div 
                                key={idx} 
                                className={clsx(
                                    "w-1.5 h-1.5 rounded-full transition-all duration-300",
                                    idx === currentStep 
                                        ? "bg-blue-500 w-3" 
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
