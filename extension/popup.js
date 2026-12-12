const labels = {
  logout:['本次退出已保留','重新打开 Info 或学堂时可再次自动登录，其他系统不受影响。'],
  mismatch:['账号不一致','页面用户名和本机保存的账号不同。请确认学号或用户名后手动登录。'],
  challenge:['请查看认证提示','页面出现验证或登录错误。请手动完成。'],
  missing:['未设置本机账号','Edge 没有填好密码。请在下方设置本机账号或手动登录。'],
  hostError:['本机账号读取失败','请检查本机组件或重新保存账号。'],
  unknownForm:['没有识别到密码表单','请确认当前选择的是用户密码登录。'],
  ready:['已开启','支持在 Info、学堂界面自动发起登录，及统一登录页和自选系统自动填充。优先使用 Edge，未填时使用本机账号。'],
  paused:['已暂停','扩展不会再发起登录。恢复后请重新打开目标网站。'],
  starting:['正在进入统一认证','等待学校返回登录结果。'],
  waiting:['等待账号填充','如需选择账号，请手动选择并登录。'],
  sent:['已点击登录','登录结果请查看目标网站。如有验证提示，请手动完成。'],
  failed:['未确认登录成功','本次尝试已停止。请查看当前页面的提示，手动登录。'],
  manual:['请手动登录','自动填充未完成、需要验证或页面已变化。扩展已停止本次操作。'],
  success:['上次已自动登录','已确认进入 Info 或网络学堂已登录页面。']
};
const send = kind=>chrome.runtime.sendMessage({kind});
const toggle=document.querySelector('#toggle');
async function render() {
  const {paused,status}=await send('state');
  const [title,detail]=labels[status] || labels.ready;
  document.querySelector('h1').textContent=title;
  document.querySelector('p').textContent=detail;
  toggle.textContent=paused?'恢复':'暂停';
  toggle.disabled=false;
}
toggle.onclick=async()=>{toggle.disabled=true;await send('toggle');await render()};
document.querySelector('#open').onclick=async()=>{await send('open');window.close()};
chrome.storage.onChanged.addListener(render);
render();

document.querySelector('#info').onclick=async()=>{await send('info');window.close()};
const fields=document.querySelector('textarea');
const result=document.querySelector('#result');
async function loadSites(){
  fields.disabled=true;
  fields.value=((await chrome.storage.local.get('extra')).extra || []).join('\n');
  fields.disabled=false;
}
fields.oninput=()=>{result.textContent=''};
document.querySelector('#save').onclick=async()=>{
  if(fields.disabled) return;
  const extra=[...new Set(fields.value.split(/\r?\n/).map(s=>s.replace(/\s/g,'')).filter(Boolean))];
  if(extra.some(s=>s.length>80 || /[*「」“”]/.test(s))) {
    result.textContent='请填写完整名称，不含引号或 *';
    return;
  }
  await chrome.storage.local.set({extra});
  result.textContent='已保存，请重新打开网站';
};
loadSites();
const el = id=>document.getElementById(id);
const callHost = msg=>chrome.runtime.sendNativeMessage('cn.thu.local_login',msg);
async function initVault(){
  const {sealed}=await chrome.storage.local.get('sealed');
  el('vault').open=!sealed;
  try {
    if(!(await callHost({op:'ping'})).ok) throw Error();
    el('vaultStatus').textContent=sealed?'本机账号已保存。':'尚未设置。请在这里输入一次账号和密码。';
    el('store').disabled=false;
  } catch {
    el('vaultStatus').textContent='未连接本机组件。请核对扩展 ID '+chrome.runtime.id;
  }
}
el('store').onclick=async()=>{
  const user=el('user').value.trim(), password=el('password').value;
  if(!user||!password){el('vaultStatus').textContent='请同时填写账号和密码。';return}
  el('store').disabled=true;
  try {
    const {blob}=await callHost({op:'seal',user,password});
    if(!blob) throw Error();
    const check=await callHost({op:'open',blob});
    if(check.user!==user || check.password!==password) throw Error();
    await chrome.storage.local.set({sealed:blob,paused:false});
    await send('reset');
    el('user').value='';
    el('vaultStatus').textContent='已加密保存。请刷新登录页。';
  } catch {el('vaultStatus').textContent='保存失败，请检查本机组件。'}
  finally {el('password').value='';el('store').disabled=false;}
};
el('forget').onclick=async()=>{
  await chrome.storage.local.remove('sealed');
  el('password').value='';el('user').value='';
  el('vaultStatus').textContent='已清除。仍可使用 Edge 自动填充。';
};
initVault();
