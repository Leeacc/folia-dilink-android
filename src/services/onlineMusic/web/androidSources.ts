import netease from 'virtual:folia-source/netease';
import qq from 'virtual:folia-source/qq';
import kugou from 'virtual:folia-source/kugou';
import qishui from 'virtual:folia-source/qishui';
import { createSource as createNetease } from '../../../../sources/netease/core';
import { createSource as createQq } from '../../../../sources/qq/core';
import { createSource as createKugou } from '../../../../sources/kugou/core';
import { createSource as createQishui } from '../../../../sources/qishui/core';
import { androidMediaUrl } from '../../androidMedia';
import { requestEmbeddedMusic } from '../../embeddedMusic';
import { registerFoliumWebSource } from './foliumWebSource';

// Register the same source definitions as desktop, with private APK-local transports.
const nativeFetch = (provider: 'netease' | 'qq'): typeof fetch => async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.origin);
    const prefix = `/folia-api/${provider}/`;
    if (url.origin !== location.origin || !url.pathname.startsWith(prefix)) throw new Error('Invalid embedded music route');
    const options = { ...init };
    const signal = options.signal;
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const session = new Headers(options.headers).get('X-QQ-Session');
    if (provider === 'qq' && session) url.searchParams.set('cookie', `qqmusic_session=${session}`);
    const endpoint = url.pathname.slice(prefix.length - 1) + url.search;
    const answer = await requestEmbeddedMusic(provider, endpoint, options);
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const reply = answer && typeof answer === 'object' ? answer as { status?: unknown; body?: unknown } : null;
    const status = provider === 'qq' ? Number(reply?.status || 502) : 200;
    return new Response(JSON.stringify(provider === 'qq' ? reply?.body : answer), {
        status, headers: { 'Content-Type': 'application/json' },
    });
};

const sourceCall = (provider: 'kugou' | 'qishui') => async <T>(name: string, ...args: unknown[]): Promise<T> => {
    let endpoint: string;
    let payload: unknown;
    if (name === 'request' && typeof args[0] === 'string' && /^[a-z_]+$/.test(args[0])) {
        endpoint = '/' + args[0];
        payload = args[1] ?? {};
    } else if (provider === 'kugou' && (name === 'anonymousSearch' || name === 'legacyPlayInfo')) {
        endpoint = name === 'anonymousSearch' ? '/folia_anonymous_search' : '/folia_legacy_play_info';
        payload = { args };
    } else throw new Error('Unsupported embedded music operation');
    return await requestEmbeddedMusic(provider, endpoint, { method: 'POST', body: JSON.stringify(payload) }) as T;
};

/** Install the four package-local sources before account and library stores boot. */
export const registerAndroidSources = (): void => {
    registerFoliumWebSource({ package: netease, create: env => createNetease({ ...env,
        web: { apiBase: `${location.origin}/folia-api/netease`, fetch: nativeFetch('netease') },
    }) });
    registerFoliumWebSource({ package: qq, create: env => createQq({ ...env,
        web: { apiBase: `${location.origin}/folia-api/qq`, fetch: nativeFetch('qq'),
            relayUrl: () => `${location.origin}/folia-api/qq/getFoliaRpc` },
    }) });
    registerFoliumWebSource({ package: kugou, create: env => createKugou({ ...env, call: sourceCall('kugou') }) });
    registerFoliumWebSource({ package: qishui, create: env => createQishui({ ...env, call: sourceCall('qishui'),
        fetch: (input, init) => {
            const url = input instanceof Request ? input.url : String(input);
            return fetch(androidMediaUrl(url) ?? url, init);
        },
    }) });
};
