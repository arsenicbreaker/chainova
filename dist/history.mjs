const usdc=value=>{
  const digits=BigInt(value).toString().padStart(7,'0')
  return digits.slice(0,-6)+'.'+digits.slice(-6).replace(/(?<=\d\d)0+$/,'')
}
const labels={Funded:'Reward locked',Submitted:'Revision submitted',Verified:'Evidence verified',
  Rejected:'Evidence rejected',Released:'Reward released',Refunded:'Poster refunded'}

export function historyTable(index,key,filter='All'){
  const rows=index.events.filter(r=>(!key||r.key===key)&&(filter==='All'||r.kind===filter))
  return rows.reverse().map(r=>{
    if(!Object.hasOwn(labels,r.kind)||!/^0x[\da-f]{64}$/i.test(r.hash)||!/^0x[\da-f]{64}$/i.test(r.key)
        ||!Number.isSafeInteger(r.block))throw Error('Invalid record')
    const amount=r.kind==='Released'?`Agent ${usdc(r.net)} · Fee ${usdc(r.fee)} USDC`:
      r.amount?usdc(r.amount)+' test USDC':''
    return `<a class="tx-row" href="https://sepolia.basescan.org/tx/${r.hash}" target="_blank" rel="noreferrer">
      <span><strong>${labels[r.kind]}</strong><small>Block ${r.block.toLocaleString('en-US')} · Key …${r.key.slice(-8)}</small></span>
      <span>${amount}<small>${r.hash.slice(0,10)}…${r.hash.slice(-6)} ↗</small></span></a>`
  }).join('')||'<p>No matching escrow events yet.</p>'
}

export function mountHistory(panel,key){
  panel.innerHTML=`<small>BASE SEPOLIA · PUBLIC</small><h2>Transaction history</h2>
    <div class="line"><select aria-label="Filter escrow events">${['All',...Object.keys(labels)].map(k=>`<option>${k}</option>`).join('')}</select>
    <button class="btn">Refresh history</button></div>
    <p role="status">Loading escrow events…</p><div class="tx-list"></div>`
  const select=panel.querySelector('select'),button=panel.querySelector('button')
  const status=panel.querySelector('p'),list=panel.querySelector('.tx-list')
  async function load(){
    button.disabled=true
    try{
      const response=await fetch('/escrow-history.json',{cache:'no-store'})
      if(!response.ok)throw Error()
      const index=await response.json()
      const render=()=>{list.innerHTML=historyTable(index,key,select.value)}
      render()
      select.onchange=render
      status.textContent='Indexed through block '+index.block.toLocaleString('en-US')+' · New events may take a minute.'
    }catch{status.textContent='History unavailable. Refresh to retry.'}
    finally{button.disabled=false}
  }
  button.onclick=load
  load()
}
