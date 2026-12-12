import {JSDOM} from 'jsdom';
import {readFileSync, existsSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
const file=name=>new URL('extension/'+name,import.meta.url);
const read=name=>readFileSync(file(name),'utf8');
const learn='https://learn.tsinghua.edu.cn/f/login';
const home='https://learn.tsinghua.edu.cn/f/wlxt/index/course/student/';
const id='https://id.tsinghua.edu.cn/do/off/ui/auth/login/form/example/0';
const popup='chrome-extension://mock/popup.html';
const form='<strong>您即将登录 网络学堂2018</strong><form><input id=i_user value=example><input type=password value=fake><button type=button>登 录</button></form>';
const landing='<button id=loginButtonId>登录</button>';
const success='<a href="'+home+'allcourse">全部课程内容</a>';
function mock(host) {
  let handler, removed, now=1, doc=0;
  const local={}, session={}, badges=[];
  const storage=data=>({get:async keys=>({...(!Array.isArray(keys)&&typeof keys==='object'?keys:{}),...data}),set:async o=>Object.assign(data,o)});
  const chrome={runtime:{sendNativeMessage:host,getURL:s=>'chrome-extension://mock/'+s,onMessage:{addListener:fn=>handler=fn},onStartup:{addListener(){}}},
    storage:{local:storage(local),session:storage(session)},
    tabs:{onRemoved:{addListener:fn=>removed=fn}},action:{setBadgeBackgroundColor:async()=>{},setBadgeText:async o=>badges.push(o.text)}};
  vm.runInNewContext(read('worker.js'),{chrome,Date:{now:()=>now},URL});
  const send=(kind,url=learn,tab=1,documentId='test',extra={},service)=>new Promise(resolve=>handler({kind,service},{url,tab:{id:tab,active:true},documentId,frameId:0,...extra},resolve));
  async function page(url,html,opts={}) {
    const dom=new JSDOM(html,{url,runScripts:'outside-only',pretendToBeVisual:true});
    const w=dom.window, d=w.document, documentId=String(++doc);
    let clicks=0, ticks=0;
    w.chrome={runtime:{sendMessage:({kind,service})=>send(kind,url,opts.tab||1,documentId,{},service)}};
    d.hasFocus=()=>true;
    Object.defineProperty(w.HTMLElement.prototype,'innerText',{get(){return this.textContent}});
    w.Element.prototype.getClientRects=function(){return this.closest('[hidden]')?[]:[{}]};
    w.Element.prototype.checkVisibility=()=>true;
    const matches=w.Element.prototype.matches;
    w.Element.prototype.matches=function(s){return s===':autofill'?opts.autofill!==false:matches.call(this,s)};
    d.addEventListener('click',e=>{opts.onClick?.(d);clicks++;e.preventDefault()});
    w.setTimeout=fn=>queueMicrotask(()=>{opts.tick?.(d,++ticks);fn()});
    w.eval(read('page.js'));
    await new Promise(r=>setImmediate(r));
    dom.window.close();
    return clicks;
  }
  return {local,session,send,page,removed,badges,advance:()=>{now+=61000}};
}
test('MV3 package and file references',()=>{
  const m=JSON.parse(read('manifest.json'));
  assert.deepEqual(m.permissions,['storage','nativeMessaging']);
  assert.equal(m.manifest_version,3);
  for(const name of [m.background.service_worker,...m.content_scripts[0].js,m.action.default_popup,...Object.values(m.icons),'popup.js'])assert.ok(existsSync(file(name)));
});
test('site login via existing SSO',async()=>{
  const m=mock();
  assert.equal(await m.page(learn,landing),1);
  assert.equal(await m.page(home,success),0);
  assert.equal(m.session.status,'success');
  assert.equal(m.session.flow,null);
});
test('autofilled form submits once across reloads',async()=>{
  const m=mock();
  await m.page(learn,landing);
  assert.equal(await m.page(id,form),1);
  assert.equal(m.session.status,'sent');
  assert.ok(!JSON.stringify(m.session).includes('fake'));
  assert.equal(await m.page(id,form),0);
  await m.page(home,success);
  assert.equal(m.session.status,'success');
});
for(const [name,html,opts,url] of [
  ['empty password',form.replace('fake','')],
  ['manual entry',form,{autofill:false}],
  ['different service',form.replace('网络学堂2018','别的系统')],
  ['challenge',form+'验证码'],
  ['error',form+'密码错误'],
  ['duplicate buttons',form.replace('</form>','<button>登录</button></form>')],
  ['hidden password',form.replace('type=password','hidden type=password')],
  ['other target',form.replace('<form>','<form action="https://example.org/">')],
  ['changed button',form,{tick:(d,i)=>{if(i===1)d.querySelector('button').remove()}}],
  ['different tab',form,{tab:2}],
  ['other host',form,{},id.replace('.cn/','.cn.example.org/')],
  ['wrong path',form,{},id+'/more'],
]) test('no submission: '+name,async()=>{
  const m=mock(); await m.send('start');assert.equal(await m.page(url||id,html,opts),0);
  assert.notEqual(m.session.status,'sent');
});
test('delayed autofill and hidden duplicate',async()=>{
  const m=mock();await m.send('start');
  assert.equal(await m.page(id,form.replace('fake','')+'<button hidden>登录</button>',{tick:(d,i)=>{if(i===3)d.querySelector('[type=password]').value='dummy'}}),1);
});
test('logout skips one landing, unrelated services stay enabled',async()=>{
  const m=mock();await m.send('start');await m.send('logout',home);
  assert.ok(!m.local.paused);assert.equal(m.session.flow,null);
  assert.equal(await m.page(learn,landing),0);
  assert.equal(await m.page(learn,landing),1);
});
test('parallel tabs and timeout',async()=>{
  const m=mock();assert.deepEqual(await Promise.all([m.send('start'),m.send('start',learn,2)]),[true,false]);
  m.advance();assert.equal(await m.send('inspect',id),false);assert.equal(await m.send('start',learn,2),true);
});
test('unexpected redirects and direct visits',async()=>{
  const m=mock();assert.equal(await m.page(id,form.replace('网络学堂2018','未知系统')),0);
  assert.equal(await m.page(learn,landing),1);assert.equal(await m.page(learn,landing),0);
  assert.equal(await m.page(id,form),0);
});
test('tab close releases lock',async()=>{
  const m=mock();await m.send('start');await m.removed(1);assert.equal(await m.send('start',learn,2),true);
});
test('frames, background tabs, mismatched documents ignored',async()=>{
  const m=mock();for(const extra of [{frameId:1},{tab:{id:1,active:false}}])assert.equal(await m.send('start',learn,1,'doc',extra),false);
  await m.send('start');assert.equal(await m.send('inspect',id,1,'doc',{},'网络学堂2018'),true);assert.equal(await m.send('submit',id,1,'other',{},'网络学堂2018'),false);
});
test('popup reflects worker state, pause and resume',async()=>{
  const m=mock(), dom=new JSDOM(read('popup.html'),{runScripts:'outside-only'});
  const w=dom.window, d=w.document;
  w.chrome={runtime:{sendMessage:({kind})=>m.send(kind,popup)},storage:{local:{get:async()=>m.local,set:async data=>Object.assign(m.local,data)},onChanged:{addListener(){}}}};
  w.eval(read('popup.js'));
  await new Promise(r=>setImmediate(r));
  const btn=d.querySelector('#toggle');
  assert.equal(btn.disabled,false);
  assert.equal(d.querySelector('h1').textContent,'已开启');
  await btn.onclick();
  assert.equal(btn.textContent,'恢复');
  assert.equal(m.local.paused,true);
  await btn.onclick();
  assert.equal(btn.textContent,'暂停');
  assert.equal(m.local.paused,false);
  d.querySelector('textarea').value='教务系统\n教务系统';
  await d.querySelector('#save').onclick();
  assert.equal(m.local.extra.join(','),'教务系统');
  dom.window.close();
});
test('wrong or missing success link does not clear active transaction',async()=>{
  const m=mock();await m.send('start');
  await m.page(home,success.replace('allcourse','other'));
  assert.equal(m.session.status,'starting');
});
test('no new login when already authenticated',async()=>{
  const m=mock();assert.equal(await m.page(home,success+landing),0);
  assert.equal(m.session.status,'success');
});
const infoForm=form.replaceAll('strong','h3').replace('网络学堂2018','<span>清华大学信息门户</span>');
for(const url of [id,id.slice(0,-2),id+'/']) test('Info direct '+url,async()=>{
  const m=mock();
  assert.equal(await m.page(url,infoForm),1);
  assert.equal(m.session.flow.service,'清华大学信息门户');
  assert.equal(await m.page(url,infoForm),0);
  m.advance();
  assert.equal((await m.send('state',popup)).status,'sent');
});
test('direct Learn redirect',async()=>{
  assert.equal(await mock().page(id,form),1);
});
test('Info cannot take over Learn flow',async()=>{
  const m=mock();await m.send('start');assert.equal(await m.page(id,infoForm),0);
});
test('additional services are opt-in with exact names',async()=>{
  const m=mock(), site=infoForm.replace('清华大学信息门户','校园服务');
  assert.equal(await m.page(id,site),0);
  m.local.extra=['校园服务'];
  assert.equal(await m.page(id,site.replace('校园服务','校园服务中心')),0);
  assert.equal(await m.page(id,site),1);
});
test('ambiguous or changed service',async()=>{
  assert.equal(await mock().page(id,infoForm+'<h3>您即将登录 网络学堂2018</h3>'),0);
  assert.equal(await mock().page(id,infoForm,{tick:d=>d.querySelector('span').textContent='网络学堂2018'}),0);
});
test('global pause applies to Info',async()=>{
  const m=mock();m.local.paused=true;assert.equal(await m.page(id,infoForm),0);
});

const real='<h3>您即将登录&nbsp;&nbsp;<i class="glyphicon glyphicon-log-in"></i>&nbsp;&nbsp;清华大学信息门户</h3><form id="theform" method="post"><input id="i_user" type="text" value="example"><input id="i_pass" type="password"><input type="hidden" name="i_pass" id="sm2pass"><a type="button" onclick="doLogin(); return false;">登录</a></form>';
function withVault(){
  const m=mock(async (name,msg)=>name==='cn.thu.local_login' && msg.op==='open' && msg.blob==='dummy'?{user:'example',password:'test-only'}:false);
  m.local.sealed='dummy';
  return m;
}
for(const value of ['example','']) test('Info local fill with username '+(value?'present':'absent'),async()=>{
  const m=withVault();
  let ok=false;
  assert.equal(await m.page(id.slice(0,-2),real.replace('example',value),{autofill:false,onClick:d=>{
    ok=d.querySelector('#i_user').value==='example' && d.querySelector('#i_pass').value==='test-only';
  }}),1);
  assert.ok(ok);
  assert.ok(!JSON.stringify([m.session,m.local]).includes('test-only'));
  assert.equal(await m.page(id,real),0);
});
for(const [name,html] of [
  ['different account',real.replace('example','different')],
  ['different form',real.replace('theform','unknown')],
  ['nonempty password',real.replace('type="password"','type="password" value="manual"')],
  ['changed action',real.replace('doLogin()','other()')],
  ['error',real+'您的用户名或密码不正确，请重试！'],
  ['unexpected destination',real.replace('method="post"','method="post" action="https://example.org/"')]
]) test('local fallback refused: '+name,async()=>assert.equal(await withVault().page(id,html,{autofill:false}),0));
test('native fallback restricted to owner document',async()=>{
  const m=withVault(),service='清华大学信息门户';
  assert.equal(await m.send('inspect',id,1,'a',{},service),true);
  assert.equal(await m.send('vault',id,1,'b',{},service),false);
  assert.equal(await m.send('vault',id,2,'a',{},service),false);
  assert.equal(await m.send('vault',learn,1,'a',{},service),false);
  assert.equal((await m.send('vault',id,1,'a',{},service)).user,'example');
  assert.equal(await m.send('vault',id,1,'a',{},service),false);
});
test('Edge fill after 12 seconds',async()=>{
  assert.equal(await mock().page(id,real,{tick:(d,i)=>{if(i===40)d.querySelector('#i_pass').value='late'}}),1);
});
test('popup save, verify, reset paused state and forget',async()=>{
  const m=mock(), dom=new JSDOM(read('popup.html'),{runScripts:'outside-only'});
  const w=dom.window,d=w.document;
  m.local.paused=true;
  w.chrome={runtime:{sendMessage:({kind})=>m.send(kind,popup),sendNativeMessage:async(_,msg)=>{
    if(msg.op==='ping')return {ok:true};
    if(msg.op==='seal')return {blob:'opaque'};
    if(msg.op==='open'&&msg.blob==='opaque')return {user:'example',password:'fake'};
    return {};
  }},storage:{local:{get:async()=>m.local,set:async data=>Object.assign(m.local,data),remove:async key=>delete m.local[key]},onChanged:{addListener(){}}}};
  w.eval(read('popup.js'));
  await new Promise(r=>setImmediate(r));
  const el=id=>d.getElementById(id);
  assert.equal(el('store').disabled,false);
  el('user').value='example';
  el('password').value='fake';
  await el('store').onclick();
  assert.deepEqual(m.local,{paused:false,sealed:'opaque'});
  assert.equal(el('password').value,'');
  assert.ok(el('vaultStatus').textContent.includes('已加密保存'));
  await el('forget').onclick();
  assert.equal(m.local.sealed,undefined);
  dom.window.close();
});
const direct='https://id.tsinghua.edu.cn/f/login';
const directForm='<nav><a href="/f/login">登录</a></nav><title>登录 - 清华大学用户电子身份服务系统</title><form class="form-signin tabbox show" method="post" id="zhmi"><input id="username" type="text"><input id="password" type="password"><input id="i_code" hidden><button type="button" onclick="$.submitForm();">登 录</button></form>';
test('standalone login with local vault',async()=>{
  const m=withVault();assert.equal(await m.page(direct,directForm,{autofill:false}),1);
  assert.equal(await m.page(direct,directForm,{autofill:false}),0);
});
test('standalone login with Edge autofill',async()=>{
  assert.equal(await mock().page(direct,directForm.replace('id="username"','id="username" value="example"').replace('id="password"','id="password" value="example"')),1);
});
test('standalone CAPTCHA and nearby paths never clicked',async()=>{
  assert.equal(await withVault().page(direct,directForm.replace(' hidden','')),0);
  assert.equal(await withVault().page(direct+'Other',directForm),0);
});
test('new tab supersedes stale waiting Info page, stale messages fail',async()=>{
  const m=withVault(),name='清华大学信息门户';
  assert.equal(await m.send('inspect',id,1,'old',{},name),true);
  assert.equal(await m.page(id,real,{tab:2,autofill:false}),1);
  assert.equal(await m.send('submit',id,1,'old',{},name),false);
  assert.equal(await m.page(id,real,{tab:3,autofill:false}),0);
});
test('manual state does not prevent reload',async()=>{
  const m=withVault();
  await m.page(id,real.replace('example','other'),{autofill:false});
  assert.equal(m.session.status,'mismatch');
  assert.equal(await m.page(id,real,{autofill:false}),1);
});
test('Info and independent portal can run in succession',async()=>{
  const m=withVault();assert.equal(await m.page(id,real),1);
  assert.equal(await m.page(direct,directForm),1);
});

const infoUrl='https://info.tsinghua.edu.cn/f/info/xxfb_fg/xnzx/index';
const infoStuUrl='https://info.tsinghua.edu.cn/f/info/xxfb_fg/xnzx/stu/index';
const infoWorkUrl='https://info.tsinghua.edu.cn/f/info/gxfw_fg/common/index';
const infoLandingHtml='<div class="top"><div id="subnavmini" hidden><div class="tab"><div class="onload"><span class="dehmil">登录 </span></div></div></div><div class="tab"><div class="tab_line"><a class="onload"><i class="icon"></i><span class="dehmil">登录 </span></a></div></div></div>';
const infoNarrowHtml='<div class="top"><div id="subnavmini"><div class="tab"><div class="onload"><span class="dehmil">登录 </span></div></div></div><div class="tab"><div class="tab_line" hidden><a class="onload"><span class="dehmil">登录 </span></a></div></div></div>';
const infoSignedInHtml='<input type="hidden" id="userLoginedTag" value="1"><div class="tab active"><div class="tab_line"><a class="onload">登录</a><a id="logout">退出</a></div></div>';
const learnExpiredHtml='<title>登录超时</title><div class="bground"><p class="infoo">您未登录或登录失效</p><p class="re_log"><a class="chongxin" onclick="top.document.location=\'/\'">登录网络学堂</a></p></div>';

test('manifest matches exact Info, Learn and ID origins only',()=>{
  const m=JSON.parse(read('manifest.json'));
  assert.ok(m.content_scripts[0].matches.includes('https://info.tsinghua.edu.cn/*'));
  assert.ok(m.content_scripts[0].matches.includes('https://learn.tsinghua.edu.cn/*'));
  assert.ok(!m.content_scripts[0].matches.some(p=>p.includes('*.tsinghua.edu.cn')));
});
for(const url of [infoUrl,infoStuUrl,'https://info.tsinghua.edu.cn/']) test('Info landing auto-clicks login on '+url,async()=>{
  const m=withVault();
  assert.equal(await m.page(url,infoLandingHtml),1);
  assert.equal(m.session.status,'starting');
  assert.equal(m.session.flow.service,'清华大学信息门户');
  assert.equal(await m.page(id,real,{autofill:false}),1);
  assert.equal(m.session.status,'sent');
  assert.equal(await m.page(infoWorkUrl,infoSignedInHtml),0);
  assert.equal(m.session.status,'success');
  assert.equal(m.session.flow,null);
});
test('Info narrow viewport falls back to #subnavmini .onload',async()=>{
  const m=mock();
  assert.equal(await m.page(infoUrl,infoNarrowHtml),1);
  assert.equal(m.session.flow.service,'清华大学信息门户');
});
test('Info existing SSO goes straight to signed-in page',async()=>{
  const m=mock();
  assert.equal(await m.page(infoUrl,infoLandingHtml),1);
  assert.equal(await m.page(infoWorkUrl,infoSignedInHtml),0);
  assert.equal(m.session.status,'success');
  assert.equal(m.session.flow,null);
});
test('Info already signed in never clicks login',async()=>{
  const m=mock();
  assert.equal(await m.page(infoUrl,infoSignedInHtml),0);
  assert.equal(m.session.status,'success');
});
test('Info detail page does not auto-click login',async()=>{
  const m=mock();
  assert.equal(await m.page('https://info.tsinghua.edu.cn/f/info/xxfb_fg/xnzx/template/detail?xxid=1',infoLandingHtml),0);
  assert.equal(m.session.flow,undefined);
});
test('Info logout skips one Info landing without blocking Learn',async()=>{
  const m=mock();
  await m.send('logout',infoWorkUrl,1,'d1',{},'清华大学信息门户');
  assert.equal(m.session.status,'logout');
  assert.equal(await m.page(infoUrl,infoLandingHtml),0);
  assert.equal(await m.page(learn,landing,{tab:2}),1);
  m.advance();
  assert.equal(await m.page(infoUrl,infoLandingHtml),1);
});
test('Info landing loop and cross-service isolation',async()=>{
  const m=withVault();
  assert.equal(await m.page(infoUrl,infoLandingHtml),1);
  assert.equal(await m.page(infoUrl,infoLandingHtml),0);
  assert.equal(m.session.status,'failed');
  const m2=withVault();
  assert.equal(await m2.page(infoUrl,infoLandingHtml),1);
  assert.equal(await m2.page(id,form),0);
});
test('per-service cooldown isolates Info and Learn',async()=>{
  const m=withVault();
  assert.equal(await m.page(id,real,{autofill:false}),1);
  assert.equal(await m.page(infoUrl,infoLandingHtml),0);
  assert.equal(await m.page(learn,landing,{tab:2}),1);
  assert.equal(await m.page(id,form,{tab:2}),1);
  assert.equal(await m.page(id,real,{autofill:false}),0);
});
for(const url of [home,'https://learn.tsinghua.edu.cn/f/wlxt/index/course/student/course?wlkcid=1'])
  test('Learn expired page relogins seamlessly from '+url,async()=>{
    const m=withVault();
    assert.equal(await m.page(url,learnExpiredHtml),1);
    assert.equal(m.session.flow.phase,'relogin');
    assert.equal(await m.page(learn,landing),1);
    assert.equal(m.session.flow.phase,'start');
    assert.equal(await m.page(id,form),1);
    assert.equal(await m.page(home,success),0);
    assert.equal(m.session.status,'success');
  });
test('Learn expired page refuses loop, logout skip, pause and untrusted onclick',async()=>{
  const m=mock();
  assert.equal(await m.page(home,learnExpiredHtml),1);
  assert.equal(await m.page(home,learnExpiredHtml),0);
  assert.equal(m.session.status,'failed');
  const m2=mock();
  await m2.send('logout',home);
  assert.equal(await m2.page(home,learnExpiredHtml),0);
  const m3=mock();
  m3.local.paused=true;
  assert.equal(await m3.page(home,learnExpiredHtml),0);
  assert.equal(await m3.page(infoUrl,infoLandingHtml),0);
  assert.equal(await mock().page(home,learnExpiredHtml.replace("location='/'","location='https://example.org/'")),0);
});
