import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
const host=JSON.parse(readFileSync(process.env.LOCALAPPDATA+'/THU-Login-Design/host/host.json'));
function call(obj,origin=host.allowed_origins[0]){
  const b=Buffer.from(JSON.stringify(obj)), n=Buffer.alloc(4);
  n.writeUInt32LE(b.length);
  const {stdout,status}=spawnSync(host.path,[origin],{input:Buffer.concat([n,b]),windowsHide:true});
  assert.equal(status,0);
  if(!stdout.length)return;
  assert.equal(stdout.readUInt32LE(),stdout.length-4);
  return JSON.parse(stdout.subarray(4));
}
const user='test',password=randomBytes(20).toString('hex')+'甲';
assert.equal(call({op:'ping'}).ok,true);
assert.equal(call({op:'ping'},'chrome-extension://untrusted/'),undefined);
const {blob}=call({op:'seal',user,password});
assert.ok(blob && !blob.includes(password));
assert.deepEqual(call({op:'open',blob}),{user,password});
assert.equal(call({op:'open',blob:blob.slice(8)}).error,true);
console.log('Native host OK: origin check, ping, DPAPI round trip, tamper rejection');
