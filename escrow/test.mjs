import test from 'node:test'
import assert from 'node:assert/strict'
import {id,ZeroAddress,ZeroHash} from 'ethers'
import {sandbox,send} from './chain.mjs'

const revision=id('head'), proof=id('merge evidence')
const denied=promise=>assert.rejects(promise,e=>e.code==='CALL_EXCEPTION')

test('local escrow',async t=>sandbox(async ({poster,agent,verifier,treasury,token,escrow,now,advance})=>{
  const oracle=escrow.connect(verifier)
  const balance=user=>token.balanceOf(user.address)
  const fund=async (key,n=20000000n)=>{
    await send(token.approve(escrow.target,n))
    await send(escrow.fund(key,agent.address,n,(await now())+120))
  }
  await t.test('invalid payment terms revert',async()=>{
    await send(token.approve(escrow.target,100))
    await denied(escrow.fund(id('zero'),ZeroAddress,10,(await now())+100))
    await denied(escrow.fund(id('past'),agent.address,10,1))
    await denied(escrow.fund(id('empty'),agent.address,0,(await now())+100))
  })
  await t.test('fixed agent, separate verify and release, no double payment',async()=>{
    const key=id('settle')
    await fund(key)
    await denied(escrow.fund(key,agent.address,20,(await now())+50))
    await denied(escrow.submit(key,revision))
    await send(oracle.submit(key,revision))
    await denied(escrow.release(key))
    await denied(escrow.verify(key,revision,proof,true))
    await denied(oracle.verify(key,id('wrong'),proof,true))
    await denied(oracle.verify(key,revision,ZeroHash,true))
    await send(oracle.verify(key,revision,proof,true))
    assert.equal(await balance(agent),0n)
    await send(escrow.connect(agent).release(key))
    assert.equal(await balance(agent),19600000n)
    assert.equal(await balance(treasury),400000n)
    await denied(escrow.release(key))
    await denied(escrow.refund(key))
    await denied(oracle.verify(key,revision,proof,true))
  })
  await t.test('fees round down in micro-units',async()=>{
    for(const amount of [1n,49n,50n,1234567n]){
      const key=id('dust'+amount), net=await balance(agent), fee=await balance(treasury)
      await fund(key,amount)
      await send(oracle.submit(key,revision))
      await send(oracle.verify(key,revision,proof,true))
      await send(escrow.release(key))
      assert.equal((await balance(treasury))-fee,amount/50n)
      assert.equal((await balance(agent))-net,amount-amount/50n)
    }
  })
  await t.test('only poster may refund an expired unsubmitted bounty once',async()=>{
    const key=id('expiry'), before=await balance(poster)
    await fund(key)
    await denied(escrow.refund(key))
    await advance(130)
    await denied(oracle.submit(key,revision))
    await denied(escrow.connect(agent).refund(key))
    await send(escrow.refund(key))
    assert.equal(await balance(poster),before)
    await denied(escrow.refund(key))
  })
  await t.test('missing evidence holds funds, final rejection permits refund after review',async()=>{
    const key=id('pending'), before=await balance(poster)
    await fund(key)
    await send(oracle.submit(key,revision))
    await advance(86530)
    await denied(escrow.refund(key))
    await denied(escrow.release(key))
    await send(oracle.verify(key,revision,proof,false))
    await send(escrow.refund(key))
    assert.equal(await balance(poster),before)
    assert.equal(await token.balanceOf(escrow.target),0n)
  })
  await t.test('final rejection cannot shorten 24-hour window',async()=>{
    const key=id('review')
    await fund(key)
    await send(oracle.submit(key,revision))
    await send(oracle.verify(key,revision,proof,false))
    await advance(300)
    await denied(escrow.refund(key))
    await advance(86400)
    await send(escrow.refund(key))
    await denied(escrow.release(key))
  })
}))
