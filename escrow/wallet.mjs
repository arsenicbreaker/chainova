const el=id=>document.getElementById(id)
let wallet,artifact,ContractFactory,Contract
const options=new Map()
function detect(){
  const found=options.size || window.ethereum?.request
  el('hint').textContent=found ? 'Wallet terdeteksi. Buka kunci ekstensi sebelum menghubungkan.' :
    'Wallet belum terdeteksi. Buka '+location.origin+' di profil browser dengan ekstensi wallet aktif.'
  el('connect').textContent=found?'Hubungkan wallet':'Cek ulang wallet'
}
window.addEventListener('eip6963:announceProvider',({detail})=>{
  if(!detail?.provider?.request || !detail.info?.uuid || options.has(detail.info.uuid)) return
  options.set(detail.info.uuid,detail.provider)
  el('wallet').add(new Option(detail.info.name,detail.info.uuid))
  el('picker').hidden=false
  detect()
})
window.addEventListener('ethereum#initialized',detect)
window.dispatchEvent(new Event('eip6963:requestProvider'))
detect()
el('connect').disabled=false
el('wallet').onchange=()=>{
  el('switchNetwork').hidden=true
  el('deploy').disabled=true
  el('account').textContent=''
  status('Hubungkan wallet yang baru dipilih.')
}
const usdc='0x036CbD53842c5426634e7929541eC2318f3dCF7e'
const status=text=>el('status').textContent=text
function describe(e){
  const cause=e.error||e.info?.error||e
  const message=cause.data?.originalError?.message||cause.data?.message||cause.message||e.message
  return [cause.code,String(message).replace(/0x[0-9a-f]{100,}/gi,'[data]').slice(0,280)].filter(Boolean).join(' · ')
}
let signer,provider
async function network(){
  const chain=BigInt(await wallet.request({method:'eth_chainId'}))
  el('switchNetwork').hidden=chain===84532n
  if(chain!==84532n) throw Error('Jaringan aktif '+(chain===8453n?'Base Mainnet':'chain ID '+chain)+'. Klik Pindah ke Base Sepolia dan setujui di wallet.')
}
el('switchNetwork').onclick=()=>connect(true)
el('connect').onclick=()=>connect(false)
async function connect(switchChain){
  el('switchNetwork').hidden=true
  el('deploy').disabled=true
  el('connect').disabled=el('wallet').disabled=true
  el('account').textContent=''
  try{
    window.dispatchEvent(new Event('eip6963:requestProvider'))
    detect()
    wallet=options.get(el('wallet').value) || window.ethereum
    if(!wallet?.request) throw Error('Ekstensi belum tersedia di tab ini. Cek izin ekstensi untuk situs ini lalu muat ulang.')
    status('Menunggu persetujuan koneksi di ekstensi wallet…')
    await wallet.request({method:'eth_requestAccounts'})
    if(switchChain){
      status('Menunggu persetujuan pindah ke Base Sepolia…')
      try{
        await wallet.request({method:'wallet_switchEthereumChain',params:[{chainId:'0x14a34'}]})
      }catch(error){
        el('switchNetwork').hidden=false
        if(error.code!==4902 && error.data?.originalError?.code!==4902) throw error
        await wallet.request({method:'wallet_addEthereumChain',params:[{
          chainId:'0x14a34',chainName:'Base Sepolia',
          nativeCurrency:{name:'Ether',symbol:'ETH',decimals:18},
          rpcUrls:['https://sepolia.base.org'],blockExplorerUrls:['https://sepolia.basescan.org']
        }]})
        if(BigInt(await wallet.request({method:'eth_chainId'}))!==84532n)
          await wallet.request({method:'wallet_switchEthereumChain',params:[{chainId:'0x14a34'}]})
      }
    }
    await network()
    status('Memeriksa saldo ETH uji…')
    const ethers=await import('./ethers.js')
    const {BrowserProvider,formatEther}=ethers
    ContractFactory=ethers.ContractFactory
    Contract=ethers.Contract
    artifact=await (await fetch('/artifact.json')).json()
    provider=new BrowserProvider(wallet)
    signer=await provider.getSigner()
    if(artifact.verifier&&signer.address!==artifact.verifier)throw Error('Pilih wallet verifier '+artifact.verifier)
    const balance=await provider.getBalance(signer.address)
    el('account').textContent=signer.address+' · '+formatEther(balance)+' ETH uji'
    if(!balance) throw Error('Saldo ETH uji kosong.')
    el('deploy').disabled=false
    status('Periksa alamat di atas sebelum melanjutkan.')
  }catch(e){status(describe(e))}
  finally{el('connect').disabled=el('wallet').disabled=false}
}
el('deploy').onclick=async()=>{
  el('deploy').disabled=el('connect').disabled=el('wallet').disabled=true
  let broadcast=false
  let stage='Memeriksa jaringan'
  try{
    await network()
    stage='Simulasi gas Base Sepolia'
    status(stage+'…')
    const result=await fetch('/estimate/'+signer.address,{signal:AbortSignal.timeout(25000)})
    const {gas,error}=await result.json()
    if(!result.ok||!gas) throw Error(error||'RPC tidak merespons.')
    const factory=new ContractFactory(artifact.abi,artifact.bytecode,signer)
    const args=artifact.arbiter?[usdc,signer.address,signer.address,artifact.arbiter]:[signer.address,signer.address]
    const tx=await factory.getDeployTransaction(...args)
    stage='Memeriksa akun'
    await network()
    const [account]=await wallet.request({method:'eth_accounts'})
    if(account?.toLowerCase()!==signer.address.toLowerCase()) throw Error('Akun berubah. Hubungkan ulang.')
    stage='Permintaan ke wallet'
    status('Konfirmasi deployment Base Sepolia di wallet.')
    const hash=await wallet.request({method:'eth_sendTransaction',params:[{
      from:signer.address,data:tx.data,chainId:'0x14a34',gas,value:'0x0'
    }]})
    broadcast=true
    stage='Transaksi terkirim. Jangan kirim ulang. Periksa BaseScan'
    el('explorer').href='https://sepolia.basescan.org/tx/'+hash
    el('explorer').textContent='Lihat transaksi di BaseScan'
    status('Menunggu konfirmasi '+hash)
    const receipt=await provider.waitForTransaction(hash,1,120000)
    if(!receipt?.contractAddress||receipt.status!==1) throw Error('Periksa status transaksi.')
    const instance=new Contract(receipt.contractAddress,artifact.abi,provider)
    if(artifact.arbiter&&await instance.arbiter()!==artifact.arbiter)throw Error('Arbiter tidak cocok.')
    if(receipt.status!==1||await instance.token()!==usdc||await instance.verifier()!==signer.address||
       await instance.treasury()!==signer.address||await instance.FEE_BPS()!==200n) throw Error('Verifikasi kontrak gagal.')
    status('Kontrak terkonfirmasi dan parameter cocok.\n'+receipt.contractAddress)
  }catch(e){status(stage+' · '+describe(e));el('deploy').disabled=el('connect').disabled=el('wallet').disabled=broadcast}
}
