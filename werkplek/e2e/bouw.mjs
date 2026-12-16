// Once per run: the server, the fictional BRP, and Python for the renderer.
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {python,wortel} from './omgeving.mjs';

const doe=(cmd,args)=>execFileSync(cmd,args,{cwd:wortel,stdio:['ignore','ignore','inherit']});

export default function bouw(){
  if(!existsSync(wortel+'/modules/js-runner.wasm')) doe('modules/js-runner/build.sh',[]);
  doe('cargo',['build','--release','-q','-p','openevents-server','-p','openevents-brp-proef']);
  if(process.env.E2E_PYTHON || existsSync(python)) return;
  // Only in this folder; nothing is installed system-wide.
  const basis=['python3.13','python3.12','python3'].find(p=>{ try{ execFileSync(p,['--version'],{stdio:'ignore'}); return true; }catch{ return false; } });
  if(!basis) throw new Error('De renderer heeft Python 3 nodig.');
  const venv=wortel+'/werkplek/renderer/.venv';
  doe(basis,['-m','venv',venv]);
  doe(venv+'/bin/pip',['install','-q','--disable-pip-version-check','-r','werkplek/renderer/requirements.txt']);
}
