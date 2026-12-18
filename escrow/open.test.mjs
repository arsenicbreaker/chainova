import test from 'node:test'
import assert from 'node:assert/strict'
import {ContractFactory,id} from 'ethers'
import {sandbox,compile} from './chain.mjs'
import {selectWinner} from './selection.mjs'

test('one winner, challenges, no double payout and timeout refunds',()=>sandbox(async ctx=>{
  const {provider,token,poster,verifier,treasury,now,advance}=ctx
  const [judge,...players]=(await provider.listAccounts()).slice(4,8)
  const art=compile('OpenBounty.sol').OpenBounty
  const factory=new ContractFactory(art.abi,art.evm.bytecode.object,poster)
  const args=[token.target,verifier.address,treasury.address]
  await assert.rejects(factory.deploy(...args,verifier.address))
  const c=await factory.deploy(...args,judge.address)
  await c.waitForDeployment()
  const oracle=c.connect(verifier)
  const send=async tx=>(await tx).wait()
  await send(token.approve(c.target,3000000))
  const policy={repoId:91,issue:1,branch:'main',checks:[{appId:22,name:'tests'}],
    maintainers:[99],deadline:await now()+3600}
  const entries=players.map((s,i)=>({pr:i+11,author:i+1,solver:s.address,
    head:String(i+1).repeat(40),registeredAt:policy.deadline-3500}))
  const bindings=new Map(entries.map(e=>[e.author,e.solver]))
  const snapshots=new Map(entries.map(e=>[e.pr,{number:e.pr,repoId:91,closedIssues:[{repoId:91,number:1}],
    base:'main',authorId:e.author,head:e.head,merged:e.pr!==13,mergedBy:99,mergedAt:e.registeredAt+10,
    mergeSha:'a'.repeat(40),checks:[{appId:22,name:'tests',sha:'a'.repeat(40),conclusion:e.pr===11?'failure':'success'}]}]))
  const winner=selectWinner(policy,entries,snapshots,bindings)
  assert.equal(winner.pr,12)
  for(const change of [{merged:false},{authorId:7},{closedIssues:[]},{base:'other'},{checks:[]},{mergeSha:'b'.repeat(40)}]){
    const altered=new Map(snapshots)
    altered.set(12,{...snapshots.get(12),...change})
    assert.equal(selectWinner(policy,entries,altered,bindings),null)
  }
  const keys=[]
  for(let i=0;i<3;i++){
    const terms=id(JSON.stringify({...policy,issue:i+1}))
    const params=[terms,1000000,policy.deadline]
    const key=await c.open.staticCall(...params)
    await send(c.open(...params))
    keys.push(key)
    for(const e of entries)await send(oracle.enter(key,e.pr,e.author,e.solver,'0x'+e.head))
    await assert.rejects(oracle.enter(key,12,9,players[0].address,winner.head))
    await assert.rejects(c.propose(key,12,winner.head,winner.proof))
    await assert.rejects(oracle.propose(key,12,'0x'+entries[0].head,winner.proof))
  }
  const [a,b,d]=keys
  await send(oracle.propose(a,12,winner.head,winner.proof))
  await assert.rejects(oracle.propose(a,13,'0x'+entries[2].head,winner.proof))
  await assert.rejects(c.settle(a))
  await send(oracle.propose(b,13,'0x'+entries[2].head,id('wrong')))
  await send(c.connect(players[1]).dispute(b,12,id('challenge')))
  await assert.rejects(oracle.resolve(b,12,winner.proof))
  await assert.rejects(c.connect(judge).resolve(b,33,winner.proof))
  await send(c.connect(judge).resolve(b,12,winner.proof))
  await send(c.settle(b))
  await advance(3601)
  await send(c.connect(players[1]).dispute(d,12,id('missing decision')))
  await advance(86401)
  await send(c.settle(a))
  await assert.rejects(send(c.settle(a)))
  assert.equal(await token.balanceOf(players[1].address),1960000n)
  assert.equal(await token.balanceOf(treasury.address),40000n)
  for(const s of [players[0],players[2]])assert.equal(await token.balanceOf(s.address),0n)
  await advance(7*86400)
  await send(c.settle(d))
  assert.equal((await c.bounties(d)).state,6n)
  assert.equal(await token.balanceOf(c.target),0n)
}))
