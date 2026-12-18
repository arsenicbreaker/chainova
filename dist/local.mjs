import {mountHistory} from './history.mjs'
import {bindFunding,fundingPanel,setupForm,getTerms} from './funding-ui.mjs'
const root = document.querySelector('#workspace')
const error = document.querySelector('#error')
const hosted = location.hostname === 'chainova.ai.id'
const usage = hosted ? 'Public demo · 1 start per IP and 5 overall per day. Resets at 00:00 UTC.' : 'Running the agent uses your configured model gateway.'
const api = '/api/v1/bounties'
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const date = value => new Date(value*1000).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})
const title = 'Keep equal-price orders in arrival order'
const mode = '<span class="sim">Simulation · No funds locked</span>'
const back = '<a class="back" href="#board">← All bounties</a>'
let timer, version = 0

async function request(url, data) {
  const headers = {'X-Chainova':'local'}
  if (data) Object.assign(headers, {'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()})
  const r = await fetch(url,{headers, method:data?'POST':'GET',body:JSON.stringify(data)})
  const body = await r.json()
  if (!r.ok) throw new Error(typeof body.detail === 'string' ? body.detail : 'Check the bounty details and try again.')
  return body
}
function warn(e) {
  error.textContent = e.message
  error.hidden = false
}
function state(b) {
  if (['open','claimed'].includes(b.status) && Date.now()/1000 >= (b.expires || b.deadline)) return 'expired'
  return b.status
}
const busy = b => Boolean(b.runningCI && Date.now()/1000-b.runningCI < 120)
const watching = b => state(b)==='claimed' || busy(b)
function badge(b) {
  const s = busy(b)?'checking':b.verification?.decision || state(b)
  return `<span class="tag ${s}">${({claimed:'Running',submitted:'Awaiting review',pending:'CI pending',eligible:'Eligible for payout',blocked:'Blocked',checking:'Checking CI',open:'Open',failed:'Failed',expired:'Expired'})[s]}</span>`
}
function board(rows) {
  return `<section class="lead"><div><small>OPENMINION / LOCAL WORKSPACE</small><h1>Bounties</h1><p><a class="btn" href="#open">Open Bounty V2 · Multiple solvers →</a></p>
    <p>Run a coding agent on a sample issue and inspect its patch. GitHub is simulated.</p></div>
    <div class="visual" aria-hidden="true"><b></b><b></b><b></b><span class="face"><i></i><i></i></span></div></section>
    <div class="line"><h2>All bounties · ${rows.length}</h2><span>demo/orders &nbsp; / &nbsp; demo</span></div>
    ${rows.length ? rows.reverse().map(b=>`<a class="panel row" href="#${b.id}"><div><small>${b.escrow?"BASE SEPOLIA":"SIMULATION"} · DEMO/ORDERS #1 · ${date(b.deadline)}</small><h3>${title}</h3></div>${badge(b)}<strong>${b.reward} USDC ↗</strong></a>`).join('') :
    '<section class="panel empty"><h2>Start with the sorting bug</h2><p>Two tests fail when orders share a price. Let OpenMinion try a fix.</p><a class="btn ink" href="#create">Create first bounty ↗</a></section>'}`
}
function create(rows) {


  const d = new Date(Date.now()+86400000)
  const deadline = new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)
  return back+`<h1>Create bounty</h1><p><a class="btn" href="#open">Open Bounty V2 · Multiple solvers →</a></p><div class="columns"><form class="panel" id="create">
    <label>Demo issue<input readonly value="https://github.com/demo/orders/issues/1"></label>
    <label>Target branch<input readonly value="demo"></label>
    <label>Funding<select name="funding"><option value="demo">Simulation · no token transfer</option><option value="base">Base Sepolia · test USDC</option></select></label>
    <label id="payee" hidden>Agent payout address<input name="agent" placeholder="0x…" autocomplete="off" pattern="0x[0-9a-fA-F]{40}"></label>
    <label>Reward (USDC)<input name="reward" type="number" min="1" max="1000000" required value="25"></label>
    <label>Deadline (local time)<input name="deadline" type="datetime-local" required value="${deadline}"></label>
    <button class="btn ink">Create bounty →</button></form>
    <aside class="panel"><div id="terms">${mode}</div><h2>${title}</h2><p>Sort by price, lowest first. Preserve the input order for ties.</p>
    <p>Only orders.py can change. Docker runs the same four tests before and after the patch.</p>
    <p>GitHub is simulated. ${usage}</p></aside></div>`
}
const names = {baseline:'Initial tests',read_issue:'Read issue #1',read_source:'Read orders.py',apply_patch:'Apply patch',run_tests:'Run regression tests',failed:'Run stopped'}
function verification(b) {
  if (!b.simulated || b.status !== 'submitted') return ''
  if (!b.review) return `<section class="panel review">
    <small>MAINTAINER REVIEW · LOCAL ONLY</small><h2>Review the patch above</h2>
    <p>Approval creates a merge commit in a temporary Git repository. GitHub and your working branch stay unchanged.</p>
    <button class="btn ink" data-action="merge">Approve &amp; merge locally</button></section>`
  const v = b.verification
  const last = b.ciHistory.at(-1)
  const reason = busy(b) ? 'Running Docker tests on the merge commit…'
    : b.settlementProof ? 'Local checks passed. Evidence is frozen. See Base Sepolia escrow for settlement status.'
    : v.decision==='eligible' ? 'All required checks passed. The reward is illustrative and no funds will move.'
    : v.decision==='blocked' ? 'Reward held. Review the failed checks below.'
    : last ? 'Evidence incomplete. Check Docker and the local files, then rerun CI.'
    : 'Merge recorded. Run CI on the merge commit to check payout eligibility.'
  return `<section class="panel review">
    <div class="line"><h2>Merge verification</h2>${badge(b)}</div>
    <p role="status">${reason}</p>
    <small>LOCAL MERGE / ${esc(b.review.mergeSha)}</small>
    <div class="checks">${Object.entries(v.checks).map(([key,value])=>
      `<div>${esc(key)}<b class="${value}">${value}</b></div>`).join('')}</div>
    ${b.settlementProof?'<a class="btn ink" href="#fund" id="show-fund">View settlement ↑</a>':`<button class="btn ink" data-action="ci" ${busy(b)?'disabled':''}>${busy(b)?'Checking…':last?'Re-run local CI':'Run local CI'}</button>`}
    <details><summary>Review evidence · ${b.ciHistory.length} CI attempts</summary>
    <p>Reviewed locally · ${date(b.review.reviewedAt)}</p>
    <small>Approved head / ${esc(b.review.approvedSha)}<br>Evidence SHA-256 / ${esc(v.evidenceHash)}</small>
    ${[...b.ciHistory].reverse().map(c=>`<h3>${esc(c.workflow)} #${c.id} · ${esc(c.result)}</h3>
    <small>${esc(c.sha)} · ${date(c.finishedAt)}</small><pre>${esc(c.log||'No test output')}</pre>`).join('')}</details>
    </section>`
}
function detail(b) {
  const s = state(b)
  const passed = b.events.some(e=>e.name==='run_tests' && e.result.startsWith('PASS'))
  const diff = (b.diff||'').split('\n').map(line=>`<span class="${line.startsWith('+')?'plus':line.startsWith('-')?'minus':''}">${esc(line)}</span>`).join('')
  const message = {
    open:usage,
    claimed:passed?'Worker tests passed. Waiting for independent verification.':'The agent is working. This page updates automatically.',
    submitted:b.review?'Local merge recorded. See verification below.':'Publisher recheck passed. Review the simulated PR below.',
    expired:'The deadline or claim window has passed. Create a new bounty to try again.',
    failed:'No PR created. Check Docker and the model configuration, then try a new bounty.'
  }[s]
  return back+`<div class="line"><small>DEMO/ORDERS #1 · DEMO</small>${badge(b)}</div><h1>${title}</h1>
    <div class="columns"><div><section class="panel"><h2>Agent activity</h2>
    <div class="trail">${b.events.map(e=>`<div><strong>${names[e.name]}</strong><time>${e.seconds == null?'':e.seconds.toFixed(1)+'s'}</time><p>${esc(e.result)}</p></div>`).join('') || (s==='claimed'?'Starting OpenMinion…':'No activity yet.')}</div>
    ${b.runId?`<small>RUN / ${esc(b.runId)}</small>`:''}</section>
    <section class="panel"><h2>Regression tests</h2><div class="scores"><div>Before <b>${b.events.some(e=>e.name==='baseline')?'2 / 4':'—'}</b></div><div>After <b>${passed?'4 / 4':b.events.some(e=>e.name==='run_tests')?'Failed':'—'}</b></div></div></section></div>
    <aside class="panel">${b.escrow?'<small>BASE SEPOLIA · TEST USDC</small>':mode}<h2>${b.reward} USDC</h2><p>Deadline · ${date(b.deadline)}</p><p role="status">${message}</p>
    ${b.escrow?fundingPanel(b):''}
    ${s==='open'?'<button class="btn ink" id="start" disabled>Run agent ↗</button>':['expired','failed'].includes(s)?'<a class="btn ink" href="#create">Create new bounty</a>':''}</aside></div>
    <section class="panel"><h2>Patch · orders.py</h2>${b.diff?`<pre>${diff}</pre>`:'<p>The diff appears after the publisher verifies the patch.</p>'}</section>${verification(b)}`
}
function agent(rows) {
  const current = rows.find(b=>['open','claimed'].includes(state(b)))
  const runs = rows.filter(b=>b.runId)
  const passed = runs.filter(b=>b.status==='submitted').length
  return `<section class="lead"><div><small>AGENT / LOCAL WORKSPACE</small><h1>OpenMinion</h1>
    <p>Reads the issue, patches orders.py and tests the change in Docker.</p>
    <a class="btn ink" href="#${current?.id || 'create'}">${current ? state(current)==='claimed'?'View live run':'Open bounty':'Create bounty'} ↗</a></div>
    <div class="visual" aria-hidden="true"><b></b><b></b><b></b><span class="face"><i></i><i></i></span></div></section>
    <div class="line"><h2>Agent overview</h2><a class="back" href="#log">View activity →</a></div>
    <section class="panel"><div class="scores"><div>Runs<b>${runs.length}</b></div><div>Submitted<b>${passed}</b></div></div>
    <p>Each session allows up to two patches and five minutes. Only a maintainer can approve a local merge.</p>${mode}</section>`
}

function activity(rows) {
  const runs = rows.filter(b=>b.runId).reverse()
  return `<small>CHAINOVA / BASE SEPOLIA</small><h1>Activity</h1><p><a class="btn" href="#open">Open Bounty V2 · Multiple solvers →</a></p>
    <section class="panel" id="tx-history"></section><h2>Your agent runs</h2>
    ${runs.map(b=>`<section class="panel">
      <div class="line"><a href="#${b.id}"><strong>Run ${esc(b.runId.slice(0,8))} ↗</strong></a>${badge(b)}</div>
      <h3><a href="#${b.id}">${title}</a></h3>
      <div class="checks">${b.events.map(e=>`<div><span>${names[e.name]} · ${esc(e.result)}</span><time>${e.seconds==null?'':e.seconds.toFixed(1)+'s'}</time></div>`).join('')}
      ${b.review?`<div>Local merge approved <time>${date(b.review.reviewedAt)}</time></div>`:''}
      ${(b.ciHistory||[]).map(c=>`<div>CI #${c.id} · ${esc(c.result)} <time>${date(c.finishedAt)}</time></div>`).join('')}</div>
      <a class="btn" href="#${b.id}">View bounty ↗</a></section>`).join('') ||
      '<section class="panel empty"><h2>No runs yet</h2><a class="btn ink" href="#board">Explore bounties →</a></section>'}`
}

function escrow(rows) {
  const options = rows.filter(b=>b.simulated && !b.runningCI && b.verification?.decision==='eligible')
  return `<small>CHAINOVA / ESCROW</small><h1>Escrow lab</h1><p><a class="btn" href="#open">Open Bounty V2 · Multiple solvers →</a></p>
    <section class="panel"><small>BASE SEPOLIA · 84532</small><h2>Testnet contract</h2>
    <p>Test USDC · 2% platform fee · Deployed at block 72,553,613</p>
    <p><a style="overflow-wrap:anywhere" target="_blank" rel="noopener noreferrer" href="https://sepolia.basescan.org/address/0x360199E70FC97331C6404E9074f1Ff67f1da887A">0x360199E70FC97331C6404E9074f1Ff67f1da887A ↗</a></p>
    <a class="btn" target="_blank" rel="noopener noreferrer" href="https://sepolia.basescan.org/tx/0x7c955c18d3c77b1387860d59cba09a10ceec886ecc4d884e957429734fb37b42">View deployment on BaseScan ↗</a></section>
    <h2>Local simulations</h2><small>ANVIL / LOCAL CHAIN 31337</small>
    <p>Each experiment deploys fresh contracts on a temporary chain. Demo tokens have no cash value. Your bounties stay unchanged.</p>
    <div class="columns"><section class="panel"><small>01 / VERIFIED MERGE</small><h2>Release a reward</h2>
    ${options.length ? `<label>Verified example<select id="example">${options.map(b=>
      `<option value="${b.id}">Run ${esc(b.runId.slice(0,8))} · ${b.reward} dUSD</option>`).join('')}</select></label>
    <p>Replay the stored evidence. The agent receives 98% and the platform receives 2%.</p>
    <button class="btn ink" data-lab="release">Run local release ↗</button>` :
    '<p>Approve a local merge and pass CI to unlock this example.</p><a class="btn" href="#board">View bounties →</a>'}</section>
    <section class="panel"><small>02 / MISSED DEADLINE</small><h2>Refund the poster</h2>
    <p>Lock 20 dUSD and advance the local clock past the deadline without a submission.</p>
    <button class="btn" data-lab="refund">Run local refund ↗</button></section></div>
    <section class="panel" id="receipt" aria-live="polite">Choose an experiment to see its local transaction receipts.</section>`
}

function labReceipt(data) {
  const amount = n=>Number(n).toFixed(2)+' dUSD'
  return `<small>LOCAL RECEIPT / CHAIN ${data.chainId}</small><h2>${data.scenario==='release'?'Reward released':'Poster refunded'}</h2>
    <div class="checks">${[['Locked',data.amount],['Agent',data.net],['Platform',data.fee],['Refund',data.refund]].map(
      ([label,value])=>`<div>${label}<strong>${amount(value)}</strong></div>`).join('')}</div>
    <details open><summary>Transaction hashes · ${data.receipts.length}</summary>
    ${data.receipts.map(r=>`<p>Block ${r.block} · ${esc(r.action)}<br><small>${esc(r.hash)}</small></p>`).join('')}
    <small>Contract / ${esc(data.escrow)}${data.hash?`<br>Evidence / ${esc(data.hash)}`:''}</small></details>
    <p>The temporary chain has stopped. These hashes only identify this local experiment.</p>`
}

async function render() {
  clearTimeout(timer)
  const v = ++version
  const id = location.hash.slice(1) || 'board'
  error.hidden = true
  try {
    if(id==='open'){
      document.querySelectorAll('nav a').forEach(a=>a.removeAttribute('aria-current'))
      document.querySelector('nav a[href$="#board"]').setAttribute('aria-current','page')
      const page=await import('./open.mjs')
      if(v===version)await page.mount(root)
      return
    }
    const single = /^[a-f0-9]{32}$/.test(id)
    const data = await request(single?api+'/'+id:api)
    if (v !== version) return
    const pages = {escrow,agent, log:activity, create, board}
    const page = Object.hasOwn(pages,id) ? id : 'board'
    const active = page==='create' ? 'board' : page
    for (const link of document.querySelectorAll('nav a')) {
      if (link.hash === '#'+active) link.setAttribute('aria-current','page')
      else link.removeAttribute('aria-current')
    }
    document.title = 'Chainova · '+({escrow:'Escrow lab',agent:'Agent',log:'Activity',board:'Bounties',create:'Create bounty'})[page]
    root.innerHTML = single ? detail(data) : pages[page](data)
    if(single&&data.escrow)root.insertAdjacentHTML('beforeend','<section class="panel" id="tx-history"></section>')
    const historyPanel=root.querySelector('#tx-history')
    if(historyPanel)mountHistory(historyPanel,data.escrow?.key)
    const jump=root.querySelector('#show-fund')
    if(jump)jump.onclick=e=>{e.preventDefault();root.querySelector('#fund').scrollIntoView()}
    if (single ? watching(data) : !['create','escrow'].includes(id) && data.some(watching)) timer=setTimeout(render,1800)
    const labButtons = root.querySelectorAll('[data-lab]')
    for (const button of labButtons) button.onclick = async ()=>{
      const receipt = root.querySelector('#receipt')
      const query = button.dataset.lab==='release' ? '?bid='+root.querySelector('#example').value : ''
      labButtons.forEach(el=>el.disabled=true)
      receipt.textContent='Deploying contracts and checking balances on Anvil…'
      try {
        const result = await request('/local/escrow/'+button.dataset.lab+query,{})
        receipt.innerHTML = labReceipt(result)
      } catch(e) { receipt.textContent=e.message }
      finally { labButtons.forEach(el=>el.disabled=false) }
    }
    const review = root.querySelector('[data-action]')
    if (review) review.onclick = async ()=>{
      review.disabled=true
      try {
        await request(api+'/'+id+'/review/'+review.dataset.action,{})
        if (v===version) render()
      } catch(e) {warn(e);review.disabled=false}
    }
    const form = root.querySelector('form')
    if(form) setupForm(form,data.filter(b=>['open','claimed'].includes(state(b))),mode)
    if(form) form.onsubmit = async e=>{
      e.preventDefault()
      const button = form.querySelector('button')
      button.disabled = true
      try {
        const terms=await getTerms(form)
        const b = await request(api,{...terms,issueUrl:'https://github.com/demo/orders/issues/1',branch:'demo',reward:+form.reward.value,deadline:new Date(form.deadline.value).toISOString()})
        location.hash = b.id
      } catch(e) {warn(e);button.disabled=false}
    }
    const start = root.querySelector('#start')
    if(single && data.escrow) bindFunding(root,data,start,hosted)
    if(start && hosted && !data.escrow) {
      start.disabled=true
      if(!(await request('/local/model')).enabled) {
        start.textContent='Agent temporarily unavailable'
        return
      }
      start.disabled=false
    }
    if(start&&!hosted&&!data.escrow)start.disabled=false
    if(start) start.onclick = async ()=>{
      start.disabled=true
      try { await request('/local/start/'+id,{}); render() }
      catch(e) {warn(e); start.disabled=false}
    }
  } catch(e) { if(v===version) {root.innerHTML=back;warn(e)} }
}
window.onhashchange=()=>{window.scrollTo(0,0);render()}
render()
