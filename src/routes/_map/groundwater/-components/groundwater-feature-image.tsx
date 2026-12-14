import { useState, useMemo, useEffect, useRef } from 'react';
import { ExternalLink, Maximize2 } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { ExtendedFeature } from '@/components/maps/popups/types';
import {
    NO_IMAGE_PLACEHOLDER,
    getGroundwaterImageUrl,
    getGroundwaterFirebaseUrl,
} from './groundwater-image-utils';

interface GroundwaterFeatureImageProps {
    feature: ExtendedFeature;
}

/**
 * Displays a monitoring location or site area photo at the top of the feature card,
 * above the 'Zoom to Feature' button. If a monitoring location does not have a photo
 * or if loading fails, it displays the official UGS 'No Image Available' placeholder
 * matching the legacy Groundwater Monitoring Portal.
 *
 * Uses an IntersectionObserver so images only load when their card is visible on screen.
 */
export function GroundwaterFeatureImage({ feature }: GroundwaterFeatureImageProps) {
    const rawPath = (feature?.properties?.imagepath ?? feature?.properties?.imagePath ?? feature?.properties?.ImagePath) as unknown;

    // Monitoring locations show photo or fallback placeholder; other layers (e.g. site areas) only show if an image exists
    const isMonitoringLocation = Boolean(
        feature?.properties?.locationid ||
        feature?.properties?.locationtype ||
        feature?.properties?.altlocationid
    );

    const primaryUrl = useMemo(() => getGroundwaterImageUrl(rawPath), [rawPath]);
    const firebaseUrl = useMemo(() => getGroundwaterFirebaseUrl(rawPath), [rawPath]);
    const fallbackUrl = useMemo(() => getGroundwaterImageUrl(NO_IMAGE_PLACEHOLDER), []);
    const initialUrl = primaryUrl || (isMonitoringLocation ? fallbackUrl : null);

    const [isVisible, setIsVisible] = useState(false);
    const [currentUrl, setCurrentUrl] = useState<string | null>(initialUrl);
    const [loaded, setLoaded] = useState(false);
    const [error, setError] = useState(false);
    const [dialogOpen, setDialogOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    // Reset state when feature/initialUrl changes
    useEffect(() => {
        setCurrentUrl(initialUrl);
        setLoaded(false);
        setError(false);
        setDialogOpen(false);
    }, [initialUrl]);

    // Only load the image once the card is visible on screen
    useEffect(() => {
        if (!initialUrl) return;

        if (typeof IntersectionObserver === 'undefined') {
            setIsVisible(true);
            return;
        }

        const el = containerRef.current;
        if (!el) return;

        const observer = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    if (entry.isIntersecting) {
                        setIsVisible(true);
                        observer.disconnect();
                        break;
                    }
                }
            },
            {
                rootMargin: '100px',
            }
        );

        observer.observe(el);

        return () => {
            observer.disconnect();
        };
    }, [initialUrl]);

    if (!currentUrl || error) return null;

    const isPlaceholder = currentUrl === fallbackUrl;

    const locationName = String(
        feature?.properties?.locationname ||
        feature?.properties?.name ||
        feature?.properties?.locationid ||
        'Monitoring Location'
    );
    const description = feature?.properties?.locationdesc || feature?.properties?.sitedescription
        ? String(feature?.properties?.locationdesc || feature?.properties?.sitedescription)
        : undefined;

    return (
        <div ref={containerRef} className="w-full">
            <div className="relative w-full rounded-md overflow-hidden border border-border group bg-muted/20 min-h-[11rem]">
                {!loaded && (
                    <Skeleton className="absolute inset-0 w-full h-full rounded-md" />
                )}
                {isVisible && (
                    <button
                        type="button"
                        disabled={isPlaceholder}
                        onClick={(e) => {
                            if (isPlaceholder) return;
                            e.stopPropagation();
                            setDialogOpen(true);
                        }}
                        className={cn(
                            "relative w-full block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md overflow-hidden text-left",
                            isPlaceholder ? "cursor-default" : "cursor-pointer"
                        )}
                        aria-label={isPlaceholder ? locationName : `Enlarge photo of ${locationName}`}
                    >
                        <img
                            src={currentUrl}
                            alt={locationName}
                            loading="lazy"
                            decoding="async"
                            onLoad={() => setLoaded(true)}
                            onError={() => {
                                if (currentUrl === primaryUrl && firebaseUrl && firebaseUrl !== primaryUrl) {
                                    setLoaded(false);
                                    setCurrentUrl(firebaseUrl);
                                } else if (fallbackUrl && currentUrl !== fallbackUrl && isMonitoringLocation) {
                                    setLoaded(false);
                                    setCurrentUrl(fallbackUrl);
                                } else {
                                    setError(true);
                                }
                            }}
                            className={cn(
                                "w-full max-h-56 transition-all duration-200",
                                isPlaceholder ? "object-contain p-4 bg-muted/10 h-44" : "object-cover group-hover:scale-[1.02]",
                                !loaded ? "opacity-0 h-44" : "opacity-100"
                            )}
                        />
                        {loaded && !isPlaceholder && (
                            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-end justify-end p-2 opacity-0 group-hover:opacity-100">
                                <span className="bg-background/90 text-foreground text-xs px-2 py-1 rounded shadow flex items-center gap-1 font-medium pointer-events-none">
                                    <Maximize2 className="h-3 w-3" />
                                    <span>Enlarge</span>
                                </span>
                            </div>
                        )}
                    </button>
                )}
            </div>

            {!isPlaceholder && (
                <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                    <DialogContent className="max-w-3xl p-4 sm:p-6">
                        <DialogHeader>
                            <DialogTitle className="flex items-center justify-between text-base sm:text-lg pr-6">
                                <span>{locationName}</span>
                                <a
                                    href={currentUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-xs text-primary hover:underline flex items-center gap-1 font-normal"
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <span>Open full resolution</span>
                                    <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                            </DialogTitle>
                            {description && (
                                <DialogDescription className="text-xs text-muted-foreground">
                                    {description}
                                </DialogDescription>
                            )}
                        </DialogHeader>
                        <div className="mt-2 flex items-center justify-center bg-black/5 dark:bg-black/40 rounded-lg overflow-hidden max-h-[70vh]">
                            <img
                                src={currentUrl}
                                alt={locationName}
                                className="max-h-[70vh] w-auto max-w-full object-contain rounded"
                            />
                        </div>
                    </DialogContent>
                </Dialog>
            )}
        </div>
    );
}
