const fs = require('node:fs');
const path = require('node:path');

// Provision the pinned library's default xeapi transport in the app-private runtime directory.
function createNeteaseKeyInitializer(directory, deviceId, register) {
    let pending = null;
    let ready = false;
    return async () => {
        if (ready) return;
        if (!pending) pending = (async () => {
            const file = path.join(directory, 'xeapi_public_key');
            let previous = {};
            try { previous = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
            let timer;
            try {
                const key = await Promise.race([
                    register(previous, deviceId),
                    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Music transport initialization timed out')), 12000); }),
                ]);
                if (!key || typeof key.sk !== 'string' || !key.sk) throw new Error('Music transport key missing');
                fs.writeFileSync(file + '.tmp', JSON.stringify(key), { mode: 0o600 });
                fs.renameSync(file + '.tmp', file);
                ready = true;
            } finally { clearTimeout(timer); }
        })();
        try { await pending; } finally { if (!ready) pending = null; }
    };
}
module.exports = { createNeteaseKeyInitializer };
