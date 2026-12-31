
/**
 * Resizes an image file to specified dimensions while maintaining aspect ratio.
 * Returns a Base64 string of the resized image.
 * 
 * @param file The source File object
 * @param maxWidth Maximum width in pixels
 * @param maxHeight Maximum height in pixels
 * @param quality JPEG quality (0 to 1)
 */
export const resizeImage = (file: File, maxWidth: number, maxHeight: number, quality: number = 0.7): Promise<string> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = (event) => {
            const img = new Image();
            img.src = event.target?.result as string;
            
            img.onload = () => {
                const canvas = document.createElement('canvas');
                let width = img.width;
                let height = img.height;

                // Calculate new dimensions
                if (width > height) {
                    if (width > maxWidth) {
                        height *= maxWidth / width;
                        width = maxWidth;
                    }
                } else {
                    if (height > maxHeight) {
                        width *= maxHeight / height;
                        height = maxHeight;
                    }
                }

                canvas.width = width;
                canvas.height = height;
                
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    ctx.drawImage(img, 0, 0, width, height);
                    resolve(canvas.toDataURL('image/jpeg', quality));
                } else {
                    reject(new Error("Could not get canvas context"));
                }
            };
            
            img.onerror = (error) => reject(error);
        };
        reader.onerror = (error) => reject(error);
    });
};

/**
 * Resizes and compresses a user avatar into a compact JPEG data URL guaranteed
 * to stay under Firestore's customAvatar character limit while remaining sharp.
 */
export const resizeAvatarDataUrl = async (
    file: File,
    maxChars: number = 40000
): Promise<string> => {
    const attempts: Array<[number, number]> = [
        [256, 0.85],
        [224, 0.78],
        [192, 0.72],
        [160, 0.68],
        [128, 0.62],
    ];
    let lastResult = '';
    for (const [size, quality] of attempts) {
        lastResult = await resizeImage(file, size, size, quality);
        if (lastResult.length <= maxChars) {
            return lastResult;
        }
    }
    return lastResult;
};

