import test from 'node:test';
import assert from 'node:assert/strict';
import {decide} from './decision.mjs';

const ready = {top:true, active:true, started:true, idForm:true,
  service:'网络学堂2018', verifiedControls:true, usernamePresent:true,
  passwordPresent:true, autoFilled:true, stable:true};
const landing = {top:true, active:true, learnLanding:true, singleLoginButton:true};
const home = {top:true, active:true, studentHome:true, allCourses:true};
for (const [name,state,expected] of [
  ['学生首页',home,'success'],
  ['只有路径',{...home,allCourses:false},'idle'],
  ['公开首页',landing,'start-sso'],
  ['回到公开首页',{...landing,started:true},'manual'],
  ['主动退出',{...home,logout:true},'pause'],
  ['暂停后再次打开',{...landing,paused:true},'idle'],
  ['跳过密码页',{...home,started:true},'success'],
  ['自动填充完成',ready,'submit-once'],
  ['仅填用户名',{...ready,passwordPresent:false},'wait-fill'],
  ['填充超时',{...ready,passwordPresent:false,timedOut:true},'manual'],
  ['人工输入',{...ready,userEditing:true},'manual'],
  ['非自动填充',{...ready,autoFilled:false},'manual'],
  ['验证码',{...ready,challenge:true},'manual'],
  ['报错',{...ready,error:true},'manual'],
  ['表单不唯一',{...ready,verifiedControls:false},'manual'],
  ['其他系统',{...ready,service:'其他'},'idle'],
  ['直接打开认证页',{...ready,started:false},'idle'],
  ['后台页',{...ready,active:false},'idle'],
  ['嵌套页',{...ready,top:false},'idle'],
  ['另一标签正在登录',{...ready,otherTabBusy:true},'idle'],
  ['重复提交',{...ready,submitted:true},'wait-return'],
  ['旧请求',{...ready,expired:true},'idle'],
  ['提交后返回',{...home,submitted:true},'success']
]) test(name,()=>assert.equal(decide(state),expected));
