const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createNeteaseKeyInitializer} = require('../mobile/runtime/neteaseKey.cjs');

test('shares registration and persists transport state privately', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(),'folia-key-'));
    try {
        let calls=0;
        const start=createNeteaseKeyInitializer(dir,'fixture-device',async()=>{calls++;return {sk:'fixture-key',version:'1'};});
        await Promise.all([start(),start()]);await start();assert.equal(calls,1);
        assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'xeapi_public_key'))).sk,'fixture-key');
        if(process.platform!=='win32')assert.equal(fs.statSync(path.join(dir,'xeapi_public_key')).mode&0o777,0o600);
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('failed registration can retry without writing invalid state', async () => {
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'folia-key-'));
    try {
        let calls=0;const start=createNeteaseKeyInitializer(dir,'fixture',async()=>++calls===1?{}:{sk:'fixture-key'});
        await assert.rejects(start());assert.equal(fs.existsSync(path.join(dir,'xeapi_public_key')),false);
        await start();assert.equal(calls,2);
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
