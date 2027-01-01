// Shared by the GitHub Action and the public board. Only Actions can issue receipts.
function groupOf(r){return JSON.stringify([r.id,r.team,r.members.map(x=>x.id)])}
function compare(a,b){return Date.parse(a.utc)-Date.parse(b.utc)||a.number-b.number}
function aggregate(rows){
 const groups=new Map(),complete=[];
 for(const row of rows){
  if(row.user?.login!=='github-actions[bot]'||row.user.type!=='Bot'||row.pull_request||row.title!=='Cryptophonics · Verified entry · I.I.I')continue;
  try{
   const r=JSON.parse(row.body.match(/<!--entry-v4 (.+) -->/)[1]);
   if(r.id!=='I.I.I'||!Number.isSafeInteger(r.number)||!Number.isFinite(Date.parse(r.utc))||
      typeof r.team!=='string'||!Array.isArray(r.members)||!r.members.length||
      (r.team===''?r.members.length!==1:r.members.length<2)||
      !r.members.every((x,i)=>Number.isSafeInteger(x.id)&&/^[a-z0-9-]{1,39}$/i.test(x.login)&&(!i||x.id>r.members[i-1].id))||
      !r.members.some(x=>x.id===r.author))continue;
   const key=groupOf(r);
   if(!groups.has(key))groups.set(key,new Map());
   const roster=groups.get(key),old=roster.get(r.author);
   if(!old||compare(r,old)<0)roster.set(r.author,r);
  }catch{}
 }
 for(const roster of groups.values()){
  const last=[...roster.values()].sort(compare).pop();
  if(roster.size===last.members.length)complete.push({...last,accounts:last.members.map(m=>m.login)});
 }
 return {groups,complete:complete.sort(compare)}
}
import {readFileSync} from 'node:fs';
import {pbkdf2Sync,createDecipheriv} from 'node:crypto';
const root='/repos/'+process.env.GITHUB_REPOSITORY;
async function api(path,data,method=data?'POST':'GET'){
 const r=await fetch('https://api.github.com'+path,{method,headers:{Authorization:'Bearer '+process.env.GH_TOKEN,Accept:'application/vnd.github+json','Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});
 if(r.status===404&&path.startsWith('/users/'))return null;
 if(!r.ok)throw Error('GitHub API returned '+r.status);
 return r.json();
}
const packet=JSON.parse(readFileSync('merry-enigmas/discographies/cannot-the-primary-be-prime/be-guided-by-the-white-rabbit.html','utf8').match(/sealed=(\[.*?\]);/)[1]);
function accepts(s,p){
 const k=s.toUpperCase().replace(/[\s,،;·.\u200B-\u200F\uFEFF\u2013\u2014\x2D]/g,'');
 if(!/^[A-G]{11}$/.test(k))return false;
 const b=x=>Buffer.from(x,'base64'), box=b(p.box);
 const key=pbkdf2Sync(k,b(p.salt),600000,32,'sha256');
 const c=createDecipheriv('aes-256-gcm',key,b(p.iv));
 c.setAuthTag(box.subarray(-16));c.update(box.subarray(0,-16));
 try{c.final();return true}catch{return false}
}
export async function verify(issue,request=api){
 const path=root+'/issues/'+issue.number;
 const reply=body=>request(path+'/comments',{body});
 const sections=(issue.body||'').replace(/\r/g,'').split(/^### /m).slice(1);
 const f=new Map(sections.map(s=>[s.split('\n')[0].trim(),s.slice(s.indexOf('\n')).trim()]));
 if(f.get('Enigma')!=='I.I.I — Cannot the Primary Be Prime?' || f.size!==7||sections.length!==7)return reply('Please resubmit with the current Opus I form.');
 const members=(f.get('GitHub accounts')||'').split(/[\s,]+/).filter(Boolean);
 const names=[...new Set(members.map(x=>x.slice(1).toLowerCase()))];
 const mode=f.get('Entry'),solo=mode==='Individual';
 const team=(f.get('Team name')||'').normalize('NFC').trim().replace(/\s+/gu,' ');
 if(solo?team!=='Solo':mode!=='Team'||/^solo$/i.test(team)||!/^\p{L}[\p{L}\p{M}\p{N} .'-]{0,59}$/u.test(team))
  return reply('Use Solo for an individual or the agreed team name for a team. Submit a new issue.');
 if(!/^[-*] \[x\] I agree to public credit and public answers\.$/i.test(f.get('Consent')||'')||
 !members.every(n=>/^@[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(n))||
 !names.includes(issue.user.login.toLowerCase())||names.length!==members.length||issue.user.type!=='User'||
 (solo?names.length!==1:names.length<2))
 return reply('Check consent and list each account exactly once, including your own. Submit a new issue.');
 if(!['Without 1','With 1'].every((label,i)=>accepts(f.get(label)||'',packet[i])))return reply('The pair did not verify. Try the puzzle again and submit a new issue.');
 const people=[];
 for(const name of names){
  const u=await request('/users/'+name);
  if(!u||u.type!=='User'||u.login.toLowerCase()!==name||!Number.isSafeInteger(u.id))return reply('Check the roster and resubmit. Each username must identify a personal GitHub account.');
  people.push({id:u.id,login:u.login});
 }
 people.sort((a,b)=>a.id-b.id);
 if(!people.some(x=>x.id===issue.user.id&&x.login.toLowerCase()===issue.user.login.toLowerCase())||new Set(people.map(x=>x.id)).size!==people.length)
  return reply('The submitting account does not match the roster. Check every account and resubmit.');
 const r={id:'I.I.I',number:issue.number,utc:issue.created_at,author:issue.user.id,team:solo?'':team,members:people};
 const index=root+'/issues';
 const saved=await request(index,{title:'Cryptophonics · Verified entry · I.I.I',body:'One verified submission for Opus I. Team credit requires a separate verified submission from every account.\n\n<!--entry-v4 '+JSON.stringify(r)+' -->'});
 await request(index+'/'+saved.number,{state:'closed'},'PATCH');
 const rows=[saved];
 for(let page=1;;page++){
  const batch=await request(index+'?creator=github-actions%5Bbot%5D&state=all&per_page=100&page='+page);
  rows.push(...batch);if(batch.length<100)break;
 }
 const {groups,complete}=aggregate(rows),count=groups.get(groupOf(r))?.size||0;
 if(count<people.length)return reply('Your two keys were verified. Team progress at this check — '+count+' of '+people.length+'. Every teammate needs their own matching entry. Check spelling and roster if progress stalls.');
 return reply((solo?'Individual verified.':'All team members verified.')+' The Hall uses the earliest complete entry. Check the live board for the result.');
}
if(process.env.GITHUB_EVENT_PATH)await verify(JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8')).issue);
