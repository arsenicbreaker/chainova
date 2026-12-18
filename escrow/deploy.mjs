import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {compile} from './chain.mjs'
import {ContractFactory,Contract,JsonRpcProvider,getAddress,toQuantity} from 'ethers'

const v2=process.argv.includes('--v2')
const port=v2?8746:8745
const arbiter=v2?getAddress('0xe75440021554430f2554615FcFAc2f44C836B28d'):null
const verifier=v2?getAddress('0xfE72607c4E26C136df85215652b45406089ca21a'):null
const usdc='0x036CbD53842c5426634e7929541eC2318f3dCF7e'
const artifact=v2?compile('OpenBounty.sol').OpenBounty:compile().BaseSepoliaEscrow
const page=readFileSync(new URL('deploy.html',import.meta.url),'utf8')
const files={
  '/':['text/html',v2?page.replace('Deploy escrow testnet','Open Bounty V2 · Base Sepolia')
    .replace('<p id="hint"',`<p>Verifier dan penerima biaya 2% · ${verifier}</p><p>Arbiter permanen · ${arbiter}</p>
    <p>Sengketa 24 jam. Arbiter dapat mengganti pemenang atau membatalkan. Tanpa keputusan selama 7 hari, dana bisa dikembalikan. V1 tetap terpisah.</p><p id="hint"`):page],
  '/wallet.js':['text/javascript',readFileSync(new URL('wallet.mjs',import.meta.url))],
  '/ethers.js':['text/javascript',readFileSync(new URL('node_modules/ethers/dist/ethers.min.js',import.meta.url))],
  '/artifact.json':['application/json',JSON.stringify({arbiter,verifier,abi:artifact.abi,bytecode:'0x'+artifact.evm.bytecode.object})]
}
const rpc=new JsonRpcProvider('https://base-sepolia-rpc.publicnode.com',84532,{batchMaxCount:1})
const factory=new ContractFactory(artifact.abi,artifact.evm.bytecode.object)
createServer(async(req,res)=>{
  if(req.headers.host!=='127.0.0.1:'+port||req.method!=='GET'){
    res.writeHead(404);res.end();return
  }
  if(/^\/estimate\/0x[0-9a-fA-F]{40}$/.test(req.url)){
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Type','application/json')
    try{
      const from=getAddress(req.url.slice(10))
      const token=new Contract('0x036CbD53842c5426634e7929541eC2318f3dCF7e',['function decimals() view returns(uint8)'],rpc)
      if((await rpc.getNetwork()).chainId!==84532n||await token.decimals()!==6n) throw Error('Jaringan atau token tidak cocok.')
      if(v2&&from!==verifier)throw Error('Pilih akun verifier V2.')
      const tx=await factory.getDeployTransaction(...(v2?[usdc,from,from,arbiter]:[from,from]))
      const gas=await rpc.estimateGas({...tx,from})
      res.end(JSON.stringify({gas:toQuantity(gas*120n/100n)}))
    }catch(e){
      res.statusCode=502
      res.end(JSON.stringify({error:(e.error?.message||e.shortMessage||e.message).slice(0,200)}))
    }
    return
  }
  if(!Object.hasOwn(files,req.url)){res.writeHead(404);res.end();return}
  const [type,data]=files[req.url]
  res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store',
    'Content-Security-Policy':"default-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"})
  res.end(data)
}).listen(port,'127.0.0.1',()=>console.log('Base Sepolia deployment · http://127.0.0.1:'+port+'/'))
