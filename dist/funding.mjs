import {chainId,token} from './wallet-rpc.mjs'

export const contract='0x360199E70FC97331C6404E9074f1Ff67f1da887A'
const word=value=>BigInt(value).toString(16).padStart(64,'0')
const rpc=(p,method,...params)=>p.request({method,params})
async function account(p,b){
  if(!p)throw Error('Connect your wallet above, then refresh escrow.')
  if(BigInt(await rpc(p,'eth_chainId'))!==84532n)throw Error('Switch to Base Sepolia in the wallet panel.')
  const [address]=await rpc(p,'eth_accounts')
  if(!/^0x[0-9a-f]{40}$/i.test(address))throw Error('Reconnect your wallet.')
  return address.toLowerCase()
}
export async function inspect(p,b){
  const sender=await account(p,b)
  const {poster,agent,key}=b.escrow
  const amount=BigInt(b.reward)*1000000n
  async function read(to,data,size=1){
    const hex=await rpc(p,'eth_call',{to,data},'latest')
    if(!/^0x[0-9a-f]+$/i.test(hex)||hex.length!==2+64*size)throw Error('Invalid contract response.')
    return hex.slice(2).match(/.{64}/g).map(s=>BigInt('0x'+s))
  }
  const [currency]=await read(contract,'0xfc0c546a')
  if(currency!==BigInt(token))throw Error('Unexpected escrow currency.')
  const fields=await read(contract,'0xbf5522da'+word(key),7)
  const state=Number(fields[4])
  const label=['Awaiting funding','Funded','Submitted','Verified','Rejected','Released','Refunded'][state]
  if(!label||state&&[BigInt(poster),BigInt(agent),BigInt(b.deadline),amount].some((v,i)=>fields[i]!==v))
    throw Error('Escrow terms do not match this bounty.')
  const now=Number((await rpc(p,'eth_getBlockByNumber','latest',false)).timestamp)
  const proof=b.settlementProof
  if(state===5||state===6)return {label,terminal:true}
  if(proof&&[1,2,3].includes(state)&&(state!==1||now<=b.deadline)){
    const {revision,evidence}=proof
    if(![revision,evidence].every(x=>/^0x[0-9a-f]{64}$/.test(x)&&BigInt(x)))
      throw Error('Invalid settlement proof.')
    if(state>=2&&fields[5]!==BigInt(revision))throw Error('On-chain revision differs from the reviewed patch.')
    if(state===3){
      if(fields[6]!==BigInt(evidence))throw Error('On-chain evidence differs from the CI result.')
      return {label,action:'Release',from:sender,to:contract,data:'0x67d42a8b'+word(key)}
    }
    const [verifier]=await read(contract,'0x2b7ac3f3')
    if(BigInt(sender)!==verifier)return {label:label+' · Waiting for verifier '+('0x'+word(verifier).slice(-40))}
    const args=word(key)+word(revision)
    return state===1
      ? {label,action:'Submit',from:sender,to:contract,data:'0xd26ff86e'+args}
      : {label,action:'Verify',from:sender,to:contract,data:'0x6dd561ad'+args+word(evidence)+word(1)}
  }
  if(sender!==poster)throw Error('Connect the original poster wallet.')
  if(state===1||state===4){
    const until=b.deadline+(state===4?86400:0)
    if(now>until)return {label,action:'Refund',to:contract,data:'0x7249fbb6'+word(key)}
    return {label,ready:state===1,until}
  }
  if(state)return {label}
  if(now>=b.deadline||b.status!=='open')return {label:'Closed without funding'}
  const [balance]=await read(token,'0x70a08231'+word(poster))
  if(balance<amount)return {label:'Insufficient test USDC. Add test USDC and refresh.'}
  const [allowance]=await read(token,'0xdd62ed3e'+word(poster)+word(contract))
  if(allowance<amount)return {label,action:'Approve',to:token,data:'0x095ea7b3'+word(contract)+word(amount)}
  return {label:'Allowance available',action:'Lock',to:contract,
    data:'0xeb841a48'+word(key)+word(agent)+word(amount)+word(b.deadline)}
}
export async function transact(p,b,action){
  const next=await inspect(p,b)
  if(!action||next.action!==action)throw Error('Escrow changed. Refresh before continuing.')
  const tx={from:next.from||b.escrow.poster,to:next.to,data:next.data,value:'0x0',chainId}
  await rpc(p,'eth_estimateGas',tx)
  if(await account(p,b)!==tx.from)throw Error('Account changed. Refresh escrow.')
  return rpc(p,'eth_sendTransaction',tx)
}
