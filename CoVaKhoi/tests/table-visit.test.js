import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../server/src/db.js';
import { seed, config } from '../server/src/seed.js';
import { createOrder, selectSeat, orderAction, quotation, track } from '../server/src/orders.js';
import { book, bookingAction, tableAction, publicTables } from '../server/src/booking.js';
import { settle, webhook, balance } from '../server/src/payments.js';
import { expireBookings } from '../server/src/expiry.js';
import { id, now } from '../server/src/common.js';

const phone = '0901234567';
const staff = { id:'test-staff',role:'STAFF' };
const member = {id:'test-member',role:'CUSTOMER',name:'Test member',phone};
const input = (more={}) => ({kind:'DINE_IN',method:'CASH',name:'Test guest',phone,items:[{id:'M01',qty:1}],...more});
const at = ms => new Date(Date.now()+ms).toISOString();
async function fixture(fn) {
  const dir = await mkdtemp(join(tmpdir(),'ck-visit-'));
  const old = {dir:process.env.DATA_DIR,url:process.env.DATABASE_URL,admin:process.env.ADMIN_PASSWORD,staff:process.env.STAFF_PASSWORD};
  process.env.DATA_DIR=dir; delete process.env.DATABASE_URL;
  process.env.ADMIN_PASSWORD='fixture-only-admin'; process.env.STAFF_PASSWORD='fixture-only-staff';
  let db;
  try {
    db=await openDatabase(); await db.transact(seed);
    await db.transact(tx=>tx.add('users',{...member,email:'member@example.test',passhash:'fixture',active:1,created:now()}));
    await fn(db);
  } finally {
    await db?.close(); await rm(dir,{recursive:true,force:true});
    for (const [key,value] of Object.entries({DATA_DIR:old.dir,DATABASE_URL:old.url,ADMIN_PASSWORD:old.admin,STAFF_PASSWORD:old.staff})) value===undefined?delete process.env[key]:process.env[key]=value;
  }
}
const write = (db,fn) => db.transact(fn);
const row = (db,sql,...args) => db.transact(tx=>tx.one(sql,...args),false);
const table = (db,key='B01') => row(db,'SELECT * FROM tableshop WHERE id=?',key);
const order = (db,key) => row(db,'SELECT * FROM orders WHERE id=?',key);
const payment = (db,key) => row(db,'SELECT * FROM payments WHERE id=?',key);
const open = async(db,key='B01')=>{ const t=await table(db,key); await write(db,tx=>tableAction(tx,{id:key,state:'OCCUPIED',version:t.version}));return table(db,key); };
const close = async(db,key='B01')=>{const t=await table(db,key);await write(db,tx=>tableAction(tx,{id:key,state:'CLEANING',version:t.version}));await write(db,tx=>tableAction(tx,{id:key,state:'AVAILABLE',version:t.version+1}));};
const throws = (p,status) => assert.rejects(p,e=>e.status===status);
const act = (db,r,state)=>write(db,tx=>orderAction(tx,staff,{id:r.id,state}));
const pay = (db,r)=>write(db,async tx=>settle(tx,await tx.one('SELECT * FROM payments WHERE id=?',r.payment.id)));
const complete = async(db,r)=>{await act(db,r,'CONFIRMED');await act(db,r,'PREPARING');await act(db,r,'READY');await pay(db,r);await act(db,r,'COMPLETED');};

test('01: missing table, closed table and wrong visit code rejected; no order written',()=>fixture(async db=>{
  await throws(write(db,tx=>createOrder(tx,null,input())),400);
  await throws(write(db,tx=>createOrder(tx,null,input({tableid:'B01',visitCode:'fake'}))),409);
  const t=await open(db);
  await throws(write(db,tx=>createOrder(tx,null,input({tableid:t.id,visitCode:'fake'}))),403);
  assert.equal((await row(db,'SELECT COUNT(*) AS n FROM orders')).n,0);
}));
test('02: public table list never reveals visit, staff-opened table accepts correct code',()=>fixture(async db=>{
  const t=await open(db);
  const visible=await write(db,tx=>publicTables(tx,now(),at(7200000)));
  assert.equal(visible.find(x=>x.id===t.id).visit,undefined);
  const r=await write(db,tx=>createOrder(tx,null,input({tableid:t.id,visitCode:t.visit})));
  const o=await order(db,r.id);assert.equal(o.tableid,t.id);assert.equal(o.visit,t.visit);
  assert.equal(r.tableid,t.id);assert.equal(r.payment.state,'PENDING');
  assert.equal((await write(db,tx=>track(tx,{code:r.id,phone}))).tableid,t.id);
}));
test('03: multiple orders share current visit; active unpaid order blocks table release',()=>fixture(async db=>{
  const t=await open(db); const b=input({tableid:t.id,visitCode:t.visit});
  const a=await write(db,tx=>createOrder(tx,null,b));const c=await write(db,tx=>createOrder(tx,null,b));
  assert.notEqual(a.id,c.id);assert.equal((await order(db,a.id)).visit,(await order(db,c.id)).visit);
  await complete(db,a);await throws(close(db),409);
  await act(db,c,'CANCELLED');assert.equal((await payment(db,c.payment.id)).state,'VOID');
  await close(db);assert.equal((await table(db)).state,'AVAILABLE');
  const newVisit=await open(db);assert.notEqual(newVisit.visit,t.visit);
  await throws(write(db,tx=>createOrder(tx,null,b)),403);
}));
test('04: POS requires a table; open available and reuse occupied; takeaway has no table',()=>fixture(async db=>{
  await throws(write(db,tx=>createOrder(tx,staff,input(),true)),400);
  const a=await write(db,tx=>createOrder(tx,staff,input({tableid:'B02'}),true));
  const b=await write(db,tx=>createOrder(tx,staff,input({tableid:'B02'}),true));
  assert.equal((await order(db,a.id)).visit,(await order(db,b.id)).visit);
  const c=await write(db,tx=>createOrder(tx,staff,input({kind:'TAKEAWAY'}),true));
  assert.equal((await order(db,c.id)).tableid,'');
}));
test('05: legacy order requires staff attachment; terminal order cannot be moved',()=>fixture(async db=>{
  const t=await open(db); const r=await write(db,tx=>createOrder(tx,null,input({tableid:t.id,visitCode:t.visit})));
  await write(db,tx=>tx.run("UPDATE orders SET tableid='',visit='' WHERE id=?",r.id));
  await throws(act(db,r,'CONFIRMED'),409);
  await throws(write(db,tx=>selectSeat(tx,{code:r.id,phone:'0900000000',tableid:t.id,visitCode:t.visit},null)),404);
  await throws(write(db,tx=>selectSeat(tx,{code:r.id,phone,tableid:t.id,visitCode:'wrong'},null)),403);
  await write(db,tx=>selectSeat(tx,{code:r.id,tableid:t.id},staff));
  await write(db,tx=>selectSeat(tx,{code:r.id,tableid:t.id},staff));
  await complete(db,r);
  await throws(write(db,tx=>selectSeat(tx,{code:r.id,tableid:t.id},staff)),409);
}));
test('06: checked-in member uses own booking without code; other member cannot',()=>fixture(async db=>{
  const b=await write(db,tx=>book(tx,{tableid:'B03',start:at(-500),end:at(3600000),guests:2,name:'Test',phone,method:'COUNTER'}));
  await write(db,tx=>tx.add('member_bookings',{bookingid:b.booking.id,uid:member.id}));
  await pay(db,b); await write(db,tx=>bookingAction(tx,{id:b.booking.id,action:'CHECK_IN'}));
  await throws(write(db,tx=>createOrder(tx,{...member,id:'other'},input({tableid:'B03'}))),403);
  const r=await write(db,tx=>createOrder(tx,member,input({tableid:'B03'})));
  assert.equal((await order(db,r.id)).visit,b.booking.id);
  await complete(db,r); await close(db,'B03');
  assert.equal((await row(db,'SELECT state FROM bookings WHERE id=?',b.booking.id)).state,'FINISHED');
  assert.equal((await payment(db,b.payment.id)).state,'REFUND_DUE');
}));
test('07: configured hold; expired payment cannot reopen booking',()=>fixture(async db=>{
  await write(db,async tx=>{const cfg=await config(tx);await tx.run("UPDATE config SET data=? WHERE id='store'",JSON.stringify({...cfg,hold:7}));});
  const a=await write(db,tx=>book(tx,{tableid:'B04',start:at(3600000),end:at(7200000),guests:2,name:'Test',phone,method:'COUNTER'}));
  assert.ok(Math.abs(Date.parse(a.booking.expiry)-Date.parse(a.booking.created)-420000)<150);
  await write(db,tx=>tx.run('UPDATE bookings SET expiry=? WHERE id=?',at(-1000),a.booking.id));
  await throws(pay(db,a),409);await write(db,expireBookings);
  assert.equal((await payment(db,a.payment.id)).state,'VOID');
  assert.equal((await row(db,'SELECT state FROM bookings WHERE id=?',a.booking.id)).state,'EXPIRED');
}));
test('08: concurrent booking requests cannot claim same overlapping table',()=>fixture(async db=>{
  const b={tableid:'B05',start:at(3600000),end:at(7200000),guests:2,name:'Test',phone,method:'COUNTER'};
  const rs=await Promise.allSettled([write(db,tx=>book(tx,b)),write(db,tx=>book(tx,b))]);
  assert.equal(rs.filter(x=>x.status==='fulfilled').length,1);assert.equal(rs.filter(x=>x.status==='rejected')[0].reason.status,409);
}));
test('09: no delivery fee for dine-in; delivery does not need a table',()=>fixture(async db=>{
  const b=input({kind:'DELIVERY',method:'COD',address:'10 Example Street'});
  const r=await write(db,tx=>createOrder(tx,null,b));assert.equal((await order(db,r.id)).tableid,'');
  assert.ok((await order(db,r.id)).fee>0);assert.equal((await write(db,tx=>quotation(tx,null,input(),'DINE_IN'))).fee,0);
}));
test('10: payment required before completion, no double stock or revenue',()=>fixture(async db=>{
  const t=await open(db); const r=await write(db,tx=>createOrder(tx,null,input({tableid:t.id,visitCode:t.visit})));
  await act(db,r,'CONFIRMED');await act(db,r,'PREPARING');await throws(act(db,r,'PREPARING'),409);await act(db,r,'READY');
  await throws(act(db,r,'COMPLETED'),409);await pay(db,r);await act(db,r,'COMPLETED');await throws(act(db,r,'COMPLETED'),409);
  assert.equal((await row(db,'SELECT COUNT(*) AS n FROM saleslog WHERE orderid=?',r.id)).n,1);
}));
test('11: only staff repairs stale link; cannot move a valid live visit',()=>fixture(async db=>{
  const t=await open(db), z=await open(db,'B02');
  const r=await write(db,tx=>createOrder(tx,null,input({tableid:t.id,visitCode:t.visit})));
  await throws(write(db,tx=>selectSeat(tx,{code:r.id,tableid:z.id},staff)),409);
  await write(db,tx=>tx.run('UPDATE orders SET visit=? WHERE id=?','stale',r.id));
  await throws(write(db,tx=>selectSeat(tx,{code:r.id,phone,tableid:t.id,visitCode:t.visit})),409);
  await write(db,tx=>selectSeat(tx,{code:r.id,tableid:t.id},staff));
  assert.equal((await order(db,r.id)).visit,t.visit);
}));
test('12: late QR deposit is a refund liability; duplicate webhook is idempotent',()=>fixture(async db=>{
  const prev=process.env.SEPAY_API_KEY;process.env.SEPAY_API_KEY='fixture-only';
  try{
    await write(db,async tx=>{const cfg=await config(tx);await tx.run("UPDATE config SET data=? WHERE id='store'",JSON.stringify({...cfg,qr:true,bank:'vcb',account:'0000000000',holder:'FIXTURE'}));});
    const a=await write(db,tx=>book(tx,{tableid:'B04',start:at(3600000),end:at(7200000),guests:2,name:'Test',phone,method:'QR'}));
    await write(db,tx=>tx.run('UPDATE bookings SET expiry=? WHERE id=?',at(-1000),a.booking.id));
    await write(db,expireBookings);
    const msg={id:'test-payment',code:a.payment.id,transferType:'in',accountNumber:'0000000000',transferAmount:a.payment.amount};
    await write(db,tx=>webhook(tx,msg,'Apikey fixture-only'));await write(db,tx=>webhook(tx,msg,'Apikey fixture-only'));
    assert.equal((await payment(db,a.payment.id)).state,'REFUND_DUE');assert.equal((await row(db,'SELECT state FROM bookings WHERE id=?',a.booking.id)).state,'EXPIRED');
    assert.equal((await table(db,'B04')).state,'AVAILABLE');
  } finally {prev===undefined?delete process.env.SEPAY_API_KEY:process.env.SEPAY_API_KEY=prev;}
}));


test('13: booking requires an explicitly chosen table and preserves that exact table',()=>fixture(async db=>{
  const b={start:at(3600000),end:at(7200000),guests:2,name:'Test',phone,method:'COUNTER'};
  await throws(write(db,tx=>book(tx,b)),400);
  await throws(write(db,tx=>book(tx,{...b,tableid:'UNKNOWN'})),409);
  await throws(write(db,tx=>book(tx,{...b,tableid:'B01',guests:4})),400);
  assert.equal((await row(db,'SELECT COUNT(*) AS n FROM bookings')).n,0);
  assert.equal((await row(db,'SELECT COUNT(*) AS n FROM payments')).n,0);
  const r=await write(db,tx=>book(tx,{...b,tableid:'B11'}));
  assert.equal(r.booking.tableid,'B11');
  assert.equal((await row(db,'SELECT tableid FROM bookings WHERE id=?',r.booking.id)).tableid,'B11');
}));
test('14: chosen occupied time slot never silently substitutes another table',()=>fixture(async db=>{
  const b={tableid:'B07',start:at(3600000),end:at(7200000),guests:2,name:'Test',phone,method:'COUNTER'};
  const first=await write(db,tx=>book(tx,b));
  const list=await write(db,tx=>publicTables(tx,b.start,b.end));
  assert.equal(list.find(t=>t.id==='B07').busy,true);
  assert.equal(list.find(t=>t.id==='B08').busy,false);
  await throws(write(db,tx=>book(tx,b)),409);
  assert.equal((await row(db,'SELECT COUNT(*) AS n FROM bookings')).n,1);
  assert.equal((await row(db,'SELECT COUNT(*) AS n FROM payments')).n,1);
  const other=await write(db,tx=>book(tx,{...b,tableid:'B08'}));
  assert.equal(other.booking.tableid,'B08');
  const later=await write(db,tx=>book(tx,{...b,start:b.end,end:at(10800000)}));
  assert.equal(later.booking.tableid,first.booking.tableid);
}));
test('15: maintenance tables cannot be reserved even for a future time slot',()=>fixture(async db=>{
  const t=await table(db,'B12');
  await write(db,tx=>tableAction(tx,{id:t.id,version:t.version,state:'MAINTENANCE'}));
  const b={tableid:t.id,start:at(3600000),end:at(7200000),guests:2,name:'Test',phone,method:'COUNTER'};
  const list=await write(db,tx=>publicTables(tx,b.start,b.end));
  assert.equal(list.find(x=>x.id===t.id).busy,true);
  await throws(write(db,tx=>book(tx,b)),409);
  assert.equal((await row(db,'SELECT COUNT(*) AS n FROM bookings')).n,0);
}));


test('menu: topping price and per-portion ingredient snapshot are consumed exactly once',()=>fixture(async db=>{
  const items=[{id:'M13',qty:2,size:'L',topping:'Thêm đào',price:1}];
  const q=await write(db,tx=>quotation(tx,null,{items},'TAKEAWAY'));
  assert.equal(q.subtotal,118000);
  assert.deepEqual(q.lines[0].recipe,{tea:9,fruit:86});
  assert.equal(q.lines[0].toppingPrice,5000);
  const fruit=(await row(db,'SELECT quantity FROM ingredients WHERE id=?','fruit')).quantity;
  const tea=(await row(db,'SELECT quantity FROM ingredients WHERE id=?','tea')).quantity;
  const r=await write(db,tx=>createOrder(tx,staff,input({kind:'TAKEAWAY',items,expectedTotal:q.total}),true));
  assert.equal(JSON.parse((await order(db,r.id)).lines)[0].topping,'Thêm đào');
  await act(db,r,'PREPARING');
  assert.equal((await row(db,'SELECT quantity FROM ingredients WHERE id=?','fruit')).quantity,fruit-172);
  assert.equal((await row(db,'SELECT quantity FROM ingredients WHERE id=?','tea')).quantity,tea-18);
  await throws(act(db,r,'PREPARING'),409);
  assert.equal((await row(db,'SELECT quantity FROM ingredients WHERE id=?','fruit')).quantity,fruit-172);
}));
