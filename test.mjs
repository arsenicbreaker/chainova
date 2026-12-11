import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fresh, net, move, create, prURL} from './dist/engine.mjs';
const base=()=>fresh().bounties[0];
const pr='https://github.com/chainova-demo/sort-orders/pull/24';
const entered=()=>move(move(base(),'claim'),'submit',pr);
test('happy path observes all five checks and pays once',()=>{
 let b=move(entered(),'verify','green');
 assert.equal(b.status,'Verified');assert.deepEqual(b.checks,[true,true,true,true,true]);
 b=move(b,'settle');assert.equal(b.status,'Paid');
 assert.equal(net(b.amount),1960);assert.throws(()=>move(b,'settle'));
 assert.throws(()=>move(b,'refund'));assert.equal(b.logs.at(-1),'Payout simulated');
});
test('red CI can refund only',()=>{
 let b=move(entered(),'verify','red');assert.equal(b.checks[1],false);assert.throws(()=>move(b,'settle'));
 b=move(b,'refund');assert.equal(b.status,'Refunded');assert.throws(()=>move(b,'refund'));
});
test('missing evidence never pays and can recheck',()=>{
 let b=move(entered(),'verify','pending');assert.equal(b.status,'In verification');assert.throws(()=>move(b,'settle'));assert.throws(()=>move(b,'refund'));
 b=move(b,'verify','green');assert.equal(move(b,'settle').status,'Paid');
});
test('expiry allows single refund with no payment',()=>{
 for(const b of [base(),entered(),move(entered(),'verify','pending')]){
 const expired=move(b,'expire');assert.throws(()=>move(expired,'settle'));assert.equal(move(expired,'refund').status,'Refunded');
 }});
test('no claim duplication or out of order verification',()=>{
 assert.throws(()=>move(base(),'submit',pr));assert.throws(()=>move(base(),'verify','green'));assert.throws(()=>move(move(base(),'claim'),'claim'));
});
test('exact HTTPS GitHub origin and matching repo enforced',()=>{
 assert.equal(prURL(pr,base().repo),pr);
 for(const bad of ['http://github.com/chainova-demo/sort-orders/pull/24','https://github.com/else/sort-orders/pull/24','https://github.com.evil.test/chainova-demo/sort-orders/pull/24','https://test@github.com/chainova-demo/sort-orders/pull/24','javascript:alert(1)','https://github.com/chainova-demo/sort-orders/pull/0'])assert.equal(prURL(bad,base().repo),null);
});
test('form validation and persistence-ready state',()=>{
 const form={repo:'user/project',issue:'1',title:'A bounty',desc:'Fix sorting',amount:'20',days:'7'};
 const d=create(fresh(),form);assert.equal(d.selected,13);assert.equal(d.bounties[0].amount,2000);
 assert.equal(JSON.parse(JSON.stringify(d)).bounties[0].status,'Funded');
 for(const bad of [{repo:'https://github.com/u/r'},{issue:0},{title:'  '},{days:50},{amount:-1}])assert.throws(()=>create(fresh(),{...form,...bad}));
});
