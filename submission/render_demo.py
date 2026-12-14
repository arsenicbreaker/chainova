"""Render an English, silent demo from a saved native run, using FFmpeg and libass."""
import json
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
run = HERE.parent / "worker/evidence/cf6469448d024994aa78acaa0c4d08c6"
data = json.loads((run/"run.json").read_text())
proof = json.loads((run/"verification.json").read_text())
diff = (run/"patch-1.diff").read_text().splitlines()
ci = proof["ciHistory"][-1]
assert ci["sha"] == proof["review"]["mergeSha"]
lines = ["""[Script Info]
ScriptType: v4.00+
PlayResX: 1600
PlayResY: 900
WrapStyle: 2
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Segoe UI,36,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"""]
white, lilac, mint, pink, muted = 'FFFFFF','FECDBB','CCF697','BCA6FF','D5C9C4'


def stamp(t):
    return f'0:{int(t//60):02}:{t%60:05.2f}'


def text(start,end,x,y,content,size=36,color=white,font="Segoe UI",bold=0):
    style = r"{\pos(%s,%s)\fn%s\fs%s\b%s\c&H%s&\fad(180,100)}" % (x,y,font,size,bold,color)
    lines.append(f"Dialogue: 0,{stamp(start)},{stamp(end)},Default,,0,0,0,,{style}{content}")


def mono(a,b,y,value,color=white,size=35):
    text(a,b,115,y,value,size,color,"Consolas")


def scene(a,b,num,title,subtitle):
    text(a,b,110,165,title,69,white,"Segoe UI",1)
    text(a,b,114,265,subtitle,36,muted)
    text(a,b,1380,70,f"0{num} / 06",27,lilac,"Consolas")


text(0,78,108,48,"chainova.",53,lilac,"Segoe UI",1)
text(0,78,375,72,"MERGEPAY AGENT   /   CORTENSOR HACKATHON #5",26,muted,"Consolas")
mono(0,78,805,"LOCAL SIMULATION    /    LOG REPLAY    /    NO FUNDS LOCKED",muted,27)
scene(0,10,1,"Would you pay for this fix?","A maintainer wants orders sorted by price, with earlier orders first on ties.")
mono(0.6,10,400,"ISSUE #1     demo/orders",lilac)
mono(2,10,490,"Input        B ($20)     C ($10)     A ($20)")
mono(4,10,565,"Expected     C           B           A",mint)
mono(6,10,640,"Actual       C           A           B",pink)
scene(10,21,2,"Two tests expose the bug","The original function uses the order ID to break ties. That changes arrival order.")
mono(10.3,21,386,"$ python -B -m unittest -v test_orders",lilac)
for i,row in enumerate((run/"tests-0.txt").read_text().splitlines()[:4]):
    mono(11+i,21,465+i*60,row,pink if 'FAIL' in row else mint)
scene(21,37,3,"OpenMinion selects the tools","A native Python SDK session runs against a real model. Idle time is shortened.")
mono(21,37,375,f"SDK {data['sdk']}    /    {data['mode']}    /    session {data['session'][:12]}",lilac)
for i,e in enumerate(data["events"][1:]):
    mono(22+i*2.6,37,452+64*i,f"{e['seconds']:5.2f}s    {e['tool']:<16} {e['result']}",mint if i==3 else white,32)
mono(33,37,710,f"{data['llm_calls']} model calls    /    {data['attempts']} patch    /    {data['seconds']} seconds",muted,30)
scene(37,49,4,"One change in orders.py","Sorting only by price lets Python preserve the original order for equal prices.")
mono(37,49,390,diff[3])
mono(38.5,49,474,diff[4],pink,32)
mono(40.5,49,548,diff[5],mint,32)
mono(43,49,665,"Docker   /   unchanged tests   /   4 of 4 passed",mint)
scene(49,64,5,"Verify the merge, then decide","The local reviewer approves the patch. Docker retests the merged code.")
mono(49,64,380,"Head     "+proof["review"]["headSha"],muted)
mono(51,64,440,"Merge    "+proof["review"]["mergeSha"])
mono(53,64,500,"CI       "+ci["sha"],mint)
mono(55,64,585,f"{ci['workflow']}    /    {ci['result']}    /    4 tests",mint)
mono(58,64,673,f"{len(proof['verification']['checks'])} checks passed    /    Eligible for payout (simulation)",lilac)
scene(64,78,6,"What we learned","A session can end before the agent calls its first tool.")
failed=json.loads((run.parent/"39afd5ec259b40bc966df7ed309a258e/run.json").read_text())
mono(64,78,390,f"Run 39afd5ec    {failed['llm_calls']} model calls    0 tools    No patch",pink)
mono(66,78,470,"Run cf646944   11 model calls    4 tools    Tests passed",mint)
text(69,78,115,585,"SDK suggestion: show a structured reason when a run stops before tool use.",35)
text(71,78,115,667,"GitHub and payment are simulated. Git and Docker run locally.",33,muted)
(HERE/"demo.ass").write_text("\n".join(lines),encoding="utf8")
subprocess.run(["ffmpeg","-loglevel","error","-y","-f","lavfi","-i","color=c=0x191529:s=1600x900:r=15:d=78",
 "-vf","drawbox=x=0:y=0:w=14:h=900:c=0xAC95FF:t=fill,drawbox=x=110:y=130:w=1380:h=2:c=0x514364:t=fill,ass=demo.ass",
 "-vcodec","libx264","-threads","3","-crf","18","-pix_fmt","yuv420p","-movflags","+faststart","Chainova-demo.mp4"],cwd=HERE,check=True)
