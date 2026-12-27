// Needs ics@2.37.0, rrule and ical.js beside this file (npm i --no-save), node 24. Usage:
// node --experimental-transform-types check-host-invite.mjs <src>/packages/emails/lib
// Host's and guest's .ics for request, reschedule and cancel, from the real generator, read back with ical.js.
import assert from 'node:assert';import {createRequire,registerHooks} from 'node:module';import {pathToFileURL} from 'node:url';
const stub={'@calcom/lib/CalEventParser':'export const getRichDescription=e=>"Who: "+e.organizer.email;export const getVideoCallUrlFromCalEvent=()=>""',
 '@calcom/lib/constants':'export const ORGANIZER_EMAIL_EXEMPT_DOMAINS="";export const EMAIL_FROM_NAME="Cal booking"',
 '@calcom/lib/errorCodes':'export const ErrorCode={}','@calcom/lib/errors':'export class ErrorWithCode extends Error{}'};
const req=createRequire(import.meta.url);
for(const [m,n] of [['ics','createEvent'],['rrule','RRule']]){globalThis['_'+n]=req(m)[n];stub[m]='export const '+n+'=globalThis._'+n}
registerHooks({resolve:(s,c,n)=>s in stub?{url:'data:text/javascript,'+encodeURIComponent(stub[s]),shortCircuit:true}:n(s==='./generateIcsString'?s+'.ts':s,c)});
process.env.EMAIL_FROM='cal@x.dev';
const {default:gen,GenerateIcsRole:R}=await import(pathToFileURL(process.argv[2]+'/generateIcsFile.ts'));
const ICAL=(m=>m.default??m)(req('ical.js')),host='host@x.dev',guest='guest@y.dev';
const ev={uid:'u1',iCalUID:'u1@Cal.diy',title:'30 min between Host and Guest',type:'30min',organizer:{name:'Host',email:host},attendees:[{name:'Guest',email:guest}]};
const read=(o,role,status)=>{const f=gen({calEvent:{...ev,...o},role,status}),c=new ICAL.Component(ICAL.parse(f.content)),v=c.getFirstSubcomponent('vevent');
 const g=k=>v.getFirstPropertyValue(k),mail=p=>p.getFirstValue().replace(/^mailto:/i,'');
 assert.equal(c.getAllSubcomponents('vevent').length,1);assert.equal(c.getFirstPropertyValue('method'),f.method);
 return {method:f.method,status:g('status'),uid:g('uid'),seq:g('sequence')??0,start:g('dtstart').toString(),title:g('summary'),desc:g('description'),org:mail(v.getFirstProperty('organizer')),
  att:v.getAllProperties('attendee').map(p=>`${mail(p)} ${p.getParameter('partstat')}`)}};
const a={startTime:'2027-01-20T20:30:00Z',endTime:'2027-01-20T21:00:00Z'},b={startTime:'2027-01-21T15:00:00Z',endTime:'2027-01-21T15:30:00Z'};
const steps=[['request',{...a,iCalSequence:0},'CONFIRMED','REQUEST'],['reschedule',{...b,iCalSequence:1},'CONFIRMED','REQUEST'],['cancel',{...b,iCalSequence:2},'CANCELLED','CANCEL']];
for(const dest of [undefined,[],[{integration:''}],[{integration:'ics-feed_calendar'}]])steps.forEach(([n,o,status,method],seq)=>{
 const h=read({...o,destinationCalendar:dest},R.ORGANIZER,status),g=read({...o,destinationCalendar:dest},R.ATTENDEE,status);
 if(!dest)console.log(n,'\n  host ',JSON.stringify(h),'\n  guest',JSON.stringify(g));
 const same={method,status,uid:'u1@Cal.diy',seq,start:o.startTime,title:ev.title,desc:'Who: '+host};
 assert.deepEqual(h,{...same,org:'cal@x.dev',att:[host+' ACCEPTED',guest+' ACCEPTED']});
 assert.deepEqual(g,{...same,org:host,att:[guest+' ACCEPTED']});
});
// unchanged: a host whose calendar cal writes to, and no EMAIL_FROM
assert.equal(read({...a,destinationCalendar:[{integration:'google_calendar'}]},R.ORGANIZER,'CONFIRMED').org,host);
// a guest never sees a hidden host address
assert(!JSON.stringify(read({...a,hideOrganizerEmail:true},R.ATTENDEE,'CONFIRMED')).replace('Who: '+host,'').includes(host));
delete process.env.EMAIL_FROM;assert.equal(read(a,R.ORGANIZER,'CONFIRMED').org,host);
console.log('ok');
