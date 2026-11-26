// Decky 3.3.1 (@decky/ui 4, webpack Steam) and Decky 4.0 (@decky/ui 5, ES-module
// Steam) expose different finders. Every lookup must probe, fall back and fail soft.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const fixture=require('./helpers/steam-compat.cjs');
const quiet=()=>{const warnings=[];return {warnings,console:{warn:(...a)=>warnings.push(a.join(' ')),debug(){}}};};
const chat={ShowFriendChatDialog(){},ShowChatRoomGroupDialog(){}};

test('Decky 3.3.1: findModuleExport finds the store and findVar is not needed',()=>{
 const w=quiet();const c=fixture(w,{findModuleExport:f=>[1,null,chat].find(f)});
 assert.equal(c.findSteamObject('chat',e=>typeof e.ShowFriendChatDialog==='function'),chat);
 assert.equal(w.warnings.length,0);
});
test('Decky 4.0: an unexported store is found through findVar',()=>{
 const w=quiet();let varCalls=0;
 const c=fixture(w,{findModuleExport:()=>undefined,findVar:f=>{varCalls++;return [{},chat].find(f);}});
 assert.equal(c.findSteamObject('chat',e=>typeof e.ShowFriendChatDialog==='function'),chat);
 assert.equal(varCalls,1);
});
test('missing finders, throwing finders and throwing filters fail soft and warn once',()=>{
 const w=quiet();const c=fixture(w,{findModuleExport:()=>{throw new Error('boom');},findVar:f=>[{get ShowFriendChatDialog(){throw new Error('getter');}}].find(f)});
 assert.equal(c.findSteamObject('chat',e=>typeof e.ShowFriendChatDialog==='function'),null);
 assert.equal(c.findSteamObject('chat',e=>typeof e.ShowFriendChatDialog==='function'),null);
 assert.equal(w.warnings.filter(x=>x.includes('chat: not found')).length,1);
 const bare=quiet();assert.equal(fixture(bare).findSteamObject('none',()=>true),null);
});
test('the focus controller is read from GamepadNavTree (4.0) or FocusNavController (3.3.1)',()=>{
 const target={};const tree={m_ID:'MainNavMenuContainer',Root:{Element:{ownerDocument:{defaultView:target}}}};
 const modern=fixture({GamepadNavTree:{m_context:{m_controller:{m_ActiveContext:{m_rgGamepadNavigationTrees:[tree]}}}}});
 assert.equal(modern.getMainMenuWindow(),target);
 const legacy=fixture({FocusNavController:{m_LastActiveContext:{m_rgGamepadNavigationTrees:[tree]}}});
 assert.equal(legacy.getMainMenuWindow(),target);
 assert.deepEqual(Array.from(fixture({}).gamepadNavigationTrees()),[]);
});
test('class names include the class-map value and survive a missing class map',()=>{
 const c=fixture({},{classMap:[{Other:'x'},{ModalOverlayBackground:'_a1 _b2'}]});
 assert.deepEqual(Array.from(c.steamClassNames('ModalOverlayBackground')),['ModalOverlayBackground','_a1','_b2']);
 assert.deepEqual(Array.from(fixture({}).steamClassNames('Foo')),['Foo']);
});
test('the Decky panel is selected only through a present setActivePlugin',()=>{
 const picked=[];const state={setActivePlugin:n=>picked.push(n),publicState:()=>({plugins:[{name:'Discord'}]})};
 assert.equal(fixture({DeckyPluginLoader:{deckyState:state}}).selectDeckyPlugin('Discord'),true);
 assert.equal(fixture({DeckyPluginLoader:{deckyState:state}}).selectDeckyPlugin('Missing'),false);
 assert.deepEqual(picked,['Discord']);
 assert.equal(fixture({}).selectDeckyPlugin('Discord'),false);
 const w=quiet();w.DeckyPluginLoader={deckyState:{setActivePlugin(){throw new Error('x');}}};
 assert.equal(fixture(w).selectDeckyPlugin('Discord'),false);
});
test('the Steam menu is found from its focus-tree element when #root is absent',()=>{
 const patcher={exports:{},console:{debug(){}}};
 const src=fs.readFileSync(require.resolve('@decky/ui').replace(/index\.js$/,'utils/patcher.js'),'utf8');
 vm.runInNewContext(ts.transpileModule(src,{compilerOptions:{allowJs:true,module:ts.ModuleKind.CommonJS}}).outputText,patcher);
 const item=()=>null;
 const items=['Home','Library'].map(label=>({type:item,key:label,props:{label,route:'/'+label,onFocus(){},icon:'i'}}));
 const parent={type:()=>({props:{children:items}})};
 const node={memoizedProps:{navID:'MainNavMenuContainer'},return:parent};
 const element={['__reactFiber$abc']:{return:{return:node}}};
 const window={GamepadNavTree:{m_context:{m_controller:{m_ActiveContext:{m_rgGamepadNavigationTrees:[{m_ID:'MainNavMenuContainer',Root:{Element:element}}]}}}}};
 const find=(v,pred,seen=new Set())=>{if(!v||typeof v!=='object'||seen.has(v))return;seen.add(v);if(pred(v))return v;for(const c of Object.values(v)){const f=find(c,pred,seen);if(f)return f;}};
 const intervals=new Map();let seq=0;
 const context={window,document:{getElementById:()=>null},localStorage:{getItem:()=>null},console:{warn(){},debug(){}},
  setInterval:fn=>{intervals.set(++seq,fn);return seq;},clearInterval:id=>intervals.delete(id),exports:{},
  require:name=>name==='react'?{createElement:(type,p)=>({type,key:p.key,props:p})}:{afterPatch:patcher.exports.afterPatch,findInReactTree:find,getReactRoot:()=>null}};
 const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/steamMenu.tsx'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 vm.runInNewContext(code,context);
 const off=context.exports.registerSteamMenu({id:'discord',label:'Discord',route:'/discord',icon:'d',order:1});
 assert.equal(context.exports.steamMenuStatus(),'waiting-render');
 assert.deepEqual(parent.type().props.children.map(x=>x.props.label),['Home','Library','Discord']);
 off();assert.equal(context.exports.steamMenuStatus(),'inactive');
 window.GamepadNavTree=undefined;
 const off2=context.exports.registerSteamMenu({id:'discord',label:'Discord',route:'/discord',icon:'d',order:1});
 assert.equal(intervals.size,1,'keeps retrying without crashing');off2();
});
