import {compile} from './chain.mjs'
import {ContractFactory, ZeroAddress} from 'ethers'
import assert from 'node:assert/strict'

async function rpc(method,params=[]){
  const response=await fetch(process.env.BASE_SEPOLIA_RPC || 'https://sepolia.base.org',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(20000)})
  if(!response.ok) throw Error('RPC HTTP '+response.status)
  const {error,result}=await response.json()
  if(error) throw Error(error.message)
  return result
}
const call=tx=>rpc('eth_call',[tx,'latest'])
assert.equal(await rpc('eth_chainId'),'0x14a34')
const usdc='0x036CbD53842c5426634e7929541eC2318f3dCF7e'
assert.equal(BigInt(await call({to:usdc,data:'0x313ce567'})),6n)
const artifact=compile().BaseSepoliaEscrow
const factory=new ContractFactory(artifact.abi,artifact.evm.bytecode.object)
const sample='0x0000000000000000000000000000000000000001'
const tx=await factory.getDeployTransaction(sample,sample)
const code=await call(tx)
assert(code.length>2)
await assert.rejects(async()=>call(await factory.getDeployTransaction(ZeroAddress,sample)),/revert/i)
console.log('Base Sepolia read-only deployment simulation passed', (code.length-2)/2,'runtime bytes')

