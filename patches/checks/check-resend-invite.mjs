// Needs nodemailer 10.1.4 beside this file (npm i --no-save nodemailer@10.1.4), node 22.18+. Usage:
// node check-resend-invite.mjs <src>/packages/emails/lib/resendInviteTransport.ts: the invite reaches the API intact
// (fetch stubbed, no mail sent)
import assert from 'node:assert';import {createRequire} from 'node:module';
const {resendInviteTransport:T,resendApiKey}=await import(process.argv[2]);
const nm=createRequire(import.meta.url)('nodemailer');let req;let status=200;
globalThis.fetch=async(u,o)=>{req={u,o,b:JSON.parse(o.body)};return new Response('{"id":"1"}',{status})};
const ics='BEGIN:VCALENDAR\r\nMETHOD:CANCEL\r\nSUMMARY:Zoë\r\nEND:VCALENDAR\r\n';
const m={headers:undefined,from:'Ben Hart <cal@x.dev>',to:'Zoë B <g@x.dev>',replyTo:'a@x.dev, b@x.dev',subject:'Hi\nthere',html:'<p>h</p>',text:'t',icalEvent:{filename:'event.ics',content:ics,method:'CANCEL'}};
await nm.createTransport(T('k')).sendMail(m);
assert.equal(req.u,'https://api.resend.com/emails');assert.equal(req.o.headers.Authorization,'Bearer k');
assert.deepEqual(req.b.to,['g@x.dev']);assert.deepEqual(req.b.reply_to,['a@x.dev','b@x.dev']);
assert.equal(req.b.from,m.from);assert.equal(req.b.subject,'Hi there');assert.equal(req.b.html,m.html);assert.equal(req.b.text,'t');
const [a]=req.b.attachments;assert.equal(a.content_type,'text/calendar; charset=utf-8; method=CANCEL');assert.equal(Buffer.from(a.content,'base64').toString(),ics);
await nm.createTransport(T('k')).sendMail({...m,to:'h1@x.dev,h2@x.dev',replyTo:undefined});
assert.deepEqual(req.b.to,['h1@x.dev','h2@x.dev']);assert(!('reply_to' in req.b));
status=429;await assert.rejects(nm.createTransport(T('k')).sendMail(m),/Resend API 429/);
for(const k of ['RESEND_API_KEY','EMAIL_SERVER_HOST','EMAIL_SERVER_PASSWORD'])delete process.env[k];
assert.equal(resendApiKey(),undefined);process.env.EMAIL_SERVER_PASSWORD='p';process.env.EMAIL_SERVER_HOST='smtp.other.com';assert.equal(resendApiKey(),undefined);
process.env.EMAIL_SERVER_HOST='smtp.resend.com';assert.equal(resendApiKey(),'p');
console.log('ok');
