import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const dir=path.dirname(fileURLToPath(import.meta.url));
export const scopes=['https://www.googleapis.com/auth/yt-analytics.readonly','https://www.googleapis.com/auth/youtube.readonly'];
export function client(){const c=JSON.parse(fs.readFileSync(path.join(dir,'client.json'),'utf8')).installed;if(!c?.client_id||!c?.client_secret)throw Error('Expected a Google Desktop app client.json');return c}
function dpapi(value, decrypt=false){
 const script=`Add-Type -AssemblyName System.Security; $v=[Console]::In.ReadToEnd(); $b=[Convert]::FromBase64String($v); $x=[System.Security.Cryptography.ProtectedData]::${decrypt?'Unprotect':'Protect'}($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($x))`;
 const p=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{input:value,encoding:'utf8',windowsHide:true});
 if(p.status!==0)throw Error('Windows credential protection failed');return p.stdout.trim();
}
export function save(t){fs.writeFileSync(path.join(dir,'token.dpapi'),dpapi(Buffer.from(JSON.stringify(t)).toString('base64')))}
function load(){return JSON.parse(Buffer.from(dpapi(fs.readFileSync(path.join(dir,'token.dpapi'),'utf8'),true),'base64').toString())}
export async function exchange(params){const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(params)});const d=await r.json();if(!r.ok)throw Error(`Google authorization failed: ${d.error||r.status}`);return d}
export async function access(){const t=load();if(t.expires_at>Date.now()+60000)return t.access_token;if(!t.refresh_token)throw Error('No refresh token; sign in again');const c=client();const n=await exchange({client_id:c.client_id,client_secret:c.client_secret,refresh_token:t.refresh_token,grant_type:'refresh_token'});const merged={...t,...n,expires_at:Date.now()+n.expires_in*1000};save(merged);return merged.access_token}
