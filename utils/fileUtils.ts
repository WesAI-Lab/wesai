import { Attachment } from '../types';

/**
 * Converts a File object to a Base64 string (raw data, no mime prefix).
 */
export const fileToBase64 = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
         const result = reader.result as string;
         // Remove data:mime;base64, prefix to get raw bytes
         const base64 = result.split(',')[1];
         resolve(base64);
    };
    reader.onerror = error => reject(error);
  });
};

/**
 * Processes a list of files, validating size constraints and converting to Attachment format.
 * Returns an object containing valid attachments and an optional error message.
 */
export const processFileAttachments = async (
    files: File[], 
    maxSizeLimitBytes: number
): Promise<{ attachments: Attachment[], error: string | null }> => {
    
    // 1. Validation
    // We treat PDFs and Videos similarly regarding size safety for the demo
    const invalidFile = files.find(f => f.size > maxSizeLimitBytes);
    if (invalidFile) {
        return { 
            attachments: [], 
            error: `File "${invalidFile.name}" exceeds the limit (${Math.round(maxSizeLimitBytes / 1024 / 1024)}MB).` 
        };
    }

    // 2. Conversion
    try {
        const attachmentPromises = files.map(async (file) => {
            const base64Data = await fileToBase64(file);
            return {
                mimeType: file.type || 'text/plain', // Fallback for code files sometimes missing mime
                data: base64Data,
                fileName: file.name
            };
        });

        const attachments = await Promise.all(attachmentPromises);
        return { attachments, error: null };
    } catch (err) {
        console.error("Error processing files:", err);
        return { attachments: [], error: "Failed to process files. Please try again." };
    }
};

/**
 * Maps a programming language or content type to a file extension.
 * Useful for downloading code snippets.
 */
export const getFileExtensionForLanguage = (language: string): string => {
    const extMap: Record<string, string> = {
        javascript: 'js', typescript: 'ts', python: 'py', 
        html: 'html', css: 'css', json: 'json', 
        sql: 'sql', bash: 'sh', shell: 'sh', 
        markdown: 'md', rust: 'rs', go: 'go',
        jsx: 'jsx', tsx: 'tsx', yaml: 'yaml', yml: 'yml',
        svg: 'svg', csv: 'csv', xml: 'xml',
        java: 'java', c: 'c', cpp: 'cpp', csharp: 'cs',
        php: 'php', ruby: 'rb', swift: 'swift'
    };
    
    // Normalize and fallback
    return extMap[language.toLowerCase().trim()] || 'txt';
};