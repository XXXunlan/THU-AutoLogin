// Serialize tab requests, including across navigation. Never accept credentials or arbitrary URLs.
const local = chrome.storage.local, session = chrome.storage.session;
const home = '/f/wlxt/index/course/student/';
const ttl = 60_000;
local.setAccessLevel?.({accessLevel:'TRUSTED_CONTEXTS'});
const native = msg=>chrome.runtime.sendNativeMessage('cn.thu.local_login',msg);
let queue = Promise.resolve();
function enqueue(fn) {
  const result = queue.then(fn);
  queue = result.catch(() => {});
  return result;
}
async function update(status, flow = null) {
  await session.set({status, flow});
  const badge = {paused:'Ⅱ', manual:'!', failed:'!', waiting:'…', sent:'', starting:'…'};
  await chrome.action.setBadgeBackgroundColor({color: ['failed','manual'].includes(status) ? '#a33c18' : '#5b3786'});
  await chrome.action.setBadgeText({text: badge[status] || ''});
}
async function toggle(paused) {
  await local.set({paused});
  await session.set({skip:null});
  await update(paused ? 'paused' : 'ready');
}
async function getLastSent() {
  const {lastSent} = await session.get('lastSent');
  if (!lastSent || typeof lastSent !== 'object') return {};
  const now = Date.now();
  if (typeof lastSent.service === 'string') return lastSent.until > now ? {[lastSent.service]: lastSent.until} : {};
  const fresh = {};
  for (const [k, v] of Object.entries(lastSent)) if (v > now) fresh[k] = v;
  return fresh;
}
async function handle(kind, sender, service) {
  const {paused} = await local.get({paused:false});
  const {flow, status} = await session.get(['flow','status']);
  const live = flow && Date.now() < flow.until;
  if (sender.url === chrome.runtime.getURL('popup.html')) {
    if (kind === 'reset') {await session.set({lastSent:{}});await toggle(false);}
    if (kind === 'toggle') await toggle(!paused);
    if (kind === 'info') await chrome.tabs.create({url:'https://info.tsinghua.edu.cn/'});
    if (kind === 'open') await chrome.tabs.create({url:'https://learn.tsinghua.edu.cn/'});
    if (kind === 'state') return {paused, status: paused ? 'paused' :
      flow && !live && ['waiting','starting'].includes(status) ? 'failed' : status || 'ready'};
    return;
  }
  if (sender.frameId !== 0 || !sender.tab || !sender.url) return;
  const u = new URL(sender.url), tab = sender.tab.id;
  const info = u.origin === 'https://info.tsinghua.edu.cn';
  const learn = u.origin === 'https://learn.tsinghua.edu.cn';
  const direct = u.origin==='https://id.tsinghua.edu.cn' && /^\/f\/login\/?$/.test(u.pathname);
  const auth = direct || u.origin === 'https://id.tsinghua.edu.cn' &&
    /^\/do\/off\/ui\/auth\/login\/form\/[a-zA-Z0-9_-]+(?:\/0)?\/?$/.test(u.pathname);
  const infoLanding = info && /^\/(?:f\/login|f\/info\/xxfb_fg\/xnzx(?:\/stu)?\/index)?\/?$/.test(u.pathname);
  const learnLanding = learn && ['/', '/f/login','/f/login/'].includes(u.pathname);
  const learnExpired = learn && u.pathname.startsWith('/f/wlxt/');
  const siteService = learn ? '网络学堂2018' : info ? '清华大学信息门户' : '';
  if ((learn || info) && kind === 'logout') {
    const sent = await getLastSent();
    delete sent[siteService];
    await session.set({skip:{tab,service:siteService,until:Date.now()+15000},lastSent:sent});
    if (!paused && (!live || flow.tab===tab)) await update('logout');
    return;
  }
  if (paused) return;
  if (((learn && u.pathname === home) || info) && kind === 'success') {
    if (!live || flow.tab === tab) await update('success');
    return;
  }
  if (!sender.tab.active) return;
  if (learnExpired && kind === 'relogin') {
    const {skip}=await session.get('skip');
    if (skip?.tab===tab && (!skip.service || skip.service===siteService) && skip.until>Date.now()) {
      await session.set({skip:null});
      return;
    }
    const sent = await getLastSent();
    if (sent[siteService] > Date.now()) return;
    if (live && (['relogin','start'].includes(flow.phase) || flow.phase==='blocked' && !flow.doc ||
        flow.phase==='sent' && flow.service===siteService)) {
      if (flow.tab === tab) await update('failed',{...flow,phase:'blocked'});
      return;
    }
    await update('starting',{tab, until:Date.now()+ttl, phase:'relogin', service:siteService});
    return true;
  }
  if ((learnLanding || infoLanding) && kind === 'start') {
    const {skip}=await session.get('skip');
    if (skip?.tab===tab && (!skip.service || skip.service===siteService) && skip.until>Date.now()) {
      await session.set({skip:null});
      return;
    }
    const sent = await getLastSent();
    if (sent[siteService] > Date.now()) return;
    const continuing = live && flow.phase==='relogin' && flow.tab===tab && flow.service===siteService;
    if (live && !continuing && (['relogin','start'].includes(flow.phase) || flow.phase==='blocked' && !flow.doc ||
        flow.phase==='sent' && flow.service===siteService)) {
      if (flow.tab === tab) await update('failed',{...flow,phase:'blocked'});
      return;
    }
    await update('starting',{tab, until:Date.now()+ttl, phase:'start', service:siteService});
    return true;
  }
  if (!auth) return;
  const approved = async name => direct ? name==='@id' : name!=='@id' && ['网络学堂2018','清华大学信息门户',...((await local.get('extra')).extra || [])].includes(name);
  if (kind === 'inspect') {
    // A fresh foreground document can supersede a waiting tab. A committed
    // submission remains protected even when another site takes the foreground.
    const sent = await getLastSent();
    if (sent[service] > Date.now()) return;
    if (live && (flow.doc===sender.documentId && flow.tab===tab ||
        ['start','relogin'].includes(flow.phase) && (flow.service===service ? flow.tab!==tab : flow.tab===tab) ||
        flow.phase==='blocked' && !flow.doc && flow.tab===tab)) return;
    if (!await approved(service)) return;
    await update('waiting',{tab,until:Date.now()+ttl,phase:'form',doc:sender.documentId,service});
    return true;
  }
  if (!live || flow.tab !== tab || flow.phase !== 'form' || flow.doc !== sender.documentId) return;
  if (kind === 'vault' && !flow.asked && service === flow.service && await approved(service)) {
    await session.set({flow:{...flow,asked:true}});
    const {sealed}=await local.get('sealed');
    if(!sealed) return false;
    const data=await native({op:'open',blob:sealed}).catch(()=>null);
    if(!data?.password) return {hostError:true};
    if(!data?.user || !data.password || Date.now()>=flow.until) return false;
    return data;
  }
  if (['manual','mismatch','challenge','missing','hostError','unknownForm'].includes(kind))
    return update(kind,{...flow,phase:'blocked'});
  if (kind === 'submit' && service === flow.service && await approved(service)) {
    const sent = await getLastSent();
    sent[service] = Date.now() + 15000;
    await session.set({lastSent:sent});
    await update('sent',{...flow,phase:'sent'});
    return true;
  }
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  enqueue(() => handle(msg?.kind,sender,msg?.service)).then(v=>reply(v ?? false),()=>reply(false));
  return true;
});
chrome.tabs.onRemoved.addListener(tab => enqueue(async()=>{
  const {flow} = await session.get('flow');
  if (flow?.tab === tab) await update('ready');
}));
chrome.runtime.onStartup.addListener(()=>enqueue(async()=>{
  if ((await local.get('paused')).paused) await update('paused');
}));
