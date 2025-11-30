import React, { useEffect, useRef } from 'react';

interface VisualizerProps {
    isActive: boolean;
    volume: number; // 0 to 1
}

const Visualizer: React.FC<VisualizerProps> = ({ isActive, volume }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const frameRef = useRef<number>(0);
    const phaseRef = useRef<number>(0);
    
    // Store dimensions in refs to access them in the loop without triggering re-renders
    const dimensions = useRef({ width: 0, height: 0 });

    useEffect(() => {
        const canvas = canvasRef.current;
        const container = containerRef.current;
        if (!canvas || !container) return;

        const ctx = canvas.getContext('2d', { alpha: true });
        if (!ctx) return;

        // Performance: Use ResizeObserver to handle sizing outside the animation loop
        const resizeObserver = new ResizeObserver((entries) => {
            for (const entry of entries) {
                const { width, height } = entry.contentRect;
                dimensions.current = { width, height };
                // Update canvas DOM attributes to match display size
                canvas.width = width;
                canvas.height = height;
            }
        });

        resizeObserver.observe(container);

        const animate = () => {
            const { width, height } = dimensions.current;
            
            // Skip drawing if dimensions are invalid
            if (width === 0 || height === 0) {
                frameRef.current = requestAnimationFrame(animate);
                return;
            }

            const centerX = width / 2;
            const centerY = height / 2;
            const maxRadius = Math.min(width, height) * 0.4;
            
            // Clear
            ctx.clearRect(0, 0, width, height);

            // Update Phase
            phaseRef.current += 0.05;

            // Base radius pulses with volume
            // Smooth out volume for radius target
            const targetRadius = 60 + (volume * 100); 
            
            // Draw Orb Layers
            if (isActive) {
                // Glow
                const gradient = ctx.createRadialGradient(centerX, centerY, targetRadius * 0.5, centerX, centerY, targetRadius * 2);
                gradient.addColorStop(0, 'rgba(59, 130, 246, 0.2)'); // Inner Blue
                gradient.addColorStop(0.5, 'rgba(147, 51, 234, 0.1)'); // Mid Purple
                gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
                
                ctx.fillStyle = gradient;
                ctx.fillRect(0, 0, width, height);

                // Core Circle
                ctx.beginPath();
                ctx.arc(centerX, centerY, targetRadius * 0.8, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(59, 130, 246, 0.1)';
                ctx.fill();
                ctx.strokeStyle = 'rgba(59, 130, 246, 0.4)';
                ctx.lineWidth = 2;
                ctx.stroke();

                // Dynamic Wave Rings
                // We draw 3 sine-wave distorted circles
                for (let i = 0; i < 3; i++) {
                    ctx.beginPath();
                    const offset = (Math.PI * 2 / 3) * i;
                    for (let angle = 0; angle <= Math.PI * 2; angle += 0.1) {
                        // Radius varies by angle + time + volume
                        const wave = Math.sin(angle * 5 + phaseRef.current + offset);
                        const r = targetRadius + (wave * (volume * 30 + 5));
                        const x = centerX + Math.cos(angle) * r;
                        const y = centerY + Math.sin(angle) * r;
                        if (angle === 0) ctx.moveTo(x, y);
                        else ctx.lineTo(x, y);
                    }
                    ctx.closePath();
                    ctx.strokeStyle = i === 0 ? 'rgba(96, 165, 250, 0.6)' : i === 1 ? 'rgba(168, 85, 247, 0.6)' : 'rgba(236, 72, 153, 0.6)';
                    ctx.lineWidth = 2;
                    ctx.stroke();
                }
            } else {
                // Resting State
                ctx.beginPath();
                ctx.arc(centerX, centerY, 40, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
                ctx.fill();
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
                ctx.stroke();
            }

            frameRef.current = requestAnimationFrame(animate);
        };

        frameRef.current = requestAnimationFrame(animate);

        return () => {
            cancelAnimationFrame(frameRef.current);
            resizeObserver.disconnect();
        };
    }, [isActive, volume]);

    return (
        <div ref={containerRef} className="w-full h-full absolute inset-0 pointer-events-none">
            <canvas ref={canvasRef} />
        </div>
    );
};

export default Visualizer;