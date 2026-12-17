import { afterEach, describe, expect, it, vi } from 'vitest';
import { SignedUrlSource } from './signed-url-source';

const KEY = 'https://storage.googleapis.com/review/item.pmtiles';

describe('SignedUrlSource', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('keeps a stable key and fetches each range from the current signed URL', async () => {
        const fetchMock = vi.fn(async () => new Response(new Uint8Array(4), { status: 206, headers: { 'Content-Length': '4' } }));
        vi.stubGlobal('fetch', fetchMock);
        const urls = [`${KEY}?sig=old`, `${KEY}?sig=new`];
        const source = new SignedUrlSource(KEY, async () => urls.shift());

        await source.getBytes(0, 4);
        await source.getBytes(4, 4);

        expect(source.getKey()).toBe(KEY);
        expect(fetchMock.mock.calls.map((call: unknown[]) => String(call[0]))).toEqual([`${KEY}?sig=old`, `${KEY}?sig=new`]);
    });

    it('fails loudly when no signed URL is available', async () => {
        const source = new SignedUrlSource(KEY, async () => undefined);
        await expect(source.getBytes(0, 4)).rejects.toThrow(`No signed URL for ${KEY}`);
    });
});
