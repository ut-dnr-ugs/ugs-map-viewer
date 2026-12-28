import { FetchSource, type RangeResponse, type Source } from 'pmtiles';

/** PMTiles source for an archive behind expiring signed URLs: the map sees a stable key, each read gets a fresh URL. */
export class SignedUrlSource implements Source {
    readonly key: string;
    readonly resolveUrl: () => Promise<string | undefined>;

    constructor(key: string, resolveUrl: () => Promise<string | undefined>) {
        this.key = key;
        this.resolveUrl = resolveUrl;
    }

    getKey(): string {
        return this.key;
    }

    async getBytes(offset: number, length: number, signal?: AbortSignal, etag?: string): Promise<RangeResponse> {
        const url = await this.resolveUrl();
        if (!url) throw new Error(`No signed URL for ${this.key}`);
        return new FetchSource(url).getBytes(offset, length, signal, etag);
    }
}
