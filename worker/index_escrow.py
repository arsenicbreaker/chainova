"""Build a public index exclusively from Base Sepolia contract logs."""
import json
import os
from pathlib import Path

import httpx

CONTRACT = "0x360199E70FC97331C6404E9074f1Ff67f1da887A"
FIRST = 72553613
TOPICS = {
    "0x9b11d8cdcb49080bc6a5c2d3f4c5f73732b72da6e724e25c7b92cbd364bf8855": "Funded",
    "0xa2f32e666157494cac7b795a43a2914dcb77efd9515b47db67dd15d332234f97": "Submitted",
    "0xd91e5930e6130cf263716ff07443de9260a05cb44c3bb0993dbe963ae0e09f2e": "Decision",
    "0x086f561142bc4bdbe9350bd28b5eb74b4b2a64b0c54d97c83bea294393d8beb8": "Released",
    "0x1535ab411323bb41ad642ccf14068bbd78818ed38dd9b4421c927cc6eeb07e2d": "Refunded",
}


def decode(log):
    topics = log["topics"]
    if log.get("removed") or log["address"].lower() != CONTRACT.lower() or topics[0] not in TOPICS:
        return None
    kind = TOPICS[topics[0]]
    data = log["data"][2:]
    first = int(data[:64], 16)
    row = dict(key=topics[1], block=int(log["blockNumber"], 16), index=int(log["logIndex"], 16),
               hash=log["transactionHash"], kind=kind)
    if kind == "Funded":
        row.update(poster="0x"+topics[2][-40:], agent="0x"+topics[3][-40:], amount=str(first))
    elif kind == "Released":
        row.update(net=str(first), fee=str(int(data[64:], 16)))
    elif kind == "Refunded":
        row.update(amount=str(first))
    elif kind == "Decision":
        row.update(kind="Verified" if int(data[64:], 16) else "Rejected", evidence="0x"+data[:64])
    else:
        row.update(revision="0x"+data)
    return row


def sync(path, rpc):
    if int(rpc("eth_chainId"),16) != 84532:
        raise ValueError("Unexpected chain")
    head = int(rpc("eth_blockNumber"),16)
    previous = json.loads(path.read_text()) if path.exists() else {"block":FIRST-1,"events":[]}
    if head < previous["block"]:
        return
    start = max(FIRST, previous["block"]-127)
    events = [r for r in previous["events"] if r["block"] < start]
    while start <= head:
        end = min(head,start+49999)
        logs = rpc("eth_getLogs",dict(address=CONTRACT,fromBlock=hex(start),toBlock=hex(end)))
        events.extend(row for log in logs if (row:=decode(log)))
        start=end+1
    events.sort(key=lambda r:(r["block"],r["index"]))
    tmp=path.with_suffix(".tmp")
    tmp.write_text(json.dumps(dict(block=head,events=events),separators=(",",":")))
    os.replace(tmp,path)


if __name__ == "__main__":
    with httpx.Client(timeout=20) as client:
        def request(method,*params):
            res=client.post("https://base-sepolia-rpc.publicnode.com",
                            json=dict(jsonrpc="2.0",id=1,method=method,params=params))
            return res.raise_for_status().json()["result"]
        sync(Path(__file__).resolve().parents[1]/"dist"/"escrow-history.json", request)
