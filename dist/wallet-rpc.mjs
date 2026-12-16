export const chainId='0x14a34'
export const token='0x036CbD53842c5426634e7929541eC2318f3dCF7e'

export async function readWallet(provider) {
  const [address]=await provider.request({method:'eth_accounts'})
  if(!address) return null
  if(!/^0x[0-9a-f]{40}$/i.test(address)) throw Error('Invalid account')
  const network=()=>provider.request({method:'eth_chainId'})
  if(BigInt(await network())!==BigInt(chainId)) return {address,wrongNetwork:true}
  const data='0x70a08231'+address.slice(2).toLowerCase().padStart(64,'0')
  const raw=await provider.request({method:'eth_call',params:[{to:token,data},'latest']})
  if(!/^0x[0-9a-f]{64}$/i.test(raw)||BigInt(await network())!==BigInt(chainId)) throw Error('Invalid balance response')
  const digits=BigInt(raw).toString().padStart(7,'0')
  const fraction=digits.slice(-6).replace(/0+$/,'')
  return {address,balance:digits.slice(0,-6)+(fraction?'.'+fraction:'')}
}

export async function switchNetwork(provider){
  try{
    await provider.request({method:'wallet_switchEthereumChain',params:[{chainId}]})
  }catch(e){
    if(e.code!==4902 && e.data?.originalError?.code!==4902) throw e
    await provider.request({method:'wallet_addEthereumChain',params:[{
      chainId,chainName:'Base Sepolia',nativeCurrency:{name:'Ether',symbol:'ETH',decimals:18},
      rpcUrls:['https://sepolia.base.org'],blockExplorerUrls:['https://sepolia.basescan.org']
    }]})
    if(BigInt(await provider.request({method:'eth_chainId'}))!==BigInt(chainId))
      await provider.request({method:'wallet_switchEthereumChain',params:[{chainId}]})
  }
}
