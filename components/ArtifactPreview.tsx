
import React, { useMemo } from 'react';

interface ArtifactPreviewProps {
  code: string;
  language: string;
}

const ArtifactPreview: React.FC<ArtifactPreviewProps> = ({ code, language }) => {
  const srcDoc = useMemo(() => {
    if (language === 'svg') {
      // SVG Handling: Center it and ensure it scales nicely
      return `
        <!DOCTYPE html>
        <html>
          <head>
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
    
    // HTML Handling: Default behavior
    return code;
  }, [code, language]);

  return (
    <div className="w-full h-[400px] bg-white dark:bg-[#121212] rounded-b-xl overflow-hidden border-t border-zinc-200 dark:border-white/5 relative group">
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
        sandbox="allow-scripts"
        title="Artifact Preview"
      />
    </div>
  );
};

export default ArtifactPreview;
