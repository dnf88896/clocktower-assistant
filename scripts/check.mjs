import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
const run=args=>{const r=spawnSync(process.execPath,args,{stdio:'inherit'});if(r.status!==0)process.exit(r.status||1);};
for(const file of readdirSync('extension').filter(x=>x.endsWith('.js')))run(['--check','extension/'+file]);
const manifest=JSON.parse(readFileSync('extension/manifest.json','utf8'));
for(const group of manifest.web_accessible_resources)for(const file of group.resources)assert.ok(existsSync('extension/'+file),file);
for(const file of ['check-skill-oracle.cjs','check-math-oracle.cjs','check-player-selection.cjs','check-truthful-cognitive-selection.cjs','check-role-only-zero-players.cjs','check-explicit-bluff-selection.cjs'])run(['tests/'+file]);
console.log('PASS source syntax, manifest resources, independent skill/math oracles and synthetic selection/role-only regressions');
