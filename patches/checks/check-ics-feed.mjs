// Needs ical.js 1.5.0 and dayjs beside this file (npm i --no-save ical.js@1.5.0 dayjs), node 22.18+. Usage:
// node check-ics-feed.mjs <src>/packages/app-store/ics-feedcalendar/lib/CalendarService.ts
// A slot's day asked alone (booking) must give the same busy times as the whole month (slot listing), and the right ones.
import assert from 'node:assert';import {registerHooks} from 'node:module';import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';
const stub={'@calcom/dayjs':`import d from ${JSON.stringify(import.meta.resolve('dayjs'))};${['utc','timezone','isBetween'].map(p=>`import ${p} from ${JSON.stringify(import.meta.resolve(`dayjs/plugin/${p}.js`))};d.extend(${p});`).join('')}export default d`,
 '@calcom/lib/crypto':'export const symmetricDecrypt=x=>x'};
const ical=import.meta.resolve('ical.js');
registerHooks({resolve:(s,c,n)=>s in stub?{url:'data:text/javascript,'+encodeURIComponent(stub[s]),shortCircuit:true}:s==='ical.js'?{url:ical,shortCircuit:true}:n(s,c)});
const f=join(mkdtempSync(join(tmpdir(),'ics-')),'service.mts');writeFileSync(f,readFileSync(process.argv[2]));
const svc=(await import(f)).default({key:JSON.stringify({urls:['x']})});
const D=86400e3,t0=Date.UTC(2027,0,1),iso=t=>new Date(t).toISOString();
const busy=async(rule,start,from,to)=>{const end=start.replace('T10','T11');
 globalThis.fetch=async()=>new Response(`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:s\r\nDTSTART:${start}\r\nDTEND:${end}\r\nRRULE:${rule}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`);
 return (await svc.getAvailability({dateFrom:iso(from),dateTo:iso(to),selectedCalendars:[]})).map(e=>e.start.slice(0,10))};
const every=(first,step)=>{const o=[];for(let t=first;t<t0+31*D;t+=step*D)if(t>=t0)o.push(iso(t).slice(0,10));return o};
let bad=0;
for(const [rule,start,want] of [
 ['FREQ=YEARLY','20200612T100000Z',[]],
 ['FREQ=YEARLY','20200115T100000Z',['2027-01-15']],
 ['FREQ=WEEKLY;COUNT=3','20250106T100000Z',[]],
 ['FREQ=DAILY;UNTIL=20250110T100000Z','20250106T100000Z',[]],
 ['FREQ=WEEKLY','20250106T100000Z',every(Date.UTC(2025,0,6),7)],
 ['FREQ=WEEKLY;INTERVAL=2','20250106T100000Z',every(Date.UTC(2025,0,6),14)],
 ['FREQ=WEEKLY;BYDAY=TU','20250107T100000Z',every(Date.UTC(2025,0,7),7)],
 ['FREQ=MONTHLY','20250120T100000Z',['2027-01-20']],
 ['FREQ=DAILY','20100101T100000Z',every(Date.UTC(2010,0,1),1)],   // more than 365 occurrences before the window
]){
 const month=await busy(rule,start,t0,t0+31*D-1),days=[];
 for(let d=0;d<31;d++)days.push(...await busy(rule,start,t0+d*D,t0+(d+1)*D-1));
 for(const [k,got] of [['month',month],['day by day',days]])
  try{assert.deepEqual(got,want)}catch{bad++;console.log(`FAIL ${rule} from ${start}, ${k}: got ${got.length} [${got.slice(0,3)}...], want ${want.length}`)}
}
console.log(bad?`${bad} failed`:'ok');process.exit(bad?1:0);
