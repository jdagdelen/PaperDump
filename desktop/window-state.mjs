import fs from 'node:fs';import path from 'node:path';import {windowBounds} from '../lib/window-bounds.mjs';
export function readWindowState(userData,areas){let state={};try{state=JSON.parse(fs.readFileSync(path.join(userData,'window-state.json'),'utf8'));}catch{}return {...windowBounds(state.bounds,areas),maximized:state.maximized===true,fullscreen:state.fullscreen===true};}
export function rememberWindow(window,userData){
 let timer;const file=path.join(userData,'window-state.json');
 const save=()=>{clearTimeout(timer);if(window.isDestroyed()||window.isMinimized())return;try{fs.writeFileSync(file+'.tmp',JSON.stringify({bounds:window.getNormalBounds(),maximized:window.isMaximized(),fullscreen:window.isFullScreen()}));fs.renameSync(file+'.tmp',file);}catch(error){console.error('Could not save window size:',error.message);}};
 const schedule=()=>{clearTimeout(timer);timer=setTimeout(save,250);};
 for(const event of ['resize','move','maximize','unmaximize','enter-full-screen','leave-full-screen'])window.on(event,schedule);
 window.on('close',save);window.on('closed',()=>clearTimeout(timer));
}
