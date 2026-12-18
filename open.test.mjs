import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Interface,id} from './dist/ethers.min.mjs'
import {terms} from './dist/open-config.mjs'
globalThis.window=new EventTarget()
const nodes=new Map()
globalThis.document={getElementById(name){if(!nodes.has(name))nodes.set(name,{replaceChildren(){}});return nodes.get(name)}}
const {available,mount}=await import('./dist/open.mjs')
test('deadline, dispute and timeout boundaries',()=>{
  assert.deepEqual(available(1,10,0,10),['enter','propose'])
  assert.deepEqual(available(1,10,0,11),['propose','dispute'])
  assert.deepEqual(available(1,10,0,86411),['settle'])
  assert.deepEqual(available(2,10,20,19),['dispute'])
  assert.deepEqual(available(2,10,20,20),['settle'])
  assert.deepEqual(available(3,10,20,19),['resolve'])
  assert.deepEqual(available(3,10,20,20),['settle'])
  for(const state of [5,6])assert.deepEqual(available(state,10,20,21),[])
})
test('deployed ABI, demo terms and multi-solver history',async()=>{
  const abi=JSON.parse(readFileSync('dist/open-abi.json'))
  for(const method of ['open','enter','propose','dispute','resolve','settle'])assert(new Interface(abi).getFunction(method))
  assert.equal(terms,id('chainova:v2:demo/orders:1:demo:orders-regression'))
  const root={querySelector:s=>document.getElementById(s)}
  root.querySelector('#open-v2').querySelector=root.querySelector
  const events=[{kind:'Opened',amount:'1000000',deadline:123,poster:'0x123'},
    ...[1,2,3].map(pr=>({kind:'Entered',solver:'0x123',pr})),{kind:'Paid',pr:2,net:'980000',fee:'20000'}]
  globalThis.fetch=async url=>({ok:true,json:async()=>url.includes('abi')?abi:{block:10,events}})
  await mount(root)
  const html=root.querySelector('#list-v2').innerHTML
  assert.match(html,/3 PRs/)
  assert.match(html,/Paid · PR #2/)
  assert.match(html,/Agent 0.98 . Fee 0.02/)
  assert.doesNotMatch(html,/data-op/)
})
