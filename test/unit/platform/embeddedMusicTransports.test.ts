// @vitest-environment jsdom
import type * as PlatformRuntime from '@/platform/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { registerAndroidSources } from '@/services/onlineMusic/web/androidSources';
import { requestQishui, qishuiRefusalOf, readQishuiSceneIcon } from '../../../sources/qishui/client/qishuiTransport';
import { requestQq, requestQqMusicu } from '../../../sources/qq/core/qqTransport';
import { neteaseApi } from '../../../sources/netease/core/netease';
import { getOnlineMusicProvider } from '@/services/onlineMusic/providerRegistry';

// Exercise the real Folium registrations with native request replies; no Electron bridge or hosted server.
const native = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('@/platform/runtime', async original => ({ ...await original<typeof PlatformRuntime>(), isCapacitorAndroid: () => true }));
vi.mock('@/services/embeddedMusic', () => ({ hasEmbeddedMusic: () => true, requestEmbeddedMusic: native.request }));

beforeEach(() => {
    localStorage.clear();
    native.request.mockReset();
    registerAndroidSources();
});
describe('Android embedded sources after Folium 2 migration', () => {
    it('registers all packaged sources through the host registry', () => {
        for (const id of ['netease', 'kugou', 'qq', 'qishui']) expect(getOnlineMusicProvider(id)).toBeDefined();
    });
    it('routes Qishui with opaque media IDs and JSON parameters', async () => {
        native.request.mockResolvedValue({ ok: true, data: { url: 'https://audio.example/test' } });
        await expect(requestQishui('audio', { id: '7384456123456789012', quality: 'standard' })).resolves.toHaveProperty('url');
        expect(native.request).toHaveBeenCalledWith('qishui', '/audio', { method: 'POST', body: JSON.stringify({ id: '7384456123456789012', quality: 'standard' }) });
    });
    it('preserves Qishui sign-in diagnostics', async () => {
        native.request.mockResolvedValue({ ok: false, error: { code: 'auth-required', message: 'Sign in required', stage: 'account', upstreamCode: '401' } });
        const error = await requestQishui('login_qr_check', { key: 'x' }).catch(error => error);
        expect(error).toMatchObject({ code: 'auth-required' });
        expect(qishuiRefusalOf(error)).toMatchObject({ stage: 'account', upstreamCode: '401' });
    });
    it('keeps QQ HTTP refusal status across the native wrapper', async () => {
        native.request.mockResolvedValue({ status: 401, body: { code: 401 } });
        await expect(requestQq('login_status')).rejects.toMatchObject({ code: 'auth-required', httpStatus: 401 });
    });
    it('routes QQ numeric metadata through the bounded private RPC', async () => {
        native.request.mockResolvedValue({ status: 200, body: { code: 0, q0: { code: 0, data: { track_info: { id: 123 } } } } });
        const requests = { q0: { module: 'music.pf_song_detail_svr', method: 'get_song_detail_yqq', param: { song_type: 0, song_id: 123 } } };
        await expect(requestQqMusicu(requests)).resolves.toMatchObject({ q0: { code: 0 } });
        expect(native.request.mock.calls[0][1]).toBe('/getFoliaRpc');
    });
    it('preserves the signed-in QQ search route', async () => {
        native.request.mockResolvedValue({ status: 200, body: { code: 0 } });
        await requestQq('search', { key: 'test' });
        expect(native.request.mock.calls[0][1]).toMatch(/^\/search\?/);
    });
    it('routes NetEase login status into the packaged backend', async () => {
        native.request.mockResolvedValue({ code: 200, data: { profile: null } });
        await expect(neteaseApi.getLoginStatus()).resolves.toMatchObject({ code: 200 });
        expect(native.request.mock.calls[0][0]).toBe('netease');
        expect(native.request.mock.calls[0][1]).toMatch(/^\/login\/status\?/);
    });
    it('reads public scene artwork through the native same-origin handler', async () => {
        const fetchImage = vi.fn<typeof fetch>(async () => new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), { headers: { 'Content-Type': 'image/png' } }));
        vi.stubGlobal('fetch', fetchImage);
        try {
            await expect(readQishuiSceneIcon('https://p1.douyinpic.com/icon.png')).resolves.toMatch(/^data:image\/png;base64,/);
            expect(fetchImage.mock.calls[0]?.[0]).toBe('https://localhost/folia-media?url=https%3A%2F%2Fp1.douyinpic.com%2Ficon.png');
            await expect(readQishuiSceneIcon('https://invalid.example/icon.png')).rejects.toThrow('Invalid scene');
            expect(fetchImage).toHaveBeenCalledTimes(1);
        } finally { vi.unstubAllGlobals(); }
    });

});
