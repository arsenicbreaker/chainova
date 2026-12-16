import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {readWallet,chainId,token,switchNetwork} from './dist/wallet-rpc.mjs'

const account='0x'+'a'.repeat(40)
function mock(){
  const wallet=Object.assign(new EventEmitter(),{chain:chainId,accounts:[account],balance:0n})
  wallet.request=async({method,params})=>{
    if(method==='eth_accounts'||method==='eth_requestAccounts')return wallet.accounts
    if(method==='eth_chainId')return wallet.chain
    if(method==='wallet_switchEthereumChain'){wallet.chain=params[0].chainId;return}
    assert.equal(method,'eth_call')
    assert.equal(wallet.chain,chainId)
    assert.deepEqual(params,[{to:token,data:'0x70a08231'+'0'.repeat(24)+wallet.accounts[0].slice(2)},'latest'])
    return '0x'+wallet.balance.toString(16).padStart(64,'0')
  }
  return wallet
}
test('reads six decimals without losing precision',async()=>{
  const wallet=mock()
  for(const [raw,value] of [[0n,'0'],[1n,'0.000001'],[12340000n,'12.34'],[9007199254740993n,'9007199254.740993']]){
    wallet.balance=raw
    assert.equal((await readWallet(wallet)).balance,value)
  }
})
test('no token call on mainnet or disconnected wallet',async()=>{
  const wallet=mock()
  wallet.chain='0x2105'
  assert.equal((await readWallet(wallet)).wrongNetwork,true)
  await switchNetwork(wallet)
  assert.equal(wallet.chain,'0x14a34')
  wallet.accounts=[]
  assert.equal(await readWallet(wallet),null)
})
test('wallet picker, switching, account changes and local disconnect',async()=>{
  const wallet=mock(),nodes={}
  globalThis.window=new EventTarget()
  globalThis.document={
    createElement:()=>({}),
    getElementById:id=>nodes[id]??={replaceChildren(){this.button=null},append(b){this.button=b},showModal(){}}
  }
  window.addEventListener('eip6963:requestProvider',()=>window.dispatchEvent(new CustomEvent('eip6963:announceProvider',
    {detail:{info:{rdns:'test.wallet',name:'Test'},provider:wallet}})))
  await import('./dist/wallet.mjs')
  nodes['wallet-open'].onclick()
  await nodes['wallet-list'].button.onclick()
  assert.match(nodes['wallet-open'].textContent,/0 USDC/)
  wallet.chain='0x1'
  wallet.emit('chainChanged')
  await new Promise(setImmediate)
  assert.equal(nodes['wallet-switch'].hidden,false)
  await nodes['wallet-switch'].onclick()
  wallet.accounts=['0x'+'b'.repeat(40)]
  wallet.emit('accountsChanged')
  await new Promise(setImmediate)
  assert.equal(nodes['wallet-address'].textContent,wallet.accounts[0])
  nodes['wallet-disconnect'].onclick()
  assert.equal(wallet.listenerCount('accountsChanged'),0)
  assert.equal(nodes['wallet-open'].textContent,'Connect wallet')
})
