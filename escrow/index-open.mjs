import {JsonRpcProvider,Interface,Contract} from 'ethers'
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs'
import {address,terms,verifier,arbiter} from '../dist/open-config.mjs'
import {token} from '../dist/wallet-rpc.mjs'
import assert from 'node:assert/strict'

const file=new URL('../dist/open-events.json',import.meta.url)
const abi=JSON.parse(readFileSync(new URL('../dist/open-abi.json',import.meta.url)))
const rpc=new JsonRpcProvider('https://base-sepolia-rpc.publicnode.com',84532,{batchMaxCount:1})
const c=new Contract(address,abi,rpc)
assert.deepEqual(await Promise.all([c.token(),c.verifier(),c.arbiter(),c.treasury(),c.FEE_BPS()]),
  [token,verifier,arbiter,verifier,200n])
const iface=new Interface(abi)
const last=existsSync(file)?JSON.parse(readFileSync(file)):{block:73290000,events:[]}
const block=await rpc.getBlockNumber()
assert(block>=last.block)
let start=Math.max(73290000,last.block-128)
const events=last.events.filter(e=>e.block<start)
while(start<=block){
  const end=Math.min(start+49999,block)
  const logs=await rpc.getLogs({address,fromBlock:start,toBlock:end})
  for(const log of logs){
    const parsed=iface.parseLog(log)
    if(!parsed||log.removed)continue
    const timestamp=parsed.name==='Challenged'?(await rpc.getBlock(log.blockNumber)).timestamp:undefined
    events.push({...parsed.args.toObject(),timestamp,kind:parsed.name,block:log.blockNumber,
      index:log.index,hash:log.transactionHash})
  }
  start=end+1
}
events.sort((a,b)=>a.block-b.block||a.index-b.index)
const keys=new Set(events.filter(e=>e.kind==='Opened'&&e.terms===terms).map(e=>e.key))
const tmp=new URL('../open-events.tmp',import.meta.url)
writeFileSync(tmp,JSON.stringify({block,events:events.filter(e=>keys.has(e.key))},(_,x)=>typeof x==='bigint'?String(x):x))
renameSync(tmp,file)
rpc.destroy()
