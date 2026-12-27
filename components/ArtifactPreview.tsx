
import React, { useMemo } from 'react';

interface ArtifactPreviewProps {
  code: string;
  language: string;
  fullHeight?: boolean;
}

const ArtifactPreview: React.FC<ArtifactPreviewProps> = ({ code, language, fullHeight = false }) => {
  const srcDoc = useMemo(() => {
    // 1. SVG Handling: Center it and ensure it scales nicely
    if (language === 'svg' || (language === 'xml' && code.trim().startsWith('<svg'))) {
      return `
        <!DOCTYPE html>
        <html lang="en">
          <head>
            <meta charset="utf-8" />
            <title>SVG Artifact Preview</title>
            <style>
              body { 
                margin: 0; 
                display: flex; 
                align-items: center; 
                justify-content: center; 
                height: 100vh; 
                width: 100vw;
                background-color: transparent;
                overflow: hidden;
              }
              svg { 
                max-width: 90%; 
                max-height: 90%; 
                width: auto; 
                height: auto; 
              }
            </style>
          </head>
          <body>${code}</body>
        </html>
      `;
    }
    
    // 2. HTML Handling: Smart Wrapping
    const trimmedCode = code.trim();
    const isFullDocument = trimmedCode.toLowerCase().startsWith('<!doctype') || trimmedCode.toLowerCase().startsWith('<html');

    if (isFullDocument) {
        // Use as-is if it's a complete document
        return code;
    }

    // Otherwise, wrap in a minimal standard boilerplate
    return `
      <!DOCTYPE html>
      <html lang="en">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <title>HTML Artifact Preview</title>
          <style>
            body { 
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
              padding: 20px; 
              color: #121212;
            }
            @media (prefers-color-scheme: dark) {
               body { color: #f4f4f5; background-color: #121212; }
            }
          </style>
        </head>
        <body>
          ${code}
        </body>
      </html>
    `;
  }, [code, language]);

  return (
    <div
      className={
        fullHeight
          ? 'w-full h-full bg-white dark:bg-[#121212] overflow-hidden relative group'
          : 'w-full h-[400px] bg-white dark:bg-[#121212] rounded-b-xl overflow-hidden border-t border-zinc-200 dark:border-white/5 relative group'
      }
    >
       {/* Background Grid Pattern for Transparency visualization */}
       <div className="absolute inset-0 z-0 opacity-10 pointer-events-none" 
            style={{ 
                backgroundImage: 'radial-gradient(#888 1px, transparent 1px)', 
                backgroundSize: '20px 20px' 
            }} 
       />
       
       <iframe
        srcDoc={srcDoc}
        className="w-full h-full border-0 relative z-10"
        sandbox="allow-scripts allow-forms allow-popups allow-modals allow-downloads"
        title="Artifact Preview"
      />
    </div>
  );
};

export default ArtifactPreview;
