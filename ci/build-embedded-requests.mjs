import { rolldown } from 'rolldown';

// Share the upstream's bounded public KuGou request builders with Node Mobile.
const bundle = await rolldown({ input: 'sources/kugou/core/kugouRequests.ts' });
await bundle.write({ file: 'mobile/runtime/kugouRequests.cjs', format: 'cjs' });
await bundle.close();
