import { GROUNDWATER_PHOTO_BASE_URL } from '@/lib/constants';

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
 * Fallback to Firebase Storage URL matching the legacy app / previous PR.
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
    return `https://firebasestorage.googleapis.com/v0/b/ut-dnr-ugs-gwmapportal-prod.appspot.com/o/${encodeURIComponent(normalizedPath)}?alt=media`;
}
