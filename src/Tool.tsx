import { useEffect, useMemo, useState } from "react";
import { shareText, useBackup } from "./Workspace";
import { trackEvent } from "./lib/track";
const standard=["Minute","Hour","Day of month","Month","Day of week"] as const;
const bounds:Record<string,[number,number]>={Second:[0,59],Minute:[0,59],Hour:[0,23],"Day of month":[1,31],Month:[1,12],"Day of week":[0,7]};
const monthNames=["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
const dayNames=["SUN","MON","TUE","WED","THU","FRI","SAT"];
const presets={"NSE weekdays · 09:15 IST":"45 3 * * 1-5","Every 6 hours":"0 */6 * * *","Midnight UTC":"0 0 * * *","Every 5 minutes":"*/5 * * * *","First day of month":"0 0 1 * *"};
type Data={expression:string;saved:{name:string;expression:string}[]};
const initial=():Data=>({expression:"*/15 9-15 * * 1-5",saved:[]});
function valid(v:unknown):v is Data{
 if(!v||typeof v!=="object")return false;const d=v as Data;
 return typeof d.expression==="string"&&d.expression.length<=180&&Array.isArray(d.saved)&&d.saved.length<=20&&d.saved.every(s=>s&&typeof s.name==="string"&&s.name.length<=55&&typeof s.expression==="string"&&s.expression.length<=180);
}
type Field={name:string;raw:string;values:number[];wild:boolean};
function field(name:string,raw:string):Field{
 const [min,max]=bounds[name],found=new Set<number>();
 const numeric=(v:string)=>{
  const names=name==="Month"?monthNames:name==="Day of week"?dayNames:[];
  const alias=names.indexOf(v.toUpperCase());
  if(alias>=0)return alias+(name==="Month"?1:0);
  if(!/^\d{1,3}$/.test(v))throw Error(name+" has an invalid token "+v+".");
  const n=Number(v);
  if(n<min||n>max)throw Error(name+" must be between "+min+" and "+max+".");
  return n;
 };
 for(const part of raw.split(",")){
  const [selector,stepText,...extra]=part.split("/");
  const step=stepText===undefined?1:Number(stepText);
  if(extra.length||stepText!==undefined&&!/^\d{1,3}$/.test(stepText)||step<1||step>max-min+1)throw Error(name+" has an invalid step.");
  let from=min,to=max;
  if(selector!=="*"){
   const [left,right,...rest]=selector.split("-");
   if(rest.length)throw Error(name+" has an invalid range.");
   from=numeric(left);to=right===undefined?(stepText===undefined?from:max):numeric(right);
   if(from>to)throw Error(name+" range must increase.");
  }
  for(let n=from;n<=to;n+=step)found.add(name==="Day of week"&&n===7?0:n);
 }
 if(!found.size)throw Error(name+" is empty.");
 return {name,raw,values:[...found].sort((a,b)=>a-b),wild:raw.startsWith("*")};
}
export function parse(expression:string){
 const parts=expression.trim().split(/\s+/);
 if(parts.length!==5&&parts.length!==6)throw Error("Enter five fields, or six with seconds first.");
 const names=parts.length===5?[...standard]:["Second",...standard];
 const parsed=names.map((name,index)=>field(name,parts[index]));
 return {second:parts.length===5?field("Second","0"):parsed[0],fields:parsed,minutes:parts.length===5,raw:parts.join(" ")};
}
function upcoming(parsed:ReturnType<typeof parse>,now:number){
 const [minute,hour,dom,month,dow]=parsed.fields.slice(-5);
 const first=new Date(now);
 first.setUTCHours(0,0,0,0);
 const results:number[]=[];
 for(let day=0;day<366*8&&results.length<10;day++){
  const t=first.getTime()+day*86400000,date=new Date(t);
  if(!month.values.includes(date.getUTCMonth()+1))continue;
  const a=dom.values.includes(date.getUTCDate()),b=dow.values.includes(date.getUTCDay());
  if(!(dom.wild||dow.wild?a&&b:a||b))continue;
  for(const h of hour.values){
   if(t+(h+1)*3600000<=now)continue;
   for(const m of minute.values){
    const minutes=t+h*3600000+m*60000;
    if(minutes+60000<=now)continue;
    for(const s of parsed.second.values){
     const candidate=minutes+s*1000;
     if(candidate>now)results.push(candidate);
     if(results.length===10)return results;
    }
   }
  }
 }
 return results;
}
function format(date:number,zone:string){return new Intl.DateTimeFormat("en-GB",{timeZone:zone,month:"short",day:"numeric",year:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23",timeZoneName:"shortOffset"}).format(date);}
function relative(date:number,now:number){
 const s=Math.max(0,Math.ceil((date-now)/1000));
 return s>=86400?Math.floor(s/86400)+"d "+Math.floor(s%86400/3600)+"h":s>=3600?Math.floor(s/3600)+"h "+Math.floor(s%3600/60)+"m":s>=60?Math.floor(s/60)+"m "+s%60+"s":s+"s";
}
function timer(parsed:ReturnType<typeof parse>){
 const [minute,hour,dom,month,dow]=parsed.fields.slice(-5);
 const list=(f:Field,pad=true)=>f.raw==="*"?"*":f.values.map(n=>pad?String(n).padStart(2,"0"):["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][n]).join(",");
 const prefix=dow.raw==="*"?"":list(dow,false)+" ";
 const stamp=(d:string,m:string)=>"*-"+m+"-"+d+" "+list(hour)+":"+list(minute)+":"+list(parsed.second)+" UTC";
 const lines=dom.wild||dow.wild?[prefix+stamp(list(dom),list(month))]:[stamp(list(dom),list(month)),prefix+stamp("*",list(month))];
 return "[Timer]\n"+lines.map(line=>"OnCalendar="+line).join("\n");
}
export default function Tool(){
 const query=new URLSearchParams(location.search).get("cron");
 const {value,save,controls,setNotice}=useBackup(valid,initial),[name,setName]=useState(""),[now,setNow]=useState(Date.now),[out,setOut]=useState("workers");
 useEffect(()=>{
  if(query&&query.length<=180)save({...value,expression:query});
  const id=window.setInterval(()=>setNow(Date.now()),1000);
  return()=>clearInterval(id);
 },[]);
 const info=useMemo(()=>{try{return {parsed:parse(value.expression),error:""};}catch(err){return {parsed:undefined,error:err instanceof Error?err.message:"Invalid cron expression."};}},[value.expression]);
 const rows=useMemo(()=>info.parsed?upcoming(info.parsed,now):[],[info,now]);
 const fields=value.expression.trim().split(/\s+/),labels=fields.length===6?["Second",...standard]:standard;
 function set(expression:string){save({...value,expression});}
 const parsed=info.parsed;
 const snippet=parsed&&(out==="systemd"?timer(parsed):!parsed.minutes?"Use the systemd export for expressions with seconds.":out==="workers"?"[triggers]\ncrons = ["+JSON.stringify(parsed.raw)+"]":out==="linux"?"CRON_TZ=UTC\n"+parsed.raw+" /path/to/command":"on:\n  schedule:\n    - cron: '"+parsed.raw+"'");
 return <><section className="ui-card tool-panel"><h2>Cron expression</h2>
 <div className="tool-actions">{Object.entries(presets).map(([name,expr])=><button className="button-outline" key={name} onClick={()=>set(expr)}>{name}</button>)}</div>
 <label className="tool-field">Cron in UTC<input spellCheck={false} maxLength={180} value={value.expression} aria-invalid={!!info.error} onChange={e=>set(e.target.value)}/></label>
 <div className="cron-builder">{labels.map((label,i)=><label className="tool-field" key={label}>{label}<input aria-label={label} value={fields[i]??"*"} maxLength={35} onChange={e=>{
  const next=labels.map((_,idx)=>idx===i?e.target.value||"*":fields[idx]??"*");set(next.join(" "));
 }}/></label>)}</div>
 {info.error&&<p role="alert">{info.error}</p>}
 {parsed&&<p className="tool-help">{parsed.fields.map(f=>f.name.toLowerCase()+" "+(f.raw==="*"?"any":f.values.length>8?f.values.length+" values":f.values.join(", "))).join(" · ")}. When both day fields are restricted, matching either day is sufficient.</p>}
 </section><section className="ui-card tool-panel"><h2>Next ten runs</h2>
 {rows.length?<div className="cron-table" tabIndex={0} role="region" aria-label="Upcoming schedules"><table><thead><tr>{["UTC","IST · Kolkata","US Eastern","In"].map(t=><th scope="col" key={t}>{t}</th>)}</tr></thead>
 <tbody>{rows.map(t=><tr key={t}><td>{format(t,"UTC")}</td><td>{format(t,"Asia/Kolkata")}</td><td>{format(t,"America/New_York")}</td><td>{relative(t,now)}</td></tr>)}</tbody></table></div>:<p className="tool-help">{parsed?"No matching runs within eight years.":"Enter a valid expression to preview runs."}</p>}
 <label className="tool-field">Config format<select value={out} onChange={e=>setOut(e.target.value)}><option value="workers">Cloudflare Workers</option><option value="linux">Linux crontab</option><option value="github">GitHub Actions</option><option value="systemd">systemd</option></select></label>
 {snippet&&<pre className="tool-code">{snippet}</pre>}
 <div className="tool-actions"><button className="button-outline" disabled={!parsed||!parsed.minutes&&out!=="systemd"} onClick={async()=>{try{await shareText(snippet??"");trackEvent("activate");setNotice("Config copied.");}catch{setNotice("Couldn’t copy the config.");}}}>Copy config</button>
 <button className="button-outline" disabled={!parsed} onClick={async()=>{const url=new URL(location.origin);url.searchParams.set("cron",value.expression);try{await shareText(url.href);setNotice("Schedule link copied.");}catch{setNotice("Couldn’t copy the link.");}}}>Share Cron Link</button></div>
 <form onSubmit={e=>{e.preventDefault();if(!parsed||!name.trim())return;save({...value,saved:[{name:name.trim(),expression:value.expression},...value.saved.filter(r=>r.name!==name.trim())].slice(0,20)});setName("");setNotice("Schedule saved.");}}>
 <label className="tool-field">Favorite name<input value={name} maxLength={55} onChange={e=>setName(e.target.value)}/></label><button className="button-outline" disabled={!parsed||!name.trim()}>Save favorite</button></form>
 <div className="tool-actions">{value.saved.map(s=><button className="button-outline" key={s.name} onClick={()=>set(s.expression)}>{s.name}</button>)}</div>
 </section>{controls}</>;
}
