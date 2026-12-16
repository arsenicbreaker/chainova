import test from 'node:test'
import assert from 'node:assert/strict'
import {sandbox} from './chain.mjs'
import {contract,inspect,transact} from '../dist/funding.mjs'
import {token as currency} from '../dist/wallet-rpc.mjs'

test('browser flow approves exact USDC, locks once, verifies terms and refunds',()=>sandbox(async ctx=>{
  const {poster,agent,token,escrow,now,advance,provider}=ctx
  const b={status:'open',reward:2,deadline:await now()+300,
    escrow:{poster:poster.address.toLowerCase(),agent:agent.address,key:'0x'+'a'.repeat(64)}}
  const wallet={async request({method,params}){
    if(method==='eth_chainId')return '0x14a34'
    if(method==='eth_accounts')return [poster.address]
    if(method==='eth_getBlockByNumber')return {timestamp:await now()}
    const [input]=params
    const tx={...input,to:input.to===contract?escrow.target:token.target,
      data:input.data.replace(contract.slice(2).toLowerCase(),escrow.target.slice(2).toLowerCase())}
    delete tx.chainId
    if(method==='eth_call'){
      const value=await provider.call(tx)
      return value.replace(token.target.slice(2).toLowerCase(),currency.slice(2).toLowerCase())
    }
    if(method==='eth_estimateGas')return provider.estimateGas(tx)
    assert.equal(method,'eth_sendTransaction')
    assert.equal(input.chainId,'0x14a34')
    const receipt=await (await poster.sendTransaction(tx)).wait()
    return receipt.hash
  }}
  await assert.rejects(transact(wallet,b,'Lock'))
  await transact(wallet,b,'Approve')
  assert.equal(await token.allowance(poster.address,escrow.target),2000000n)
  await transact(wallet,b,'Lock')
  assert.equal(await token.balanceOf(escrow.target),2000000n)
  assert.equal((await inspect(wallet,b)).ready,true)
  await assert.rejects(inspect(wallet,{...b,escrow:{...b.escrow,agent:poster.address}}))
  await assert.rejects(transact(wallet,b,'Lock'))
  await assert.rejects(transact(wallet,b,'Refund'))
  await advance(301)
  await transact(wallet,b,'Refund')
  assert.equal((await inspect(wallet,b)).label,'Refunded')
  assert.equal(await token.balanceOf(escrow.target),0n)
}))
