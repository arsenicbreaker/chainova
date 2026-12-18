import test from 'node:test'
import assert from 'node:assert/strict'
import {historyTable} from './dist/history.mjs'
const key='0x'+'a'.repeat(64)
const funded={key,block:2,hash:key,kind:'Funded',amount:'1000000'}
const released={key,block:3,hash:key,kind:'Released',net:'980000',fee:'20000'}
const index={events:[funded,released]}
test('escrow split, order and links',()=>{
  const html=historyTable(index,key)
  assert.match(html,/Agent 0\.98 · Fee 0\.02 USDC/)
  assert.ok(html.indexOf('Reward released')<html.indexOf('Reward locked'))
  assert.ok(html.includes('https://sepolia.basescan.org/tx/'+key))
})
test('filters by event and bounty',()=>{
  assert.doesNotMatch(historyTable(index,key,'Released'),/Reward locked/)
  assert.match(historyTable(index,'other'),/No matching/)
  assert.throws(()=>historyTable({events:[{...funded,hash:'invalid'}]}))
})
