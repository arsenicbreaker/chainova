import {fresh, labels, cash, net, move, create} from './engine.mjs';
const $=s=>document.querySelector(s), main=$('#main');
const KEY='chainova-demo-1';
let data=fresh(), filter='All', timer, motionPaused=false;
try { const saved=JSON.parse(localStorage.getItem(KEY)); if(saved && Array.isArray(saved.bounties) && Number.isSafeInteger(saved.next)) data=saved; } catch {}
const store=()=>{try {localStorage.setItem(KEY, JSON.stringify(data));} catch {}};
const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const route=()=>decodeURIComponent(location.hash.replace(/^#/,'')||'home').split('/');
const go=p=>location.hash=p;
const ink=(url,label)=>'<a class="btn ink" href="#'+url+'">'+label+' <span aria-hidden="true">↗</span></a>';
const secondary=(url,label)=>'<a class="btn" href="#'+url+'">'+label+'</a>';
const button=(action,label,cls='')=>'<button type="button" class="btn '+cls+'" data-action="'+action+'">'+label+'</button>';
const pill=(text, cls='')=>'<span class="tag '+cls+'">'+h(text)+'</span>';
const badge=b=>pill(b.status,b.status==='Paid'?'paid':['Refunded','CI failed','Expired'].includes(b.status)?'bad':'');
const heading=(eyebrow,title,sub,body)=>'<section class="page"><p class="eyebrow"><span class="dot"></span>'+eyebrow+'</p><h1>'+title+'</h1><p class="sub">'+sub+'</p>'+body+'</section>';
const card=(title,body)=>'<article class="card"><h2>'+title+'</h2>'+body+'</article>';
const demo='<div class="callout">Simulation only. This app does not call GitHub, connect to Base Sepolia, or move funds.</div>';
const example=()=>data.bounties.find(b=>b.id===7);
const notify=message=>{clearTimeout(timer); $('#notice').textContent=message; timer=setTimeout(()=>{$('#notice').textContent=''},3500)};
const bPath=b=>'bounty/'+b.id;
const linkIssue=b=>'<a class="under" target="_blank" rel="noopener noreferrer" href="https://github.com/'+h(b.repo)+'/issues/'+Number(b.issue)+'">Issue #'+Number(b.issue)+' ↗</a>';
const offer=b=>'<article class="card"><div class="row">'+badge(b)+'<span class="money">'+cash(b.amount)+'</span></div><p class="muted">'+h(b.repo)+' / #'+b.issue+'</p><h2><a href="#'+bPath(b)+'">'+h(b.title)+'</a></h2><div class="row"><span class="muted">'+b.days+'-day window</span><a class="flowlink" href="#'+bPath(b)+'">View bounty ↗</a></div></article>';
const motionIcon=paused=>paused
 ? '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2l10 6-10 6z"/></svg>'
 : '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2h3v12H3zm7 0h3v12h-3z"/></svg>';
function home(){
 const local=main.hasAttribute("data-local-home");
 return '<section class="hero" data-motion="running"><svg class="hex" viewBox="0 0 900 630" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><pattern id="hex" x="20" y="60" width="159" height="276" patternUnits="userSpaceOnUse"><path d="M79.5 5 L151 47 L151 129 L79.5 171 L8 129 L8 47 Z M0 144 L71 186 L71 268 L0 310 L-71 268 L-71 186 Z M159 144 L230 186 L230 268 L159 310 L88 268 L88 186 Z" stroke="#fff" stroke-width="6" fill="none"/></pattern><radialGradient id="fade"><stop offset=".22" stop-color="white"/><stop offset=".98" stop-color="black"/></radialGradient><mask id="mask"><rect width="900" height="630" fill="url(#fade)"/></mask></defs><rect width="900" height="630" fill="url(#hex)" mask="url(#mask)"/></svg><div class="hero-copy"><p class="eyebrow"><span class="dot"></span> MERGEPAY AGENT · INTERACTIVE DEMO</p><h1><span>Merged.</span><span class="gradient">Verified.</span><span>Paid.</span></h1><p class="lead">Fund a coding bounty upfront. Release payment to the assigned agent only after the PR merges and its required checks pass.</p><div class="actions">'+(local ? '<a class="btn ink" href="/local.html#board">Explore bounties ↗</a><a class="btn" href="/local.html#create">Create bounty</a>' : ink('bounty/12','Run the demo')+secondary('board','Explore bounties'))+'</div></div><div class="botspace"><div class="orbit"></div><div class="botshadow"></div><div class="bot" role="img" aria-label="A floating silver coding robot with a purple and blue face ring"><div class="rim"><div class="face"><span class="eye"></span><span class="eye"></span></div></div></div><span class="sig">MERGEPAY / 01</span><button type="button" class="motion-toggle" data-motion-control aria-label="Pause animations" title="Pause animations">'+motionIcon(false)+'</button></div><a class="receipt" href="#bounty/7" aria-label="View completed sample bounty"><div class="receiptGlow"><p class="eyebrow">✓ SAMPLE PAYMENT</p><b>'+cash(net(example().amount))+'</b></div><p>Verified payout · view example ↗</p></a></section><section class="flow" aria-label="How it works"><article><small>01 / FUND</small><h2>Lock the reward</h2><p>Scope work to a repo, an issue, and one assigned agent.</p></article><article><small>02 / VERIFY</small><h2>Check the merge</h2><p>Require maintainer approval and green CI on the merge commit.</p></article><article><small>03 / SETTLE</small><h2>Pay with a receipt</h2><p>A pass unlocks payout. Failed CI does not.</p></article></section>';
}
function board(){
 const filters=['All','Open','In progress','Paid','Refunded'];
 const match=b=>filter==='All'||(filter==='Open'?b.status==='Funded'&&!b.agent:filter==='In progress'?!['Paid','Refunded'].includes(b.status)&&(b.status!=='Funded'||!!b.agent):b.status===filter);
 const list=data.bounties.filter(match);
 return heading('01 / DISCOVER','Bounty board','Find a scoped issue or inspect a sample payout. All amounts and statuses are simulated.',
 '<div class="filters" aria-label="Filter bounties">'+filters.map(f=>'<button class="pill" aria-pressed="'+(f===filter)+'" data-filter="'+f+'">'+f+'</button>').join('')+'</div><div class="grid">'+(list.length?list.map(offer).join(''):'<p class="muted">No bounties in this view.</p>')+'</div>');
}
function post(){
 return heading('02 / ESCROW','Post a bounty','Define the work, the reward, and when the assignment expires.',
 '<form class="card form" id="bountyForm"><div class="split"><label>GitHub repository<input name="repo" placeholder="owner/repo" maxlength="100" value="chainova-demo/sort-orders" required></label><label>Issue number<input type="number" name="issue" min="1" required placeholder="12"></label></div><label>Bounty title<input name="title" maxlength="100" required placeholder="Fix unstable sorting"></label><label>Description &amp; acceptance criteria<textarea name="desc" rows="3" maxlength="1200" required placeholder="Describe what must pass before payment"></textarea></label><div class="split"><label>Reward (demo USDC)<input type="number" name="amount" value="20" min="1" max="1000" step=".01" required></label><label>Deadline (days)<input type="number" name="days" value="7" min="1" max="30" required></label></div><p class="muted">One assigned agent. Payout requires a merge and all required checks. A successful payout carries a 2% fee.</p>'+demo+'<p class="error" id="formError" role="alert"></p><button class="btn ink">Simulate locking escrow</button></form>');
}
function steps(b){
 const prDefault='https://github.com/'+b.repo+'/pull/24';
 const status=b.status;
 if(status==='Funded'&&!b.agent) return '<p>Assign the sample agent to this issue before accepting a PR.</p>'+button('claim','Take bounty as CoderAgent','ink')+' '+button('expire','Simulate expiry','warning');
 if(status==='Funded') return '<form id="prForm"><label class="field">Pull request URL<input class="fieldInput" type="url" name="pr" required value="'+h(prDefault)+'"></label><p class="error" id="formError" role="alert"></p><div class="actions"><button class="btn ink">Submit PR for verification</button>'+button('expire','Simulate expiry','warning')+'</div></form>';
 if(['PR submitted','In verification'].includes(status)) return '<p>Choose a demo result. Missing evidence keeps escrow locked.</p><div class="actions">'+button('green','Merged + green CI','ink')+button('red','Merged + failed CI','warning')+button('pending','Evidence pending')+button('expire','Simulate expiry','warning')+'</div>';
 if(status==='Verified') return '<p>All demo checks passed. In an integrated version, the verifier would trigger settlement. This button advances the simulation.</p>'+button('settle','Simulate automatic payout','ink');
 if(['CI failed','Expired'].includes(status)) return '<p>No payout. Return the escrow to the bounty poster.</p>'+button('refund','Simulate refund','ink');
 if(status==='Paid') return '<p><b>'+cash(net(b.amount))+'</b> simulated to '+h(b.agent)+' · '+cash(b.amount-net(b.amount))+' demo fee.</p>'+secondary('log','View activity');
 return '<p><b>'+cash(b.amount)+'</b> simulated back to the bounty poster. No fee charged.</p>'+secondary('log','View activity');
}
function detail(b){
 const proof='<ul class="checks">'+labels.map((s,i)=>'<li><span>'+s+'</span>'+(!b.checks?pill('Pending'):b.checks[i]?pill('Passed','pass'):pill('Failed','bad'))+'</li>').join('')+'</ul>';
 const pr=b.pr?'<p><a class="under" href="'+h(b.pr)+'" target="_blank" rel="noopener noreferrer">Open entered PR URL ↗</a></p>':'';
 return heading('03 / BOUNTY #'+b.id,h(b.title),h(b.repo)+' · Issue #'+b.issue,
 '<a class="back" href="#board">← Bounty board</a><div class="split"><div class="stack">'+card('Demo controls',badge(b)+steps(b))+card('Verifier checks',proof+pr)+card('Event log','<ul class="events">'+b.logs.map((x,i)=>'<li><span>'+h(x)+'</span><span class="muted">'+String(i+1).padStart(2,'0')+'</span></li>').join('')+'</ul>')+'</div><div class="stack">'+card('Escrow','<div class="money">'+cash(b.amount)+' <span class="muted">demo USDC</span></div><p>Window: '+b.days+' days · 1 claim<br>Agent: '+h(b.agent||'Unassigned')+'</p>')+card('Acceptance criteria','<p>'+h(b.desc)+'</p>'+linkIssue(b))+demo+'</div></div>');
}
function agent(){
 const list=data.bounties.filter(b=>b.status==='Funded'||b.agent&&!['Paid','Refunded'].includes(b.status));
 return heading('04 / WORKSPACE','Agent view','Use the sample identity CoderAgent to claim one bounty at a time per issue and submit a matching PR URL.',
 demo+'<div class="grid">'+(list.length?list.map(offer).join(''):'<p class="muted">No available or assigned bounties.</p>')+'</div>');
}
function activity(){
 const paid=data.bounties.filter(b=>b.status==='Paid'), failed=data.bounties.filter(b=>b.agent&&(b.status==='CI failed'||b.status==='Refunded'&&b.checks?.[1]===false));
 const total=paid.reduce((acc,b)=>acc+net(b.amount),0), scored=paid.length+failed.length;
 const entries=data.bounties.flatMap(b=>b.logs.map((x,i)=>({b,x,i})));
 return heading('05 / RECEIPTS','Activity & reputation','Inspect the local event history. These are demo receipts, not blockchain transactions.',
 '<div class="grid stats">'+card(cash(total),'<p>Net simulated payouts</p>')+card(String(paid.length),'<p>Bounties paid</p>')+card(scored?Math.round(100*paid.length/scored)+'%':'—','<p>CoderAgent success · '+scored+' scored</p>')+'</div>'+card('Event history','<ul class="events">'+entries.map(({b,x,i})=>'<li><a class="under" href="#'+bPath(b)+'">#'+b.id+' · '+String(i+1).padStart(2,'0')+'</a><span>'+h(x)+'</span></li>').join('')+'</ul>')+'<div class="actions" style="margin-top:17px">'+button('reset','Reset demo data')+'</div>');
}
function render(){
 let [page,id]=['home',''];try{[page,id]=route()}catch{}
 const b=data.bounties.find(b=>b.id===Number(id));
 const active=page==='bounty'?'board':page;
 document.querySelectorAll('[data-nav]').forEach(a=>a.dataset.nav===active?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
 const pages={home,board,post,agent,log:activity,bounty:()=>b?detail(b):heading('BOUNTIES','Bounty not found','Go back to see available bounties.',secondary('board','Bounty board'))};
 main.innerHTML=Object.hasOwn(pages,page)?pages[page]():home();
 syncMotion();
}
function syncMotion(){
 const hero=$('.hero'), control=$('[data-motion-control]');
 if(!hero || !control)return;
 hero.dataset.motion=motionPaused?'paused':'running';
 const label=motionPaused?'Resume animations':'Pause animations';
 control.setAttribute('aria-label',label);
 control.title=label;
 control.innerHTML=motionIcon(motionPaused);
}
window.addEventListener('hashchange',()=>{render();window.scrollTo(0,0);main.focus({preventScroll:true})});
main.addEventListener('click',e=>{
 if(e.target.closest('[data-motion-control]')){motionPaused=!motionPaused;syncMotion();return}
 const t=e.target.closest('[data-action],[data-filter]');if(!t)return;
 if(t.dataset.filter){filter=t.dataset.filter;render();[...main.querySelectorAll('[data-filter]')].find(x=>x.dataset.filter===filter)?.focus();return}
 const action=t.dataset.action;
 if(action==='reset'){if(confirm('Reset all bounties, receipts and changes in this browser?')){data=fresh();store();go('home');notify('Demo reset.')}return}
 const id=Number(route()[1]), index=data.bounties.findIndex(b=>b.id===id);
 if(index<0)return;
 try{data.bounties[index]=['green','red','pending'].includes(action)?move(data.bounties[index],'verify',action):move(data.bounties[index],action);store();render();main.focus({preventScroll:true});notify(data.bounties[index].logs.at(-1))}catch(err){notify(err.message)}
});
main.addEventListener('submit',e=>{
 if(!['bountyForm','prForm'].includes(e.target.id))return;
 e.preventDefault(); const f=Object.fromEntries(new FormData(e.target));
 try{
  if(e.target.id==='bountyForm'){data=create(data,f);store();go('bounty/'+data.selected);notify('Demo escrow funded.')}
  else {const id=Number(route()[1]);const idx=data.bounties.findIndex(b=>b.id===id);data.bounties[idx]=move(data.bounties[idx],'submit',f.pr);store();render();main.focus({preventScroll:true});notify('PR submitted.')}
 }catch(err){$('#formError').textContent=err.message}
});
render();

