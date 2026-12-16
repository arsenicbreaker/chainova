import assert from 'node:assert/strict'
import {id,formatUnits,parseUnits} from 'ethers'
import {sandbox,send} from './chain.mjs'

let input=''
for await(const chunk of process.stdin) input+=chunk
const {scenario,amount,hash,revision,session}=JSON.parse(input)
assert(['release','refund'].includes(scenario))
assert(Number.isSafeInteger(amount) && amount>0 && amount<=1000000)
if(scenario==='release'){
  assert(/^[a-f0-9]{64}$/.test(hash))
  assert(/^[a-f0-9]{40}$/.test(revision))
  assert(/^[a-f0-9]{32}$/.test(session))
}

const output=await sandbox(async({token,escrow,agent,treasury,poster,verifier,now,advance})=>{
  const key=id('local-demo/'+scenario+'/'+(session||'expired'))
  const principal=parseUnits(String(amount),6)
  const initial=await token.balanceOf(poster.address)
  const receipts=[]
  async function step(action,tx){
    receipts.push({action,...await send(tx)})
  }
  await step('Approve dUSD',token.approve(escrow.target,principal))
  await step('Fund escrow',escrow.fund(key,agent.address,principal,(await now())+120))
  assert.equal(await token.balanceOf(escrow.target),principal)
  if(scenario==='release'){
    const oracle=escrow.connect(verifier)
    await step('Register revision',oracle.submit(key,id(revision)))
    await step('Verify evidence',oracle.verify(key,id(revision),'0x'+hash,true))
    await step('Release',escrow.release(key))
  } else {
    await advance(121)
    await step('Refund after expiry',escrow.refund(key))
  }
  const net=await token.balanceOf(agent.address)
  const fee=await token.balanceOf(treasury.address)
  const refund=await token.balanceOf(poster.address)-initial+principal
  assert.equal(await token.balanceOf(escrow.target),0n)
  assert.equal(net+fee+refund,principal)
  assert.equal(refund,scenario==='release'?0n:principal)
  assert.equal(fee,scenario==='release'?principal/50n:0n)
  return {scenario,session,hash,revision,localOnly:true,chainId:31337,asset:'dUSD',amount,
    escrow:escrow.target,token:token.target,agent:agent.address,treasury:treasury.address,
    net:formatUnits(net,6),fee:formatUnits(fee,6),refund:formatUnits(refund,6),receipts}
})
console.log(JSON.stringify(output))
