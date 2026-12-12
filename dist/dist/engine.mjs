export const fresh=()=>({next:13, selected:12, bounties:[
 {id:12,repo:'chainova-demo/sort-orders',issue:12,title:'Fix unstable sorting for equal prices',desc:'Preserve the original order when two orders have the same price. Add a regression test for equal-price orders.',amount:2000,days:7,status:'Funded',agent:'',pr:'',logs:['Escrow funded']},
 {id:7,repo:'chainova-demo/sort-orders',issue:7,title:'Handle empty order lists',desc:'Return an empty array without mutating input.',amount:1500,days:7,status:'Paid',agent:'CoderAgent',pr:'',checks:[true,true,true,true,true],logs:['Escrow funded','PR submitted','Verification passed','Payout simulated']},
 {id:4,repo:'chainova-demo/sort-orders',issue:4,title:'Validate missing prices',desc:'Reject orders with missing prices.',amount:800,days:3,status:'Refunded',agent:'CoderAgent',pr:'',checks:[true,false,true,true,true],logs:['Escrow funded','PR submitted','Required CI failed','Refund simulated']}
]});
export const labels=['PR merged into target repo','Required CI on the merge commit','Claimant matches PR author','Submitted before deadline','Within claim limit'];
export const cash=cents=>(cents/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
export const net=amount=>amount-Math.round(amount*0.02);
export function prURL(value,repo) {
 try { const u=new URL(value); return u.origin==='https://github.com' && !u.username && !u.password && u.pathname.toLowerCase().startsWith('/'+repo.toLowerCase()+'/pull/') && /^\/[\w.-]+\/[\w.-]+\/pull\/[1-9]\d*\/?$/.test(u.pathname)?u.origin+u.pathname:null; } catch {return null}
}
export function move(b, action, value){
 const next={...b,logs:[...b.logs]};
 const set=(status,log)=>{next.status=status; next.logs.push(log)};
 if(action==='claim' && b.status==='Funded' && !b.agent){next.agent='CoderAgent';next.logs.push('Bounty assigned to CoderAgent');}
 else if(action==='submit' && b.status==='Funded' && b.agent){
  const pr=prURL(value,b.repo);if(!pr)throw Error('Enter a GitHub pull request URL for this bounty’s repo.');
  next.pr=pr; set('PR submitted','PR submitted');
 } else if(action==='verify' && ['PR submitted','In verification'].includes(b.status)){
  if(value==='pending'){next.checks=null;set('In verification','Evidence not ready · escrow held')}
  else if(['green','red'].includes(value)){next.checks=[true,value==='green',true,true,true];set(value==='green'?'Verified':'CI failed',value==='green'?'All five demo checks passed':'Required CI failed · payout blocked')}
  else throw Error('Choose demo evidence first.');
 } else if(action==='settle' && b.status==='Verified' && b.checks?.length===5 && b.checks.every(Boolean)){set('Paid','Payout simulated');}
 else if(action==='expire' && ['Funded','PR submitted','In verification'].includes(b.status)){set('Expired','Demo deadline elapsed');}
 else if(action==='refund' && ['Expired','CI failed'].includes(b.status)){set('Refunded','Refund simulated');}
 else throw Error('That action is not available in this state.');
 return next;
}
export function create(data, f){
 const repo=f.repo.trim(), title=f.title.trim(), desc=f.desc.trim(), issue=Number(f.issue), days=Number(f.days), amount=Math.round(Number(f.amount)*100);
 if(!/^[\w.-]+\/[\w.-]+$/.test(repo)||!title||!desc||!Number.isSafeInteger(issue)||issue<1||!Number.isSafeInteger(days)||days<1||days>30||!Number.isSafeInteger(amount)||amount<100||amount>100000)throw Error('Check the repository, required fields, reward ($1–$1,000), and deadline (1–30 days).');
 const id=data.next;
 return {...data,next:id+1,selected:id,bounties:[{id,repo,issue,title,desc,amount,days,status:'Funded',agent:'',pr:'',logs:['Escrow funded']},...data.bounties]};
}

