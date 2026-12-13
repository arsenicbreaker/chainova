"""GitHub operations restricted to the configured demo repository."""
import base64
from urllib.parse import quote

import httpx
from fastapi import HTTPException

from solve import ROOT

PATH = "worker/fixture/orders.py"


def require(ok, reason):
    if not ok:
        raise HTTPException(409, reason)


class GitHub:
    def __init__(self, repo, token, actor):
        self.repo, self.actor = repo, actor
        self.client = httpx.Client(base_url="https://api.github.com/",
                                   headers={"Authorization": "Bearer " + token}, timeout=20)

    def api(self, path, data=None, missing=False, **params):
        response = self.client.request("POST" if data else "GET", f"repos/{self.repo}/{path}",
                                       json=data, params=params)
        if missing and response.status_code == 404:
            return None
        if response.is_error:
            raise HTTPException(502, f"GitHub returned {response.status_code} on {path.split('/')[0]}")
        return response.json()

    def inspect(self, issue, branch):
        item = self.api(f"issues/{issue}")
        require(item["state"] == "open" and "pull_request" not in item, "Expected an open issue")
        sha = self.api("branches/" + quote(branch, safe=""))["commit"]["sha"]
        files = {}
        for name in ("orders.py", "test_orders.py"):
            info = self.api("contents/worker/fixture/" + name, ref=sha)
            content = base64.b64decode(info["content"]).decode().replace("\r\n", "\n")
            require(content == (ROOT / "fixture" / name).read_text(), "Unexpected demo files")
            files[name] = content
        return dict(baseSha=sha, issue=(item["title"] + "\n" + (item["body"] or ""))[:4000],
                    source=files["orders.py"])

    def publish(self, b, source):
        branch = "codex/chainova-" + b["runId"]
        base, sha = b["branch"], b["baseSha"]
        owner = self.repo.split("/")[0]
        user = self.client.get("user").raise_for_status().json()["login"]
        require(user == self.actor, "Unexpected publisher identity")
        ref = self.api("git/ref/heads/" + branch, missing=True)
        title = "Fix stable price ordering"
        if not ref:
            require(self.api("branches/" + quote(base, safe=""))["commit"]["sha"] == sha,
                    "Target branch moved")
            tree = self.api("git/trees", {"base_tree": self.api("git/commits/" + sha)["tree"]["sha"],
                "tree": [{"path": PATH, "mode": "100644", "type": "blob", "content": source}]})
            head = self.api("git/commits", {"message": title, "tree": tree["sha"], "parents": [sha]})["sha"]
            self.api("git/refs", {"ref": "refs/heads/" + branch, "sha": head})
        else:
            head = ref["object"]["sha"]
        commit = self.api("commits/" + head)
        require([p["sha"] for p in commit["parents"]] == [sha]
                and [f["filename"] for f in commit["files"]] == [PATH], "Unexpected branch changes")
        actual = self.api("contents/" + PATH, ref=head)
        require(base64.b64decode(actual["content"]).decode() == source, "Head differs from tested patch")
        existing = self.api("pulls", state="all", head=f"{owner}:{branch}", base=base)
        pr = existing[0] if existing else self.api("pulls", {
            "title": title, "head": branch, "base": base, "draft": True,
            "body": f"Refs #{b['number']}\n\nPreserves arrival order for equal prices. "
                    f"Regression tests in Docker: 2/4 before, 4/4 after.\n\nChainova run: {b['runId']}"})
        pr = self.api(f"pulls/{pr['number']}")
        require(pr["head"]["sha"] == head and pr["head"]["ref"] == branch
                and pr["head"]["repo"]["full_name"] == self.repo
                and pr["base"]["ref"] == base and pr["user"]["login"] == self.actor,
                "PR identity or commit mismatch")
        return dict(prUrl=pr["html_url"], headSha=head, submittedAt=pr["created_at"])
