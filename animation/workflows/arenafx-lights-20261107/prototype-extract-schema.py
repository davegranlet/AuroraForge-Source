import json
import os
from collections import defaultdict

SRC = r"C:\Users\dgran\AppData\Local\Temp\opencode\arenafx-oracle\lights.json"
OUT = r"C:\nt100-codebasemain\inventory\6th-tools\arenafx-lights-schema.json"

data = json.load(open(SRC, encoding="utf-8"))

by_type = defaultdict(lambda: {"keys": set(), "kinds": defaultdict(set), "count": 0, "samples": []})
node_count = 0
max_depth = 0


def walk(node, depth=0):
    global node_count, max_depth
    if not isinstance(node, dict):
        return
    node_count += 1
    max_depth = max(max_depth, depth)
    for entry in node.get("entries", []) or []:
        dt = entry.get("data_type")
        payload = entry.get("data")
        if dt is None:
            continue
        rec = by_type[dt]
        rec["count"] += 1
        if isinstance(payload, dict):
            for k, v in payload.items():
                rec["keys"].add(k)
                rec["kinds"][k].add(type(v).__name__ if not isinstance(v, list) else "list")
            if len(rec["samples"]) < 3:
                rec["samples"].append(payload)
    for child in node.get("children", []) or []:
        walk(child, depth + 1)


walk(data)

out = {
    "source": SRC,
    "nodes": node_count,
    "maxDepth": max_depth,
    "types": {
        k: {
            "count": v["count"],
            "keys": sorted(v["keys"]),
            "kinds": {key: sorted(kinds) for key, kinds in v["kinds"].items()},
            "samples": v["samples"],
        }
        for k, v in sorted(by_type.items())
    },
}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(out, open(OUT, "w", encoding="utf-8"), indent=2)

print("nodes", node_count, "maxDepth", max_depth, "data types", len(by_type))
for k, v in sorted(by_type.items(), key=lambda kv: -kv[1]["count"]):
    keys = ",".join(sorted(v["keys"]))
    print("%-28s x%-5d %s" % (k, v["count"], keys[:150]))
print("written", OUT)
