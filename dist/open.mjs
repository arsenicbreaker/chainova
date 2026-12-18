import {Contract,BrowserProvider,formatUnits,id,getAddress} from './ethers.min.mjs'
import {address,terms,verifier,arbiter,states} from './open-config.mjs'
import {currentProvider,updateBalance} from './wallet.mjs'
import {token} from './wallet-rpc.mjs'

const money=n=>formatUnits(n,6)
const when=n=>new Date(Number(n)*1000).toLocaleString()
const short=s=>s.slice(0,7)+'…'+s.slice(-5)
const link=(tx,label)=>'<a target="_blank" rel="noreferrer" href="https://sepolia.basescan.org/tx/'+tx+'">'+label+' ↗</a>'
const field=(label,name,attrs='')=>'<label>'+label+'<input required name="'+name+'" '+attrs+'></label>'
const number='type="number" min="1" step="1"'
const form=(action,inputs='',title=action)=>'<form data-op="'+action+'">'+inputs+'<button class="btn ink">'+title+'</button></form>'
const currency=['function allowance(address,address) view returns(uint256)','function approve(address,uint256) returns(bool)','function balanceOf(address) view returns(uint256)']
let pending=false

export function available(state,deadline,until,now){
  if(state===1){
    if(now>deadline+86400)return ['settle']
    return now<=deadline?['enter','propose']:['propose','dispute']
  }
  if(state===2)return now<until?['dispute']:['settle']
  if(state===3)return now<until?['resolve']:['settle']
  return state===4?['settle']:[]
}

export async function mount(root){
  document.title='Chainova · Open Bounty V2'
  root.innerHTML=`<div id="open-v2"><small>BASE SEPOLIA / TEST USDC</small><h1>Open Bounty V2</h1>
    <p>Multiple solvers, one winner. Demo issue #1 · Keep equal-price orders in arrival order.</p>
    <section class="panel"><div class="line"><h2>Post a reward</h2><a target="_blank" rel="noreferrer" href="https://sepolia.basescan.org/address/${address}">Contract ↗</a></div>
    <p>GitHub checks are manual. The verifier registers each PR and nominates one winner. Proposing closes entries immediately. The winner receives 98% after a 24-hour challenge window.</p>
    <p>The poster or a registered solver can challenge a proposal, or challenge a missing decision within 24 hours after the deadline. The arbiter can replace the winner or cancel. Unresolved disputes become refundable after 7 days.</p>
    <small>Verifier · ${verifier}<br>Arbiter · ${arbiter}</small>
    ${form('open',field('Test USDC','amount',number+' max="1000000" value="1"')+field('Entry deadline · local time','deadline','type="datetime-local"'),'Check allowance & review')}
    <p id="terms-v2"></p></section>
    <section class="panel"><div class="line"><h2>Open bounty history</h2><button class="btn" id="reload-v2">Refresh</button></div>
    <p id="index-v2"></p><div id="list-v2"></div></section></div>`
  const box=root.querySelector('#open-v2')
  const list=box.querySelector('#list-v2')
  const deadline=box.querySelector('[name=deadline]')
  const tomorrow=new Date(Date.now()+86400000)
  deadline.value=new Date(+tomorrow-tomorrow.getTimezoneOffset()*60000).toISOString().slice(0,16)
  const abi=await (await fetch('/open-abi.json')).json()
  let index,reviewed=''
  const termsNote=box.querySelector('#terms-v2')
  box.querySelector('form').oninput=()=>{reviewed='';termsNote.textContent=''}
  async function load(){
    const status=box.querySelector('#index-v2')
    try{
      const response=await fetch('/open-events.json',{cache:'no-store'})
      if(!response.ok)throw Error()
      index=await response.json()
      status.textContent='Through block '+index.block+' · Refresh about a minute after confirmation.'
      list.innerHTML=index.events.filter(e=>e.kind==='Opened').reverse().map(e=>card(e,index.events.filter(x=>x.key===e.key))).join('')||'<p>No V2 rewards yet. V1 activity stays on the Activity page.</p>'
    }catch{status.textContent='History unavailable. Retry shortly.'}
  }
  box.querySelector('#reload-v2').onclick=load
  box.onsubmit=async event=>{
    event.preventDefault()
    if(pending)return
    const f=event.target,op=f.dataset.op,button=f.querySelector('button')
    const values=Object.fromEntries(new FormData(f))
    const key=f.closest('article')?.dataset.key
    const note=f.querySelector('output')||f.appendChild(document.createElement('output'))
    note.textContent='Checking Base Sepolia…'
    pending=button.disabled=true
    try{
      const wallet=currentProvider()
      if(!wallet)throw Error('Connect a wallet in the header first.')
      const provider=new BrowserProvider(wallet)
      if((await provider.getNetwork()).chainId!==84532n)throw Error('Switch to Base Sepolia.')
      const signer=await provider.getSigner()
      const user=signer.address
      const c=new Contract(address,abi,signer)
      const usd=new Contract(token,currency,signer)
      const now=(await provider.getBlock('latest')).timestamp
      let target=c,method=op,args
      if(op==='open'){
        const amount=BigInt(values.amount)*1000000n
        const end=Date.parse(values.deadline)/1000
        if(end<=now||!Number.isSafeInteger(end))throw Error('Choose a future deadline.')
        if(user===arbiter)throw Error('The arbiter cannot post rewards.')
        if(await usd.balanceOf(user)<amount)throw Error('Insufficient test USDC.')
        const approve=await usd.allowance(user,address)<amount
        const summary=(approve?'Approve ':'Lock ')+money(amount)+' test USDC · '+when(end)+' · '+user
        if(reviewed!==summary){
          reviewed=summary
          termsNote.textContent=summary
          button.textContent=approve?'Approve exact amount':'Lock reward'
          note.textContent='Review the terms and click again to request a wallet signature.'
          return
        }
        if(approve){target=usd;method='approve';args=[address,amount]}
        else args=[terms,amount,end]
      }else{
        const bounty=await c.bounties(key)
        if(bounty.terms!==terms||!available(Number(bounty.state),Number(bounty.deadline),Number(bounty.until),now).includes(op))
          throw Error('Status changed. Refresh history.')
        if(['enter','propose'].includes(op)&&user!==verifier)throw Error('Only the verifier can sign this step.')
        if(op==='resolve'&&user!==arbiter)throw Error('Only the arbiter can sign this step.')
        const pr=BigInt(values.pr||0)
        const proof=values.reason&&id(values.reason.trim())
        if(values.reason&&!values.reason.trim())throw Error('Provide evidence.')
        if(op==='enter')args=[key,pr,BigInt(values.author),getAddress(values.solver),'0x'+values.head]
        if(op==='propose'||op==='resolve'){
          const entry=await c.entries(key,pr)
          const indexed=index.events.filter(e=>e.key===key&&e.kind==='Entered'&&BigInt(e.pr)===pr).at(-1)
          if(pr!==0n&&(!indexed||entry.solver!==indexed.solver||entry.head!==indexed.head))throw Error('Refresh the registered entries.')
          args=op==='propose'?[key,pr,entry.head,proof]:[key,pr,proof]
        }
        if(op==='dispute')args=[key,pr,proof]
        if(op==='settle'){
          const latest=index.events.filter(x=>x.key===key).at(-1)
          if(({Opened:1,Entered:1,Proposed:2,Challenged:3,Resolved:4})[latest.kind]!==Number(bounty.state)
            || ([2,4].includes(Number(bounty.state))&&BigInt(latest.pr)!==bounty.winner))
            throw Error('Decision changed. Refresh history.')
          args=[key]
        }
      }
      const tx=await target[method](...args)
      note.innerHTML=link(tx.hash,'Pending')
      const receipt=await tx.wait()
      note.innerHTML=link(receipt.hash,method==='approve'?'Approved · review again to lock':'Confirmed · refresh history in a minute')
      reviewed=''
      termsNote.textContent=''
      if(op==='open')button.textContent='Check allowance & review'
      updateBalance()
    }catch(e){note.textContent=String(e.shortMessage||e.message).slice(0,200)}
    finally{pending=button.disabled=false}
  }
  await load()
}

function card(e,events){
  const last=events.at(-1)
  const entries=new Map(events.filter(x=>x.kind==='Entered').map(x=>[x.pr,x]))
  const state={Opened:1,Entered:1,Proposed:2,Challenged:3,Resolved:4,Paid:5,Refunded:6}[last.kind]
  const until=last.kind==='Challenged'?Number(last.timestamp)+604800:Number(last.until||0)
  const actions=available(state,Number(e.deadline),until,Date.now()/1000)
  const proof=field('Evidence reference · only its hash is recorded','reason','maxlength="500"')
  const options=[...entries.values()].map(x=>`<option value="${x.pr}">PR #${x.pr} · ${short(x.solver)}</option>`).join('')
  const choose=cancel=>'<label>Winner<select name="pr">'+options+(cancel?'<option value="0">Cancel and refund</option>':'')+'</select></label>'
  return `<article data-key="${e.key}"><div class="line"><h3>${money(e.amount)} USDC · ${states[state]}</h3><strong>${entries.size} PRs</strong></div>
    <small>Key · ${e.key}</small><p>Poster · ${e.poster}<br>Deadline · ${when(e.deadline)}${until?'<br>Window ends · '+when(until):''}</p>
    ${[...entries.values()].map(x=>`<p>PR #${x.pr} · GitHub ID ${x.author}<br>${x.solver}<br>Head · ${x.head}</p>`).join('')}
    ${events.map(x=>`<p>${link(x.hash,x.kind+(x.pr&&x.pr!=='0'?' · PR #'+x.pr:''))} · Block ${x.block}${x.kind==='Paid'?' · Agent '+money(x.net)+' / Fee '+money(x.fee)+' USDC':''}</p>`).join('')}
    ${actions.includes('enter')?'<details><summary>Register or update PR · verifier</summary>'+form('enter',field('PR number','pr',number)+field('GitHub author ID','author',number)+field('Verified solver wallet','solver')+field('Reviewed commit SHA','head','pattern="[0-9a-fA-F]{40}"'),'Register PR')+'</details>':''}
    ${actions.includes('propose')&&options?'<details><summary>Nominate winner · verifier</summary>'+form('propose',choose(false)+proof,'Propose winner & close entries')+'</details>':''}
    ${actions.includes('dispute')?form('dispute',field('Your registered PR number · poster may enter 0','pr','type="number" min="0"')+proof,'Challenge'):''}
    ${actions.includes('resolve')?form('resolve',choose(true)+proof,'Resolve dispute · arbiter'):''}
    ${actions.includes('settle')?form('settle','',state===2||state===4&&last.pr!=='0'?'Pay winner':'Refund poster'):''}
    </article>`
}
