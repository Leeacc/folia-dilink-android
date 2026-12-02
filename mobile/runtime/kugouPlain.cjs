const crypto = require('node:crypto');
const { buildKugouAnonymousSearch, buildKugouLegacyPlayInfo, isKugouHash } = require('./kugouRequests.cjs');

// Only the two public, fixed-host fallbacks supported by the upstream source.
async function requestKugouPlain(operation, params) {
    const args = Array.isArray(params.args) ? params.args : [];
    let request;
    if (operation === 'folia_anonymous_search') {
        const [keyword, page, pagesize] = args;
        if (typeof keyword !== 'string' || !Number.isInteger(page) || page < 1 || page > 10000
            || !Number.isInteger(pagesize) || pagesize < 1 || pagesize > 100) throw new Error('Invalid search arguments');
        request = buildKugouAnonymousSearch(keyword.slice(0, 200), page, pagesize, text => crypto.createHash('md5').update(text).digest('hex'));
    } else {
        if (!isKugouHash(args[0])) throw new Error('Invalid track hash');
        request = buildKugouLegacyPlayInfo(args[0]);
    }
    try {
        const response = await fetch(request.url, { headers: request.headers, signal: AbortSignal.timeout(12000), redirect: 'error' });
        const body = await response.text();
        if (body.length > 4000000) throw new Error('Response too large');
        return { status: response.status, bodyText: body };
    } catch {
        return { unreachable: true, message: 'Public music request unavailable' };
    }
}
module.exports = { requestKugouPlain };
