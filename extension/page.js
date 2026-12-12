(() => {
  if (window !== top) return;
  const info = location.origin === 'https://info.tsinghua.edu.cn';
  const learn = location.origin === 'https://learn.tsinghua.edu.cn';
  const direct = location.origin==='https://id.tsinghua.edu.cn' && /^\/f\/login\/?$/.test(location.pathname);
  const auth = direct || location.origin === 'https://id.tsinghua.edu.cn' &&
    /^\/do\/off\/ui\/auth\/login\/form\/[a-zA-Z0-9_-]+(?:\/0)?\/?$/.test(location.pathname);
  if (!info && !learn && !auth) return;
  const send = (kind,service) => {
    try { return chrome.runtime.sendMessage({kind,service}).catch(()=>false); }
    catch { return Promise.resolve(false); }
  };
  const compact = s => (s || '').replace(/[\s\uE000-\uF8FF]/g,'');
  const shown = e => !!e.getClientRects().length && !e.closest('[hidden],[inert],[aria-hidden=true]') &&
    e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true});
  const one = (selector, test=()=>true) => {
    const found = Array.from(document.querySelectorAll(selector)).filter(e=>shown(e) && test(e));
    return found.length === 1 ? found[0] : null;
  };
  const enabled = e => e && !e.matches(':disabled,[aria-disabled=true]') &&
    getComputedStyle(e).pointerEvents !== 'none';
  const active = () => document.visibilityState === 'visible' && document.hasFocus();
  let cancelled = false;
  window.addEventListener('pagehide',()=>{cancelled=true});
  if (learn) {
    document.addEventListener('click', event=>{
      const el = event.target.closest?.('a,button,[role=button]');
      if (event.isTrusted && el && /^(退出登录|logout|signout)$/i.test(compact(el.innerText || el.textContent))) {
        cancelled = true;
        void send('logout','网络学堂2018');
      }
    },true);
  }
  if (info) {
    document.addEventListener('click', event=>{
      const el = event.target.closest?.('#logout,a,button,[role=button]');
      if (event.isTrusted && el && (el.id === 'logout' ||
          /^(退出|退出登录|安全退出|logout|signout)$/i.test(compact(el.innerText || el.textContent)))) {
        cancelled = true;
        void send('logout','清华大学信息门户');
      }
    },true);
  }
  const home = '/f/wlxt/index/course/student/';
  const learnLandingPath = ['/', '/f/login','/f/login/'].includes(location.pathname);
  const learnExpiredPath = location.pathname.startsWith('/f/wlxt/');
  const learnLanding = () => learnLandingPath &&
    one('#loginButtonId', e=>/^(登录|login)$/i.test(compact(e.innerText || e.value || e.textContent)));
  const learnExpiredBtn = () => learnExpiredPath &&
    (document.title.includes('登录超时') ||
      Array.from(document.querySelectorAll('.infoo')).some(e=>shown(e) && compact(e.innerText || e.textContent).includes('您未登录或登录失效'))) &&
    one('a.chongxin', e=>/^(登录网络学堂|重新登录|login)$/i.test(compact(e.innerText || e.textContent)) &&
      /^top\.(?:document\.)?location\s*=\s*['"]\/['"];?$/.test(e.getAttribute('onclick')?.trim() || ''));
  const infoLandingPath = /^\/(?:f\/login|f\/info\/xxfb_fg\/xnzx(?:\/stu)?\/index)?\/?$/.test(location.pathname);
  const infoSignedIn = () => !!document.querySelector('#userLoginedTag,#logout,.tab.active,a[href*="/f/j_spring_security_logout"]');
  const infoLoginText = e => /^(登录|login)$/i.test(compact(e.innerText || e.textContent));
  const infoLanding = () => infoLandingPath && !infoSignedIn() && (
    one('.tab:not(.active) .tab_line > .onload', infoLoginText) ||
    one('#subnavmini .onload', infoLoginText) ||
    one('.onload', e => !e.closest('.tab.active') && infoLoginText(e))
  );
  const sleep = ms => new Promise(resolve=>setTimeout(resolve,ms));
  async function run() {
    if (info) {
      if (infoSignedIn()) return send('success','清华大学信息门户');
      if (!infoLandingPath) return;
    }
    if (learn && location.pathname === home) {
      for (let i=0; i<60 && !cancelled; i++) {
        if (one('a[href]',a=>compact(a.innerText || a.textContent)==='全部课程内容' &&
          a.origin===location.origin && a.pathname===home+'allcourse')) return send('success','网络学堂2018');
        if (learnExpiredBtn()) break;
        await sleep(250);
      }
      if (!learnExpiredBtn() || cancelled) return;
    } else if (learn && !learnLandingPath && !(learnExpiredPath && learnExpiredBtn())) {
      return;
    }
    let focusedAt = performance.now();
    if (!active()) await new Promise(resolve=>{
      function focus() {
        if (!active()) return;
        focusedAt = performance.now();
        window.removeEventListener('focus',focus);
        document.removeEventListener('visibilitychange',focus);
        resolve();
      }
      window.addEventListener('focus',focus);
      document.addEventListener('visibilitychange',focus);
    });
    if (cancelled) return;
    if (info || learn) {
      document.addEventListener('click',e=>{
        if(!e.isTrusted) return;
        if(e.target.closest?.('a,button,input,select,textarea,[role=button]') || performance.now()-focusedAt>200)
          cancelled=true;
      },true);
      const isRelogin = learn && !learnLandingPath;
      const find = info ? infoLanding : isRelogin ? learnExpiredBtn : learnLanding;
      const kind = isRelogin ? 'relogin' : 'start';
      const service = info ? '清华大学信息门户' : '网络学堂2018';
      for (let i=0; i<40 && !cancelled; i++) {
        if (!active()) { await sleep(200); continue; }
        if (info && infoSignedIn()) return send('success',service);
        const button = find();
        if (enabled(button)) {
          if (await send(kind,service) && !cancelled && active() && find()===button && enabled(button)) button.click();
          return;
        }
        await sleep(200);
      }
      return;
    }
    // Only use the complete visible service heading, never a substring of the page.
    const heading = () => {
      if(direct) return document.querySelector('form#zhmi') && document.title.includes('用户电子身份服务系统') ? '@id' : null;
      const title = one('h1,h2,h3,h4,[role=heading],strong', e=>
        !e.closest('h1 strong,h2 strong,h3 strong,h4 strong,[role=heading] strong') &&
        /^您即将登录/.test(compact(e.innerText)));
      return title && compact(title.innerText).match(/^您即将登录[：:]?[「“]?([^「」“”]{1,80})[」”]?$/)?.[1];
    };
    let service;
    for (let i=0; i<20 && active() && !cancelled; i++) {
      service=heading();
      if (service) break;
      await sleep(150);
    }
    if (!service || !active() || cancelled) return;
    let reason='manual';
    const stop = () => { if (!cancelled) { cancelled=true; void send(reason); } };
    let interacting=false;
    for (const name of ['keydown','pointerdown','paste','submit','beforeinput']) {
      document.addEventListener(name,e=>{
        if(!e.isTrusted) return;
        if((name==='pointerdown' || name==='keydown' && ['ArrowDown','Tab'].includes(e.key)) &&
            e.target.matches?.('input#i_user,input#i_pass,input#username,input#password')) {interacting=true;return}
        if(name==='beforeinput' && e.inputType==='insertReplacementText') return;
        stop();
      },true);
    }
    if(!await send('inspect',service)) return;
    // Reclaim a waiting page if a different tab held the flow while we were away.
    let refocus=false;
    window.addEventListener('blur',()=>{refocus=true});
    const inspect = () => {
      const text = compact(document.body.innerText);
      if (/登录失败|认证失败|密码错误|密码不正确|密码有误|请重试|请输入密码|账号被锁|安全验证|请扫码|二次验证|验证码/.test(text) ||
          Array.from(document.querySelectorAll('input#i_code,img#captcha,input[autocomplete="one-time-code"],[role=alert],iframe')).some(shown)) {reason='challenge'; return false;}
      if (heading() !== service) return false;
      const user = one(direct?'input#username':'input#i_user'), pass = one('input[type=password]');
      const button = one('button,a,input[type=submit],input[type=button],[role=button],div,span',
        e=>(!user?.form || user.form.contains(e)) && compact(e.tagName==='INPUT' ? e.value : e.innerText)==='登录' &&
          (e.matches('button,a,input,[role=button]') ||
           !e.children.length && !e.closest('a,button,[role=button]') && getComputedStyle(e).cursor==='pointer'));
      if (!enabled(user) || !enabled(pass) || !enabled(button) || user.form!==pass.form ||
          user.readOnly || pass.readOnly) return null;
      if ((pass.form && (pass.form.action && new URL(pass.form.action).origin!==location.origin ||
          pass.form.target && pass.form.target!=='_self')) ||
          button.form && button.form!==pass.form || button.hasAttribute('formaction') ||
          button.tagName==='A' && button.hasAttribute('href') && !/^(#|javascript:void\(0\);?)?$/.test(button.getAttribute('href'))) return false;
      return [user,pass,button];
    };
    // Local fallback is restricted to the university's password form.
    function official([user,pass,button]) {
      const form=user.form;
      if (direct) return location.origin==='https://id.tsinghua.edu.cn' && /^\/f\/login\/?$/.test(location.pathname) &&
        form?.id==='zhmi' && form.method==='post' && form.contains(button) &&
        user.type==='text' && pass.id==='password' && button.matches('button[type=button]') &&
        /^\$\.submitForm\(\);?$/.test(button.getAttribute('onclick')?.trim()||'');
      return location.origin==='https://id.tsinghua.edu.cn' &&
        /^\/do\/off\/ui\/auth\/login\/form\/[a-zA-Z0-9_-]+(?:\/0)?\/?$/.test(location.pathname) &&
        form?.id==='theform' && form.method==='post' && form.contains(button) &&
        user.type==='text' && pass.id==='i_pass' && button.matches('a[type=button]') &&
        /^doLogin\(\);?\s*(?:return false;?)?$/.test(button.getAttribute('onclick')?.trim()||'');
    }
    const same=(a,b)=>a && b && a.every((el,j)=>el===b[j]);
    let previous,asked=false;
    const ready=([u,p])=>u.value && p.value && p.matches(':autofill');
    const write=(field,value)=>{
      field.value=value;
      field.dispatchEvent(new Event('input',{bubbles:true}));
      field.dispatchEvent(new Event('change',{bubbles:true}));
    };
    for (let i=0;i<150 && !cancelled;i++) {
      if (!active()) { previous=null; await sleep(300); continue; }
      if(refocus && !interacting) {
        refocus=false;
        if(await send('inspect',service)) asked=false;
      }
      const current=inspect();
      if (current===false) break;
      if (same(current,previous)) {
        if (ready(current)) {
          if (!await send('submit',service)) return;
          const last=inspect();
          if (active() && !cancelled && same(current,last) && ready(last)) {
            cancelled=true;
            last[2].click();
          }
          return;
        }
        if (i>=4 && !asked && !interacting && !current[1].value && official(current)) {
          asked=true;
          const data=await send('vault',service);
          if(data?.hostError) {reason='hostError'; break}
          if(!data) reason='missing';
          if(data?.user && current[0].value && current[0].value.trim()!==data.user) reason='mismatch';
          if(data?.user && data.password && !cancelled && !interacting && active() &&
              same(current,inspect()) && official(current) && !current[1].value &&
              (!current[0].value || current[0].value.trim()===data.user)) {
            if(!await send('submit',service)) return;
            const last=inspect();
            if(!active() || cancelled || interacting || !same(current,last) || !official(last) ||
                last[1].value || (last[0].value && last[0].value.trim()!==data.user)) return;
            cancelled=true;
            if(!last[0].value) write(last[0],data.user);
            if(last[0].value!==data.user || last[1].value || !same(last,inspect()) || !official(last)) return;
            write(last[1],data.password);
            if(active() && same(last,inspect()) && official(last) && last[0].value===data.user &&
                last[1].value===data.password) last[2].click();
            else if(last[1].value===data.password) last[1].value='';
            return;
          }
        }
      }
      if (!current && !asked) reason='unknownForm';
      previous=current;
      await sleep(300);
    }
    stop();
  }
  run().catch(()=>{if(auth) void send('manual')});
})();
