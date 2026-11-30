import type { FoliumSourceDef } from '@folia/folium';
import { createQishuiSource, type QishuiSourceEnv } from '../client/qishuiProvider';
import { connectQishuiTransport, type QishuiTransportEnv } from '../client/qishuiTransport';

// Android and desktop share the source and protocol adapter; the host supplies only transport and text.
export const createSource = (env: QishuiSourceEnv & QishuiTransportEnv): FoliumSourceDef => {
    connectQishuiTransport(env);
    return createQishuiSource(env);
};
