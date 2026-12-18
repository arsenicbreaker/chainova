import {currentProvider,updateBalance} from './wallet.mjs'
import {readWallet} from './wallet-rpc.mjs'
import {inspect,transact,contract} from './funding.mjs'

export function setupForm(form,rows,mode){
  const terms=document.querySelector('#terms')
  const button=form.querySelector('button')
  form.funding.onchange=()=>{
    const base=form.funding.value==='base'
    const existing=rows.find(b=>Boolean(b.escrow)===base)
    form.agent.parentElement.hidden=!base
    form.agent.disabled=!base
    form.agent.required=base
    button.textContent=base?'Review testnet bounty →':'Create bounty →'
    terms.innerHTML=base?'<small>BASE SEPOLIA</small><p>Save a draft, then approve and lock test USDC. Check the payout address carefully. It cannot change after funding. The verifier must authorize payment.</p>':mode
    button.disabled=!!existing
    if(existing){
      const link=document.createElement('a')
      link.className='btn'
      link.href='#'+existing.id
      link.textContent='View existing bounty →'
      terms.append(link)
    }
  }
  form.funding.onchange()
}

export async function getTerms(form){
  if(form.funding.value!=='base')return {}
  const agent=form.agent.value
  if(!/^0x[0-9a-f]{40}$/i.test(agent)||!BigInt(agent)||agent.toLowerCase()===contract.toLowerCase())
    throw Error('Enter a valid agent payout address.')
  const p=currentProvider()
  if(!p)throw Error('Connect a wallet using the header first.')
  const wallet=await readWallet(p)
  if(!wallet||wallet.wrongNetwork)throw Error('Connect on Base Sepolia first.')
  return {poster:wallet.address,agent}
}

export function fundingPanel(b){
  return `<section id="fund">
    <small>Poster</small><p>${b.escrow.poster}</p>
    <small>Agent · ${(b.reward*.98).toFixed(2)} USDC after 2% fee</small><p>${b.escrow.agent}</p>
    <small>Escrow key · save for recovery</small><p>${b.escrow.key}</p>
    <a href="https://sepolia.basescan.org/address/${contract}" target="_blank" rel="noreferrer">Escrow contract ↗</a>
    ${b.settlementProof?`<h3>Testnet settlement</h3>
    <p>Submit the reviewed revision before the deadline. The verifier must then confirm the local CI evidence. After submission, automatic timeout refunds are unavailable.</p>
    <p>Release pays ${(b.reward*.98).toFixed(2)} test USDC to the agent and ${(b.reward*.02).toFixed(2)} to the treasury. Each step requires a separate signature.</p>
    <details><summary>Review on-chain inputs</summary><p>Revision · ${b.settlementProof.revision}</p><p>Evidence · ${b.settlementProof.evidence}</p></details>`:
    '<p>Approval allows this contract to spend test USDC. Lock deposits the reward. Unsubmitted funds are refundable after the deadline.</p>'}
    <strong role="status"></strong>
    <a id="proof" target="_blank" rel="noreferrer" hidden>View transaction ↗</a>
    <button class="btn ink" id="send-funds" hidden></button>
    <button class="btn" id="sync-funds">Refresh escrow</button>
  </section>`
}

export function bindFunding(root,b,start,hosted){
  const panel=root.querySelector('#fund')
  const note=panel.querySelector('strong')
  const send=panel.querySelector('#send-funds')
  const sync=panel.querySelector('#sync-funds')
  const proof=panel.querySelector('#proof')
  const storage='chainova.tx.'+b.id
  let pending
  let signer
  try{pending=localStorage.getItem(storage)}catch{}
  async function run(action){
    send.hidden=true
    sync.disabled=true
    if(start)start.disabled=true
    const p=currentProvider()
    try{
      note.textContent=action?'Check the request in your wallet…':'Reading Base Sepolia…'
      if(action){
        if(['Submit','Verify','Release'].includes(action)){
          const response=await fetch('/api/v1/bounties/'+b.id,{cache:'no-store'})
          const fresh=await response.json()
          if(!response.ok||fresh.settlementProof?.revision!==b.settlementProof.revision||
            fresh.settlementProof?.evidence!==b.settlementProof.evidence||fresh.escrow.key!==b.escrow.key)
            throw Error('Evidence changed. Reload this bounty.')
          if((await p.request({method:'eth_accounts'}))[0]?.toLowerCase()!==signer)
            throw Error('Account changed. Refresh escrow.')
        }
        pending=await transact(p,b,action)
        try{localStorage.setItem(storage,pending)}catch{}
      }
      if(/^0x[0-9a-f]{64}$/i.test(pending)){
        proof.hidden=false
        proof.href='https://sepolia.basescan.org/tx/'+pending
        if(!p)throw Error('Connect the poster wallet and refresh.')
        let receipt
        for(let i=0;i<(action?20:1);i++){
          receipt=await p.request({method:'eth_getTransactionReceipt',params:[pending]})
          if(receipt)break
          note.textContent='Pending confirmation. Refresh to check again.'
          await new Promise(resolve=>setTimeout(resolve,1800))
          if(!panel.isConnected)return
        }
        if(!receipt)return
        pending=null
        try{localStorage.removeItem(storage)}catch{}
        if(BigInt(receipt.status)!==1n)throw Error('Transaction reverted. Refresh escrow to retry.')
        updateBalance()
      }
      const next=await inspect(p,b)
      signer=next.from
      if(next.terminal){
        root.querySelectorAll('.tag').forEach(tag=>tag.textContent=next.label)
        note.textContent=next.label+' · '+b.reward+' test USDC · Base Sepolia'
        return
      }
      note.textContent=next.label+(next.until?' · Refund if unchanged after '+new Date(next.until*1000).toLocaleString():'')
      if(next.ready&&start){
        start.disabled=hosted&&!(await (await fetch('/local/model')).json()).enabled
        if(start.disabled)start.textContent='Agent temporarily unavailable'
      }
      if(next.action){
        send.textContent=({Submit:'1 · Submit revision',Verify:'2 · Verify CI evidence',Release:'3 · Release '+b.reward+' test USDC'})[next.action]||next.action+' '+b.reward+' test USDC'
        send.onclick=()=>run(next.action)
        send.hidden=false
      }
    }catch(e){
      note.textContent=e.code===4001?'Cancelled. Refresh escrow when ready.':String(e.message).slice(0,200)
    }finally{sync.disabled=false}
  }
  sync.onclick=()=>run()
  run()
}

window.addEventListener('chainova-wallet',()=>{
  const button=document.querySelector('#sync-funds')
  if(button&&!button.disabled)button.click()
})
