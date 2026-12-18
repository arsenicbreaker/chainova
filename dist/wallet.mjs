import {readWallet,switchNetwork} from './wallet-rpc.mjs'

const ui=name=>document.getElementById('wallet-'+name)
const choices=new Map()
const key='chainova.wallet.provider'
let active,revision=0,busy=false,preferred
export const currentProvider=()=>active
export const updateBalance=()=>active && refresh()
try{preferred=localStorage.getItem(key)}catch{}
function remember(id){
  preferred=id
  try{if(id)localStorage.setItem(key,id);else localStorage.removeItem(key)}catch{}
}
function message(text){ui('note').textContent=text}
function reset(){
  revision++
  active?.removeListener?.('accountsChanged',refresh)
  active?.removeListener?.('chainChanged',refresh)
  active?.removeListener?.('disconnect',reset)
  active=null
  window.dispatchEvent(new Event('chainova-wallet'))
  remember(null)
  ui('address').textContent=''
  ui('open').textContent=ui('title').textContent='Connect wallet'
  for(const id of ['disconnect','refresh','switch']) ui(id).hidden=true
  list()
}
async function refresh(){
  const n=++revision
  ui('switch').hidden=ui('refresh').hidden=true
  ui('disconnect').hidden=false
  ui('list').replaceChildren()
  ui('address').textContent=''
  ui('title').textContent='Wallet'
  ui('open').textContent='Checking wallet…'
  message('Checking network and balance…')
  try{
    const state=await readWallet(active)
    if(n!==revision)return
    if(!state)return reset()
    const {address,balance,wrongNetwork}=state
    const short=address.slice(0,6)+'…'+address.slice(-4)
    ui('address').textContent=address
    window.dispatchEvent(new Event('chainova-wallet'))
    ui('switch').hidden=!wrongNetwork
    ui('refresh').hidden=!!wrongNetwork
    ui('open').textContent=wrongNetwork?'Switch network':short+' · '+(balance.length>12?'View':balance)+' USDC'
    message(wrongNetwork?'Switch networks to view test USDC.':balance+' test USDC on Base Sepolia')
  }catch{
    if(n!==revision)return
    ui('open').textContent='Retry balance'
    ui('refresh').hidden=false
    message('Could not read your wallet. Check the network and retry.')
  }
}
async function connect(id,ask){
  if(active||busy)return
  busy=true
  const {provider}=choices.get(id)
  try{
    if(ask){
      message('Approve the connection in your wallet.')
      await provider.request({method:'eth_requestAccounts'})
    }
    active=provider
    remember(id)
    provider.on?.('accountsChanged',refresh)
    provider.on?.('chainChanged',refresh)
    provider.on?.('disconnect',reset)
    await refresh()
  }catch(e){
    reset()
    message(e.code===4001?'Connection cancelled.':'Check your wallet for a pending request and retry.')
  }finally{busy=false}
}
function list(){
  if(active)return
  ui('list').replaceChildren()
  if(!busy)message(choices.size?'Choose a browser wallet.':'Open this page in a browser with an EVM wallet extension enabled.')
  for(const [id,{name}] of choices){
    const b=document.createElement('button')
    b.className='btn'
    b.textContent=name
    b.onclick=()=>connect(id,true)
    ui('list').append(b)
  }
}
function discover(){
  window.dispatchEvent(new Event('eip6963:requestProvider'))
  if(!choices.size&&window.ethereum?.request){
    choices.set('legacy',{name:'Browser wallet',provider:window.ethereum})
    if(preferred==='legacy')connect('legacy',false)
  }
  list()
}
window.addEventListener('eip6963:announceProvider',({detail})=>{
  if(!detail?.provider?.request||!detail.info?.rdns)return
  const {rdns,name}=detail.info
  if(choices.has(rdns))return
  choices.delete('legacy')
  choices.set(rdns,{name,provider:detail.provider})
  list()
  if(preferred===rdns)connect(rdns,false)
})
ui('open').onclick=()=>{
  ui('panel').showModal()
  if(active)refresh();else discover()
}
ui('disconnect').onclick=reset
ui('refresh').onclick=refresh
ui('switch').onclick=async()=>{
  const provider=active
  ui('switch').disabled=true
  try{
    await switchNetwork(provider)
    if(active===provider)await refresh()
  }catch(e){
    if(active===provider)message(e.code===4001?'Switch cancelled.':'Select Base Sepolia in your wallet.')
  }finally{ui('switch').disabled=false}
}
discover()
