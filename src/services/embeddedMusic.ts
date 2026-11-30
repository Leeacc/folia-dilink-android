import { registerPlugin } from '@capacitor/core';
import { isCapacitorAndroid } from '../platform/runtime';

// 当前文件：Android 页面通过原生桥调用包内音乐服务，不依赖外部部署或浏览器跨域。
const embedded = registerPlugin<{
    request(input: { provider: 'netease' | 'kugou' | 'qq' | 'qishui'; endpoint: string; method?: string; payload?: string }): Promise<{ data: unknown }>;
}>('EmbeddedMusic');

export const hasEmbeddedMusic = isCapacitorAndroid;
export const requestEmbeddedMusic = async (provider: 'netease' | 'kugou' | 'qq' | 'qishui', endpoint: string, options: RequestInit = {}): Promise<unknown> => {
    const result = await embedded.request({ provider, endpoint, method: options.method || 'GET', payload: typeof options.body === 'string' ? options.body : undefined });
    return result.data;
};
