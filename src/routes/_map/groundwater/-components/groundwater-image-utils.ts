import { GROUNDWATER_PHOTO_BASE_URL, GROUNDWATER_FIREBASE_STORAGE_URL } from '@/lib/constants';

export const NO_IMAGE_PLACEHOLDER = 'no-image-available-new.png';

/**
 * Normalizes a groundwater feature's imagepath to an absolute URL on maps-assets CDN.
 */
export function getGroundwaterImageUrl(imagepath: unknown): string | null {
    if (!imagepath || typeof imagepath !== 'string') return null;
    const trimmed = imagepath.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        return trimmed;
    }
    let cleanPath = trimmed.replace(/\\/g, '/');
    if (cleanPath.startsWith('/')) {
        cleanPath = cleanPath.slice(1);
    }
    if (cleanPath.startsWith('images/')) {
        cleanPath = cleanPath.slice('images/'.length);
    }
    const encodedSegments = cleanPath.split('/').map(encodeURIComponent).join('/');
    return `${GROUNDWATER_PHOTO_BASE_URL}/${encodedSegments}`;
}

/**
 * Fallback to Firebase Storage URL matching legacy storage assets.
 */
export function getGroundwaterFirebaseUrl(imagepath: unknown): string | null {
    if (!imagepath || typeof imagepath !== 'string') return null;
    const trimmed = imagepath.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        return trimmed;
    }
    let cleanPath = trimmed.replace(/\\/g, '/');
    if (cleanPath.startsWith('/')) {
        cleanPath = cleanPath.slice(1);
    }
    const normalizedPath = cleanPath.startsWith('images/') ? cleanPath : `images/${cleanPath}`;
    return `${GROUNDWATER_FIREBASE_STORAGE_URL}/${encodeURIComponent(normalizedPath)}?alt=media`;
}
