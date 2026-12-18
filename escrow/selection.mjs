import {getAddress,id} from 'ethers'

// Only consume independently authenticated GitHub snapshots and server-side identity bindings.
// Never accept these objects directly from a solver.
export function selectWinner(policy, entries, snapshots, bindings) {
  if(!policy.checks?.length || !policy.repoId || !policy.issue || !policy.branch ||
    !Number.isSafeInteger(policy.deadline)) throw Error('Incomplete policy')
  const candidates=[]
  for(const entry of entries){
    const pr=snapshots.get(entry.pr)
    if(!pr || pr.number!==entry.pr || pr.repoId!==policy.repoId || pr.base!==policy.branch ||
      !pr.closedIssues?.some(i=>i.repoId===policy.repoId&&i.number===policy.issue) ||
      pr.authorId!==entry.author || bindings.get(entry.author)!==getAddress(entry.solver) ||
      !/^[a-f0-9]{40}$/.test(pr.head) || pr.head!==entry.head ||
      !Number.isSafeInteger(entry.registeredAt) || entry.registeredAt>policy.deadline ||
      !pr.merged || !Number.isSafeInteger(pr.mergedAt) || pr.mergedAt<entry.registeredAt ||
      !/^[a-f0-9]{40}$/.test(pr.mergeSha) || !policy.maintainers.includes(pr.mergedBy)) continue
    const checks=policy.checks.map(rule=>pr.checks.filter(c=>c.sha===pr.mergeSha &&
      c.appId===rule.appId && c.name===rule.name))
    if(!checks.every(group=>group.length===1 && group[0].conclusion==='success'))continue
    candidates.push({pr:entry.pr,head:'0x'+entry.head,solver:entry.solver,
      proof:id(JSON.stringify([policy,entry,pr.mergeSha,pr.mergedAt,pr.mergedBy,checks]))})
  }
  return candidates.sort((a,b)=>snapshots.get(a.pr).mergedAt-snapshots.get(b.pr).mergedAt||a.pr-b.pr)[0]??null
}
