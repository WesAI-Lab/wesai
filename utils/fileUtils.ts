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
    maxVideoSizeBytes: number
): Promise<{ attachments: Attachment[], error: string | null }> => {
    
    // 1. Validation
    const invalidFile = files.find(f => f.type.startsWith('video/') && f.size > maxVideoSizeBytes);
    if (invalidFile) {
        return { 
            attachments: [], 
            error: `Video "${invalidFile.name}" exceeds the limit (${Math.round(maxVideoSizeBytes / 1024 / 1024)}MB).` 
        };
    }

    // 2. Conversion
    try {
        const attachmentPromises = files.map(async (file) => {
            const base64Data = await fileToBase64(file);
            return {
                mimeType: file.type,
                data: base64Data
            };
        });

        const attachments = await Promise.all(attachmentPromises);
        return { attachments, error: null };
    } catch (err) {
        console.error("Error processing files:", err);
        return { attachments: [], error: "Failed to process files. Please try again." };
    }
};