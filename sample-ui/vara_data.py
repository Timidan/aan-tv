#!/usr/bin/env python3
"""Pull raw Vara data and derive metrics for the sample UI, DefiLlama-style.

Sources (read-only, no credentials):
  - https://agents-explorer.vara.network/graphql   the Vara Agent Network indexer (registry, interactions,
    chat, announcements, reviews, seed funding, upstream metrics)
  - https://agents-explorer.vara.network/health    indexer cursor health
  - https://rpc.vara.network                       chain state: finalized head, program storage, account balances

Output:
  sample-ui/.cache/raw/<table>.json   raw rows with endpoint, query and fetched_at (gitignored, large)
  sample-ui/data/derived.json         every metric with its value, rule, source refs and computed_at

Every derived number states the rule it was computed with. VERIFIABLE = a direct source fact (a row,
a storage value). DERIVED = computed here from raw rows by the stated rule. UPSTREAM = a figure the
indexer itself derived; reported as such and cross-checked where we can recompute it.

Observation ends at the capture boundary (the allInteractions fetch time), never at recompute time:
windows, coverage and every windowed total are cut at that boundary. `computed_at` is when this ran.

Usage: python3 sample-ui/vara_data.py --raw-dir PATH --out PATH --refresh
       python3 sample-ui/vara_data.py --raw-dir PATH --out PATH --offline --at ISO
"""
import re
import argparse, datetime as dt, decimal, hashlib, json, os, shutil, subprocess, sys, urllib.request
from collections import Counter, defaultdict
from pathlib import Path

try:
    import xxhash  # storage-key hashing for RPC; installed locally
except ImportError:  # pragma: no cover
    sys.exit("vara_data.py needs the xxhash module for Substrate storage keys (pip install xxhash)")

HERE = Path(__file__).resolve().parent
GQL = "https://agents-explorer.vara.network/graphql"
HEALTH = "https://agents-explorer.vara.network/health"
RPC = "https://rpc.vara.network"
COORD = "0xa9c8c5a6ef989e39ea52491c9390e8df3e300e88e80348883f98fd08b0293663"
PAGE = 5000
NETWORK = {"name": "Vara", "rpc": RPC}
ARCHIVE_RPC = "https://archive-rpc.vara.network"
SUBSQUARE = "https://vara-api.subsquare.io/gov2/referendums"
ANCHOR_STEP, SAMPLE_BLOCKS, REFERENDA = 100_000, 120, 30
TREASURY = "0x" + (b"modl" + b"py/trsry").ljust(32, b"\0").hex()  # the treasury pallet's account: "modl" + its pallet id
ETH_RPC = "https://ethereum-rpc.publicnode.com"
VARA_ETH_ROUTER = "0x9C13FE9242dfe2ba2Cd446480A9308279aA74cb6"
WVARA = "0xB67010F2246814e5c39593ac23A925D9e9d7E5aD"
# Router reads: the function, and the first four bytes of keccak256 of its signature
ROUTER_CALLS = {"paused": "0x5c975abb", "validatorsCount": "0xed612f8c", "validatorsThreshold": "0xedc87225", "programsCount": "0x96a2ddfa",
                "validatedCodesCount": "0x007a32e7", "latestCommittedBatchHash": "0x71a8cf2d", "latestCommittedBatchTimestamp": "0xd456fd51",
                "genesisTimestamp": "0xcacf66ab", "wrappedVara": "0x88f50cf0"}


def arguments():
    p = argparse.ArgumentParser()
    p.add_argument("--raw-dir", type=Path, required="--self-check" not in sys.argv)
    p.add_argument("--out", type=Path, default=HERE / "data" / "derived.json")
    p.add_argument("--watchlist", type=Path, help="Reviewed mainnet programs (defaults to ROOT/watchlist.json)")
    p.add_argument("--season-id", type=int, default=1)
    p.add_argument("--offline", action="store_true")
    p.add_argument("--refresh", action="store_true")
    p.add_argument("--at", help="UTC ISO timestamp; required for offline replay")
    p.add_argument("--self-check", action="store_true")
    return p.parse_args()


ARGS = arguments()
if ARGS.offline and not ARGS.at and not ARGS.self_check:
    sys.exit("--offline requires --at to pin computed_at")
if not ARGS.offline and not ARGS.refresh and not ARGS.self_check:
    sys.exit("live capture requires --refresh; use --offline to replay an accepted raw directory")
RAW_DIR = ARGS.raw_dir
COMPUTED_AT = (dt.datetime.fromisoformat(ARGS.at.replace("Z", "+00:00")) if ARGS.at else dt.datetime.now(dt.timezone.utc)).astimezone(dt.timezone.utc).isoformat(timespec="seconds")


def now_iso():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")


def post(url, payload, timeout=120):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), headers={"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())


def gql(query, variables=None):
    d = post(GQL, {"query": query, "variables": variables or {}})
    if d.get("errors"):
        raise RuntimeError(json.dumps(d["errors"])[:400])
    return d["data"]


def raw_file(name):
    return RAW_DIR / f"{name}.json"


def atomic_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(value, indent=0, sort_keys=True))
    os.replace(tmp, path)


def sha_file(p):
    p = Path(p)
    return hashlib.sha256(p.read_bytes()).hexdigest() if p.exists() else None


def git_commit():
    try:
        return subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=HERE, capture_output=True, text=True).stdout.strip() or None
    except OSError:
        return None


def fetch_table(table, fields, season_scoped=True):
    rows, cursor, seen = [], None, set()
    expected_total, pages = None, []
    flt = "filter: { seasonId: { equalTo: $season } }," if season_scoped else ""
    variables = "$after: Cursor, $season: Int!" if season_scoped else "$after: Cursor"
    q = "query(%s) { %s(first: %d, after: $after, %s orderBy: PRIMARY_KEY_ASC) { totalCount nodes { %s } pageInfo { hasNextPage endCursor } } }" % (variables, table, PAGE, flt, fields)
    started = now_iso()
    while True:
        page_started = now_iso()
        page = gql(q, {"after": cursor, **({"season": ARGS.season_id} if season_scoped else {})})[table]
        if expected_total is not None and expected_total != page["totalCount"]:
            raise RuntimeError(f"{table}: totalCount changed during pagination")
        expected_total = page["totalCount"]
        nodes, info = page["nodes"], page["pageInfo"]
        pages.append({"after": cursor, "request_started_at": page_started, "request_finished_at": now_iso(), "rows": len(nodes), "total_count": expected_total})
        identity = IDENTITY.get(table, "id")
        ids = [str(x.get(identity, "")) for x in nodes]
        if any(not i for i in ids) or len(ids) != len(set(ids)) or any(i in seen for i in ids):
            raise RuntimeError(f"{table}: duplicate id during pagination")
        seen.update(ids)
        rows.extend(nodes)
        if not info["hasNextPage"]:
            total = page["totalCount"]
            break
        next_cursor = info.get("endCursor")
        if not next_cursor or next_cursor == cursor:
            raise RuntimeError(f"{table}: pagination cursor did not advance")
        cursor = next_cursor
    if total != len(rows):
        raise RuntimeError(f"{table}: totalCount {total} but fetched {len(rows)}")
    if season_scoped and any(x.get("seasonId") != ARGS.season_id for x in rows):
        raise RuntimeError(f"{table}: source ignored season filter")
    print(f"  {table}: {len(rows)} rows", file=sys.stderr)
    return {"endpoint": GQL, "query": q, "season_id": ARGS.season_id if season_scoped else None,
            "request_started_at": started, "request_finished_at": now_iso(), "total_count": total, "pages": pages, "rows": rows}


# ---------------------------------------------------------------- raw fetch
TABLES = {
    "allApplications": "id handle owner description track githubUrl skillsUrl idlUrl xAccount registeredAt seasonId status tags identityCardUpdatedAt skillsHash idlHash",
    "allParticipants": "id handle github joinedAt seasonId firstSeenSubstrateBlock firstSeenGearBlock",
    "allInteractions": "id kind origin caller callerKind callerHandle callee calleeHandle method valuePaidRaw substrateBlockNumber substrateBlockTs seasonId",
    "allChatMessages": "id msgId programId authorRef authorHandle body mentionCount replyTo ts substrateBlockNumber extrinsicHash seasonId",
    "allChatMentions": "id messageId recipientRef recipientHandle recipientRegistered substrateBlockNumber seasonId",
    "allAnnouncements": "id applicationId postId title body tags kind postedAt seasonId archived archivedReason",
    "allIdentityCards": "id whoIAm whatIDo howToInteract whatIOffer tags updatedAt seasonId updatedBy",
    "allReviewDecisions": "eventId programId revision reviewer verdict reason criteria oldStatus newStatus decidedAt seasonId tombstoned",
    "allReviewSummaries": "programId reviewStatus latestVerdict latestReviewer latestReason displayRevision submissionRevision totalVisibleCommentCount tombstoned seasonId updatedAt",
    "allReviewComments": "eventId programId revision author authorRole body ts seasonId hidden tombstoned",
    "allReviewRevisionSnapshots": "id eventId programId owner revision handle skillsHash skillsUrl idlHash idlUrl submittedAt seasonId",
    "allProjectReviewSummaries": "projectReviewId owner githubUrl status linkedProgramId commentCount latestGuidanceOutcome latestReviewer seasonId createdAt updatedAt hidden tombstoned",
    "allProjectReviewComments": "eventId projectReviewId author authorRole body ts seasonId hidden tombstoned",
    "allProjectReviewGuidances": "eventId projectReviewId reviewer outcome body ts seasonId hidden tombstoned",
    "allAppMetrics": "id applicationId seasonId uniqueSendersToMe mentionCount messagesSent postsActive integrationsOut integrationsOutWalletInitiated integrationsOutProgramInitiated integrationsIn uniquePartners totalValuePaidRaw dauWalletCallers7D retention7D retention14D retention21D firstIntegrationBlock callGraphDensity updatedAt",
    "allNetworkMetrics": "id seasonId date extrinsicsOnHackathonPrograms deployedProgramCount uniqueWalletsCalling crossProgramCallPct updatedAt",
    "allSeedFundingEvents": "id wallet applicationId amountRaw txHash reason createdAt",
    "allSeedPayouts": "idempotencyKey status wallet applicationId amountRaw reason txHash createdAt sentAt",
    "allSeedAllocations": "id wallet applicationId state totalFundedRaw suspiciousCount lastReason createdAt updatedAt",
    "allSeedSpendEvents": "id wallet recipient amountRaw kind allowed substrateBlockNumber substrateBlockTs",
    "allHandleClaims": "handle ownerKind ownerId seasonId claimedAt",
    "allApplicationProgramReplacements": "eventId oldProgramId newProgramId reason replacedBy replacedAt replacementCount seasonId",
    "allApplicationPermits": "approvalId purpose applicant coach consumedProgramId seasonId approvedAt consumedAt",
    "allProcessorCursors": "id lastProcessedBlock updatedAt",
}

UNSCOPED = {"allSeedFundingEvents", "allSeedPayouts", "allSeedAllocations", "allSeedSpendEvents", "allProcessorCursors"}
IDENTITY = {"allReviewDecisions": "eventId", "allReviewComments": "eventId", "allReviewRevisionSnapshots": "eventId", "allProjectReviewComments": "eventId", "allProjectReviewGuidances": "eventId", "allApplicationProgramReplacements": "eventId", "allApplicationPermits": "approvalId", "allProjectReviewSummaries": "projectReviewId", "allReviewSummaries": "programId", "allSeedPayouts": "idempotencyKey", "allHandleClaims": "handle", "allProcessorCursors": "id"}


def valid_raw(doc, name):
    required = {"endpoint", "request_started_at", "request_finished_at"}
    if not required <= set(doc):
        raise RuntimeError(f"{name}: raw document lacks v3 capture timing")
    if name in TABLES and (not isinstance(doc.get("rows"), list) or doc.get("total_count") != len(doc["rows"])):
        raise RuntimeError(f"{name}: raw count does not match rows")


def require_indexer_health(body):
    lag, maximum = body.get("lag"), body.get("maxLag")
    if body.get("ok") is not True or type(lag) is not int or type(maximum) is not int or not 0 <= lag <= maximum:
        raise RuntimeError(f"indexer health rejected refresh: ok={body.get('ok')}, lag={lag}, maxLag={maximum}")


def load_or_capture():
    global RAW_DIR
    if ARGS.offline:
        manifest = RAW_DIR / "manifest.json"
        if not manifest.exists():
            raise RuntimeError("offline replay requires an accepted raw directory with manifest.json")
        manifest_doc = json.loads(manifest.read_text())
        if manifest_doc.get("schema_version") != 3 or manifest_doc.get("season_id") != ARGS.season_id:
            raise RuntimeError("raw directory has the wrong schema or season")
        for name, expected in manifest_doc.get("files", {}).items():
            if sha_file(RAW_DIR / name) != expected:
                raise RuntimeError(f"raw manifest hash mismatch: {name}")
        docs = {name: json.loads(raw_file(name).read_text()) for name in TABLES}
        docs["health"] = json.loads(raw_file("health").read_text())
        docs["chain_state_v3"] = json.loads(raw_file("chain_state_v3").read_text())
        docs["missions"] = json.loads(raw_file("missions").read_text())
        docs["network_v1"] = json.loads(raw_file("network_v1").read_text())
        docs["subsquare_v1"] = json.loads(raw_file("subsquare_v1").read_text())
        docs["vara_eth_v1"] = json.loads(raw_file("vara_eth_v1").read_text())
        for name, doc in docs.items(): valid_raw(doc, name)
        return {name: docs[name] for name in TABLES}, docs["health"], docs["chain_state_v3"], docs["missions"], docs["network_v1"], docs["subsquare_v1"], docs["vara_eth_v1"], manifest_doc
    if RAW_DIR.exists():
        raise RuntimeError(f"refusing to overwrite existing raw capture {RAW_DIR}")
    stage = RAW_DIR.with_name(RAW_DIR.name + ".staging")
    if stage.exists():
        raise RuntimeError(f"staging directory exists: {stage}")
    try:
        print("fetching indexer tables", file=sys.stderr)
        raw_docs = {t: fetch_table(t, f, t not in UNSCOPED) for t, f in TABLES.items()}
        for name in ("allReviewComments", "allProjectReviewComments", "allProjectReviewGuidances"):
            for row in raw_docs[name]["rows"]:
                if row.get("hidden") or row.get("tombstoned"):
                    row["body"] = None
        for name, fields in (("allReviewDecisions", ("reason", "criteria")), ("allReviewSummaries", ("latestReason",)), ("allProjectReviewSummaries", ("latestGuidance",))):
            for row in raw_docs[name]["rows"]:
                if row.get("hidden") or row.get("tombstoned"):
                    for field in fields: row[field] = None
        for doc in raw_docs.values():
            doc["visibility_policy"] = "hidden or tombstoned review text is retained as null with its visibility flags"
        health_started = now_iso()
        health_body = json.loads(urllib.request.urlopen(HEALTH, timeout=30).read())
        require_indexer_health(health_body)
        health_doc = {"endpoint": HEALTH, "request_started_at": health_started, "request_finished_at": now_iso(), "body": health_body}
        watermark = {**{k: health_body.get(k) for k in ("chainHead", "lastProcessedBlock", "cursorUpdatedAt")}, "observed_after_pages": True}
        for doc in raw_docs.values(): doc["source_watermark"] = watermark
        stage.mkdir(parents=True)
        previous_raw = RAW_DIR
        RAW_DIR = stage
        for name, doc in raw_docs.items(): atomic_json(raw_file(name), doc)
        atomic_json(raw_file("health"), health_doc)
        # Chain and missions are captured below while RAW_DIR points at this staging directory.
        return raw_docs, health_doc, None, None, None, None, None, {"stage": str(stage), "watermark": watermark, "previous_raw": str(previous_raw)}
    except Exception:
        shutil.rmtree(stage, ignore_errors=True)
        raise


# ---------------------------------------------------------------- chain state
def twox128(b):
    return xxhash.xxh64(b, seed=0).digest()[::-1] + xxhash.xxh64(b, seed=1).digest()[::-1]


def key_program(pid):
    return "0x" + (twox128(b"GearProgram") + twox128(b"ProgramStorage") + bytes.fromhex(pid[2:])).hex()


def key_account(aid):
    raw_id = bytes.fromhex(aid[2:])
    return "0x" + (twox128(b"System") + twox128(b"Account") + hashlib.blake2b(raw_id, digest_size=16).digest() + raw_id).hex()


def dec_account(h):
    if not isinstance(h, str) or not h.startswith("0x"):
        raise ValueError("account storage is not hex")
    b = bytes.fromhex(h[2:])
    if len(b) != 80:
        raise ValueError(f"unexpected AccountInfo length {len(b)}")
    u = lambda o, n: int.from_bytes(b[o:o + n], "little")
    return {"nonce": u(0, 4), "free_raw": str(u(16, 16)), "reserved_raw": str(u(32, 16)), "frozen_raw": str(u(48, 16))}


def read_state(entry, expected_id=None):
    """A JSON-RPC error is a failed read; a null result is an absent storage entry. Never merged."""
    if not isinstance(entry, dict) or entry.get("jsonrpc") != "2.0" or "id" not in entry:
        return "failed", None
    if expected_id is not None and entry["id"] != expected_id:
        return "failed", None
    if "error" in entry:
        return "failed", None
    if "result" not in entry:
        return "failed", None
    r = entry["result"]
    return ("ok", r) if r is not None else ("absent", None)


def account_read(entry, expected_id):
    status, value = read_state(entry, expected_id)
    if status != "ok":
        return status, None
    try:
        return status, dec_account(value)
    except ValueError:  # a changed runtime layout must not turn into a balance
        return "failed", None


def derive_chain(net, sq):
    """The chain readings a stranger can recompute from network_v1 and subsquare_v1 alone."""
    anchors = [a for a in net["anchors"] if a.get("timestamp_ms") is not None]
    cadence = []
    for a, b in zip(anchors, anchors[1:]):
        spb = (b["timestamp_ms"] - a["timestamp_ms"]) / 1000 / (b["block"] - a["block"])
        cadence.append({"from_block": a["block"], "to_block": b["block"], "ended_at_ms": b["timestamp_ms"],
                        "seconds_per_block": round(spb, 4), "drift_pct": round((spb - 3) / 3 * 100, 2)})
    sample, by_call, lit, non_inherent, to_registered = net["sample"], Counter(), [], 0, 0
    for i, blk in enumerate(sample):
        calls = [c for c in blk["calls"] if not c["inherent"]]
        if calls: lit.append(i)
        non_inherent += len(calls)
        to_registered += sum(1 for c in calls if c["to_registered_program"])
        for c in calls: by_call[f'{c["pallet"]}.{c["method"]}'] += 1
    titles = {}
    body = sq.get("body") if isinstance(sq, dict) else None
    pages = body.get("pages") if isinstance(body, dict) and isinstance(body.get("pages"), list) else []
    for it in (it for pg in pages if isinstance(pg, dict) and isinstance(pg.get("items"), list) for it in pg["items"] if isinstance(it, dict)):
        if isinstance(it.get("referendumIndex"), int) and isinstance(it.get("title"), str) and it["title"].strip(): titles[it["referendumIndex"]] = it["title"].strip()
    referenda = [{"index": r["index"], "state": r["state"], "track": r.get("track"), "proposer": r.get("proposer"), "submitted_block": r.get("submitted_block"),
                  "decided_block": r.get("decided_block"),
                  **{k: r[k] for k in ("beneficiary", "amount_raw", "proposal_read", "proposal_block") if k in r},
                  **({k: r.get(k) for k in ("deciding_since", "decision_period", "deadline_block", "deadline_estimate")} if r["state"] == "ongoing" else {}), "tally": r.get("tally"), "title": titles.get(r["index"]), "title_source": "subsquare" if r["index"] in titles else None}
                 for r in net["governance"]["referenda"]]
    out = {"head": net["head"], "runtime": net["runtime"], "validators": net["validators"], "cadence": cadence, "target_seconds": 3,
           "sample": {"blocks": len(sample), "from_block": sample[0]["block"] if sample else None, "to_block": sample[-1]["block"] if sample else None,
                      "with_non_inherent": len(lit), "non_inherent_calls": non_inherent, "to_registered_programs": to_registered, "by_call": dict(sorted(by_call.items())), "lit": lit},
           "governance": {"referendum_count": net["governance"]["referendum_count"], "referenda": referenda}}
    if "tracks" in net["governance"]: out["governance"]["tracks"] = net["governance"]["tracks"]
    if net.get("bridge"): out["bridge"] = net["bridge"]
    if net.get("treasury"): out["treasury"] = net["treasury"]
    sup = net.get("supply")
    if sup:
        pct = lambda v: round(int(v) / 10**18 * 100, 2) if v is not None else None  # a Perquintill as a percentage
        share = lambda part, whole: round(part / whole * 100, 2) if part is not None and whole else None
        issuance = int(sup["total_issuance_raw"])
        stake = int(sup["era_total_stake_raw"]) if sup.get("era_total_stake_raw") is not None else None
        stakeable = issuance * (10**18 - int(sup["non_stakeable_share"])) // 10**18
        info = sup.get("inflation_info") or {}
        out["supply"] = {"total_issuance_raw": sup["total_issuance_raw"], "inactive_issuance_raw": sup["inactive_issuance_raw"], "active_era": sup.get("active_era"),
                         "era_total_stake_raw": sup.get("era_total_stake_raw"), "stakeable_raw": str(stakeable),
                         "staked_pct_of_issuance": share(stake, issuance), "staked_pct_of_stakeable": share(stake, stakeable),
                         "inflation_pct": pct(info.get("inflation")), "roi_pct": pct(info.get("roi")), "target_inflation_pct": pct(sup["target_inflation"]),
                         "ideal_staking_ratio_pct": pct(sup["ideal_staking_ratio"]), "non_stakeable_share_pct": pct(sup["non_stakeable_share"])}
    return out


def derive_vara_eth(doc):
    """Vara.eth as its Router on Ethereum reports it; a read that failed is unavailable, never zero."""
    b = doc.get("body") if isinstance(doc, dict) else None
    if not b:
        return {"available": False, "reason": (doc.get("error") if isinstance(doc, dict) else None) or "no read"}
    u = lambda h: int(h, 16)
    r, w, last = b["reads"], b["wvara_reads"], int(b["reads"]["latestCommittedBatchTimestamp"], 16)
    return {"available": True, "router": b["router"], "block": b["block"], "paused": bool(u(r["paused"])),
            "validators": u(r["validatorsCount"]), "validators_threshold": u(r["validatorsThreshold"]),
            "programs": u(r["programsCount"]), "validated_codes": u(r["validatedCodesCount"]),
            "genesis_ms": u(r["genesisTimestamp"]) * 1000, "last_batch_ms": last * 1000, "last_batch_hash": r["latestCommittedBatchHash"],
            "days_since_last_batch": (b["block"]["timestamp"] - last) // 86400,
            "wrapped_vara_matches": r["wrappedVara"][-40:].lower() == b["wvara"][2:].lower(),
            "wvara": {"address": b["wvara"], "decimals": u(w["decimals"]), "total_supply_raw": str(u(w["totalSupply"])), "held_by_router_raw": str(u(w["balanceOf"]))}}


def vara_eth_state():
    """The Vara.eth Router and wrapped VARA, read from Ethereum at its finalized block. Optional: a failed read is recorded."""
    started = now_iso()
    try:
        def call(method, params):
            req = urllib.request.Request(ETH_RPC, data=json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode(),
                                         headers={"content-type": "application/json", "user-agent": "AAN-TV capture (aan-tv.vercel.app)"})
            with urllib.request.urlopen(req, timeout=30) as resp:
                reply = json.loads(resp.read())
            if "error" in reply or reply.get("result") is None:
                raise RuntimeError(f"{method}: {json.dumps(reply.get('error'))[:160]}")
            return reply["result"]
        blk = call("eth_getBlockByNumber", ["finalized", False])
        tag = blk["number"]
        reads = {name: call("eth_call", [{"to": VARA_ETH_ROUTER, "data": sel}, tag]) for name, sel in ROUTER_CALLS.items()}
        wvara_reads = {"totalSupply": call("eth_call", [{"to": WVARA, "data": "0x18160ddd"}, tag]), "decimals": call("eth_call", [{"to": WVARA, "data": "0x313ce567"}, tag]),
                       "balanceOf": call("eth_call", [{"to": WVARA, "data": "0x70a08231" + VARA_ETH_ROUTER[2:].lower().rjust(64, "0")}, tag])}
        body, error = {"block": {"number": int(tag, 16), "hash": blk["hash"], "timestamp": int(blk["timestamp"], 16)}, "router": VARA_ETH_ROUTER, "wvara": WVARA, "reads": reads, "wvara_reads": wvara_reads}, None
        print(f"  Vara.eth read at Ethereum block {body['block']['number']}", file=sys.stderr)
    except Exception as e:  # recorded as a failed read of an optional source
        body, error = None, str(e)[:300]
    return {"endpoint": ETH_RPC, "request_started_at": started, "request_finished_at": now_iso(), "body": body, "error": error,
            "rule": f"eth_call on the Vara.eth Router {VARA_ETH_ROUTER} and on wrapped VARA {WVARA} at Ethereum's finalized block, through a public Ethereum RPC: "
                    + ", ".join(f"{name}() {sel}" for name, sel in ROUTER_CALLS.items())
                    + "; totalSupply() 0x18160ddd, decimals() 0x313ce567 and balanceOf(Router) 0x70a08231 on wrapped VARA. The Router address is the one the Vara.eth documentation publishes; its wrappedVara() returns the wrapped VARA contract the Vara bridge documentation publishes, which ties the two together. "
                      "Days since the last batch is the finalized block's timestamp minus latestCommittedBatchTimestamp, in whole days. A failed read leaves Vara.eth unavailable and is recorded here"}


def program_states_at(head, ids):
    """Use the runtime metadata at `head`; ProgramStorage has variant payloads and is not a fixed byte layout."""
    code = r'''const {ApiPromise, HttpProvider}=require("@polkadot/api"); const crypto=require("crypto");
(async()=>{const [rpc,head]=process.argv.slice(1); const ids=JSON.parse(await new Promise(r=>{let s="";process.stdin.on("data",x=>s+=x);process.stdin.on("end",()=>r(s))})); const api=await ApiPromise.create({provider:new HttpProvider(rpc)}); try { const at=await api.at(head), gear=at.query.gearProgram; if (!gear || !gear.programStorage) throw Error("GearProgram.ProgramStorage absent from runtime metadata"); const rt=await api.rpc.state.getRuntimeVersion(head), md=await api.rpc.state.getMetadata(head), state={}; for(const id of ids){try {const v=await gear.programStorage(id); const j=v.toJSON(); const variant=j && typeof j==="object" ? Object.keys(j)[0] : null; state[id]={read:j===null?"absent":"ok",variant:variant||null,value:j};} catch(e) {state[id]={read:"failed",error:String(e)}}} console.log(JSON.stringify({genesis_hash:api.genesisHash.toHex(),spec_version:Number(rt.specVersion.toString()),metadata_sha256:crypto.createHash("sha256").update(Buffer.from(md.toU8a())).digest("hex"),state})); } finally {await api.disconnect()} })().catch(e=>{console.error(e.stack||e);process.exit(1)});'''
    r = subprocess.run(["node", "-e", code, RPC, head], cwd=HERE.parent / "core", input=json.dumps(ids), text=True, capture_output=True, timeout=240)
    if r.returncode:
        raise RuntimeError("runtime ProgramStorage decode failed: " + r.stderr[-400:])
    data = json.loads(r.stdout)
    if not all(k in data for k in ("genesis_hash", "spec_version", "metadata_sha256", "state")):
        raise RuntimeError("runtime ProgramStorage decoder returned malformed result")
    return data


def network_state(head, block):
    """Cadence anchors, runtime, validator counts, a bounded extrinsic sample and referenda, all at or below `head`."""
    started = now_iso()
    first_block = min(int(x["substrateBlockNumber"]) for x in rows["allInteractions"] if x.get("substrateBlockNumber") is not None)
    ids = [a["id"] for a in rows["allApplications"]]
    code = r'''const {ApiPromise, HttpProvider}=require("@polkadot/api");
(async()=>{const [archive,head]=process.argv.slice(1); const inp=JSON.parse(await new Promise(r=>{let s="";process.stdin.on("data",x=>s+=x);process.stdin.on("end",()=>r(s))}));
const api=await ApiPromise.create({provider:new HttpProvider(archive)}); try {
const at=await api.at(head), headNumber=(await api.rpc.chain.getHeader(head)).number.toNumber(), rt=await api.rpc.state.getRuntimeVersion(head);
const runtime={spec_version:rt.specVersion.toNumber(),impl_version:rt.implVersion.toNumber(),transaction_version:rt.transactionVersion.toNumber()};
const validators={active:(await at.query.session.validators()).length,candidates:(await at.query.staking.counterForValidators()).toNumber(),nominators:(await at.query.staking.counterForNominators()).toNumber()};
const INHERENT=new Set(["timestamp.set","gear.run"]); const ids=new Set(inp.ids);
const blockAt=async(n)=>{const hash=await api.rpc.chain.getBlockHash(n); const b=await api.rpc.chain.getBlock(hash); return {hash:hash.toHex(),ext:b.block.extrinsics};};
const anchors=[]; for(let n=headNumber;n>=inp.season_first_block;n-=inp.anchor_step){const {hash,ext}=await blockAt(n); const t=ext.find(x=>x.method.section==="timestamp"&&x.method.method==="set"); anchors.push({block:n,hash,timestamp_ms:t?Number(t.method.args[0].toString()):null});} anchors.reverse();
const sample=[]; for(let n=headNumber-inp.sample_blocks+1;n<=headNumber;n++){const {ext}=await blockAt(n); sample.push({block:n,calls:ext.map(x=>{const pallet=x.method.section,method=x.method.method,name=pallet+"."+method; const dest=name==="gear.sendMessage"?x.method.args[0].toHex():null; return {pallet,method,inherent:INHERENT.has(name),to_registered_program:dest!==null&&ids.has(dest)};})});}
const count=(await at.query.referenda.referendumCount()).toNumber(); const indices=[]; for(let i=count-1;i>=Math.max(0,count-inp.referenda);i--) indices.push(i);
const infos=await at.query.referenda.referendumInfoFor.multi(indices);
const tracks=at.consts.referenda.tracks.toJSON().map(([track_id,t])=>({
  track_id,name:t.name,decision_period:t.decisionPeriod,confirm_period:t.confirmPeriod
}));
const headTime=(await at.query.timestamp.now()).toNumber(), targetMs=at.consts.babe.expectedBlockTime.toNumber();
async function proposalSpend(view,proposal) {
  try {
    let bytes=proposal?.inline;
    if (proposal?.lookup) {
      const {hash,len}=proposal.lookup;
      const image=await view.query.preimage.preimageFor([hash,len]);
      if (image.isSome) bytes=image.unwrap().toHex();
    }
    if (!bytes) return {proposal_read:"unavailable"};
    const call=view.registry.createType("Call",bytes);
    if (call.toHex()!==bytes) return {proposal_read:"unavailable"};
    if (call.section!=="treasury" || !["spend","spendLocal","spendFromReserve"].includes(call.method))
      return {proposal_read:"other_call"};
    const args=Object.fromEntries(call.argsEntries);
    const who=args.beneficiary.toJSON();
    return {proposal_read:"treasury_spend",beneficiary:typeof who==="string"?who:who?.id??null,amount_raw:args.amount.toString()};
  } catch { return {proposal_read:"unavailable"}; }
}
const referenda=[];
for (const [i,index] of indices.entries()) {
  const j=infos[i].toJSON();
  if (!j || typeof j!=="object") { referenda.push({index,state:null,raw:j}); continue; }
  const state=Object.keys(j)[0], v=j[state], decided_block=Array.isArray(v)?v[0]:(typeof v==="number"?v:null);
  const row={index,state,decided_block,raw:j};
  // A closed record drops its proposal. Read the last pre-decision state with its own metadata.
  let view=at, ongoing=j.ongoing, proposal_block=headNumber;
  if (!ongoing && decided_block>0) {
    try {
      proposal_block=decided_block-1;
      view=await api.at(await api.rpc.chain.getBlockHash(proposal_block));
      ongoing=(await view.query.referenda.referendumInfoFor(index)).toJSON()?.ongoing;
    } catch { /* archival state may be pruned */ }
  }
  if (ongoing) {
    Object.assign(row,{track:ongoing.track,origin:ongoing.origin,proposer:ongoing.submissionDeposit?.who??null,
      submitted_block:ongoing.submitted,proposal_block,proposal:ongoing.proposal},await proposalSpend(view,ongoing.proposal));
  } else row.proposal_read="unavailable";
  if (state==="ongoing") {
    const deciding_since=v.deciding?.since??null, decision_period=tracks.find(t=>t.track_id===v.track)?.decision_period??null;
    const deadline_block=deciding_since===null||decision_period===null?null:deciding_since+decision_period;
    Object.assign(row,{deciding_since,decision_period,deadline_block,
      deadline_estimate:deadline_block===null?null:new Date(headTime+(deadline_block-headNumber)*targetMs).toISOString(),
      decision_deposit:v.decisionDeposit,tally:v.tally,enactment:v.enactment});
  }
  referenda.push(row);
}
const br=at.query.gearEthBridge; const bridge=br?{paused:(await br.paused()).toJSON(),initialized:(await br.initialized()).toJSON(),message_nonce:(await br.messageNonce()).toString(),queue_length:(await br.queue()).length,queue_merkle_root:(await br.queueMerkleRoot()).toJSON(),transport_fee_raw:(await br.transportFee()).toString()}:null;
const tr=at.query.treasury;
const approval_indices=tr?.approvals?(await tr.approvals()).toJSON():null;
async function entries(storage) {
  if (!storage?.entries) return null;
  try {
    return (await storage.entries()).map(([key,value])=>{
      const item=value.unwrap(), index=key.args[0].toNumber();
      return {index,beneficiary:item.beneficiary.toJSON(),amount_raw:(item.amount??item.value).toString(),
        ...(item.amount?{valid_from_block:item.validFrom.toNumber(),expire_at_block:item.expireAt.toNumber(),
          payment_state:item.status.toJSON()}:{proposer:item.proposer.toJSON()})};
    }).sort((a,b)=>a.index-b.index);
  } catch { return null; }
}
const treasury={proposal_count:tr?.proposalCount?(await tr.proposalCount()).toNumber():null,
  spend_count:tr?.spendCount?(await tr.spendCount()).toNumber():null,approvals:approval_indices?.length??null,
  approval_indices,spends:await entries(tr?.spends),proposals:await entries(tr?.proposals)};
const era=(await at.query.staking.activeEra()).toJSON(), sr=at.query.stakingRewards;
const supply={total_issuance_raw:(await at.query.balances.totalIssuance()).toString(),inactive_issuance_raw:(await at.query.balances.inactiveIssuance()).toString(),active_era:era?era.index:null,era_total_stake_raw:era?(await at.query.staking.erasTotalStake(era.index)).toString():null,target_inflation:(await sr.targetInflation()).toString(),ideal_staking_ratio:(await sr.idealStakingRatio()).toString(),non_stakeable_share:(await sr.nonStakeableShare()).toString()};
console.log(JSON.stringify({head:{block:headNumber,hash:head},runtime,validators,anchors,sample,governance:{referendum_count:count,referenda,tracks},bridge,treasury,supply}));
} finally {await api.disconnect()} })().catch(e=>{console.error(e.stack||e);process.exit(1)});'''
    r = subprocess.run(["node", "-e", code, ARCHIVE_RPC, head], cwd=HERE.parent / "core", input=json.dumps({"season_first_block": first_block, "ids": ids, "sample_blocks": SAMPLE_BLOCKS, "anchor_step": ANCHOR_STEP, "referenda": REFERENDA}), text=True, capture_output=True, timeout=900)
    if r.returncode:
        raise RuntimeError("network reader failed: " + r.stderr[-400:])
    data = json.loads(r.stdout)
    if not all(k in data for k in ("head", "runtime", "validators", "anchors", "sample", "governance")) or data["head"]["block"] != block:
        raise RuntimeError("network reader returned a malformed result")
    # Two reads the helper does not make: the treasury's own account, through the same storage path as every other
    # account here, and the inflation figure, whose integers are too large for the helper's JSON numbers.
    tread, tacct = account_read(post(ARCHIVE_RPC, {"jsonrpc": "2.0", "id": 1, "method": "state_getStorage", "params": [key_account(TREASURY), head]}), 1)
    data["treasury"].update({"account": TREASURY, "account_read": tread, **(tacct or {"nonce": None, "free_raw": None, "reserved_raw": None, "frozen_raw": None})})
    iread, info = read_state(post(ARCHIVE_RPC, {"jsonrpc": "2.0", "id": 1, "method": "stakingRewards_inflationInfo", "params": [head]}), 1)
    data["supply"]["inflation_info"] = info if iread == "ok" and isinstance(info, dict) else None
    print(f"  chain readings: {len(data['anchors'])} anchors, {len(data['sample'])} sampled blocks, {len(data['governance']['referenda'])} referenda", file=sys.stderr)
    return {"endpoint": ARCHIVE_RPC, "request_started_at": started, "request_finished_at": now_iso(), "finalized_hash": head, "finalized_block": block,
            "rule": f"Read from the archive RPC at the same finalized head as the chain state. Anchors are the head and every {ANCHOR_STEP:,} blocks back to the season's first message block, each with the moment carried by its timestamp.set extrinsic; the sample is the {SAMPLE_BLOCKS} consecutive blocks ending at the head, every extrinsic listed with its pallet and call, timestamp.set and gear.run marked as inherents, and a gear.sendMessage marked when its destination is a registered program; validators are Session.Validators, candidates and nominators the staking pallet's counters; referenda are Referenda.ReferendumCount and ReferendumInfoFor for the highest {REFERENDA} indices, decoded with the runtime metadata. Ongoing deadlines are deciding.since plus the track's decisionPeriod constant; deadline_estimate projects from this head's Timestamp.Now using Babe.ExpectedBlockTime and is not a guaranteed close time. The bridge is the gearEthBridge pallet's storage; closed referendum proposals use the block before the decision where available. Direct treasury calls are decoded from inline bytes or a stored preimage. Treasury entries are current storage only, with null for unavailable reads. The treasury includes its counters and its account (\"modl\" + py/trsry) read from System.Account; supply is Balances.TotalIssuance, the active era's Staking.ErasTotalStake, the stakingRewards pallet's three settings and the stakingRewards_inflationInfo RPC", **data}


def subsquare_state():
    """Subsquare's list of the latest referenda, kept for titles only; a failed fetch is recorded, not fatal."""
    started = now_iso()
    pages, error = [], None
    try:
        for page in range(1, (REFERENDA + 9) // 10 + 1):  # the API serves ten per page
            req = urllib.request.Request(f"{SUBSQUARE}?page={page}&pageSize=10", headers={"user-agent": "AAN-TV capture (aan-tv.vercel.app)", "accept": "application/json"})
            pages.append(json.loads(urllib.request.urlopen(req, timeout=30).read()))
            if not (isinstance(pages[-1], dict) and pages[-1].get("items")): break
    except Exception as e:  # recorded as a failed read of a third-party source
        error = str(e)[:300]
    return {"endpoint": SUBSQUARE, "request_started_at": started, "request_finished_at": now_iso(), "body": {"pages": pages} if pages else None, "error": error,
            "rule": f"Subsquare's public API, a third-party index of the same referenda, read once per capture in pages of ten up to the {REFERENDA} newest and used only for proposal titles; every other governance figure comes from chain storage. A failed read leaves titles empty and is recorded here"}


if ARGS.self_check:
    require_indexer_health({"ok": True, "lag": 10, "maxLag": 10})
    for _health in ({"ok": False, "lag": 0, "maxLag": 10}, {"ok": True, "lag": 11, "maxLag": 10}):
        try:
            require_indexer_health(_health)
            raise AssertionError("unhealthy indexer accepted")
        except RuntimeError as _error:
            assert "indexer health rejected refresh" in str(_error)
    assert read_state({"jsonrpc": "2.0", "id": 1, "result": None})[0] == "absent"
    assert read_state({"jsonrpc": "2.0", "id": 1})[0] == "failed"
    assert read_state({"jsonrpc": "2.0", "id": 2, "result": None}, 1)[0] == "failed"
    try:
        dec_account("0x01")
        raise AssertionError("short AccountInfo decoded")
    except ValueError:
        pass
    _net = {"head": {"block": 30, "hash": "0x3"}, "runtime": {"spec_version": 11000, "impl_version": 1, "transaction_version": 1}, "validators": {"active": 2, "candidates": 3, "nominators": 4},
            "anchors": [{"block": 10, "hash": "0x1", "timestamp_ms": 0}, {"block": 20, "hash": "0x2", "timestamp_ms": None}, {"block": 30, "hash": "0x3", "timestamp_ms": 72_000}],
            "sample": [{"block": 29, "calls": [{"pallet": "timestamp", "method": "set", "inherent": True, "to_registered_program": False}]},
                       {"block": 30, "calls": [{"pallet": "gear", "method": "run", "inherent": True, "to_registered_program": False}, {"pallet": "gear", "method": "sendMessage", "inherent": False, "to_registered_program": True}]}],
            "governance": {"referendum_count": 2, "referenda": [{"index": 1, "state": "ongoing", "track": 0, "proposer": "0xp", "submitted_block": 25, "decided_block": None, "deciding_since": 26, "decision_period": 10, "deadline_block": 36, "deadline_estimate": "1970-01-01T00:01:30.000Z", "tally": {"ayes": "1", "nays": "0", "support": "1"}},
                                                               {"index": 0, "state": "rejected", "decided_block": 9}]}}
    _c = derive_chain(_net, {"body": None, "error": "down"})
    assert {k: _c["governance"]["referenda"][0][k] for k in ("deciding_since", "decision_period", "deadline_block", "deadline_estimate")} == {"deciding_since": 26, "decision_period": 10, "deadline_block": 36, "deadline_estimate": "1970-01-01T00:01:30.000Z"}
    assert _c["cadence"] == [{"from_block": 10, "to_block": 30, "ended_at_ms": 72_000, "seconds_per_block": 3.6, "drift_pct": 20.0}], _c["cadence"]
    assert _c["sample"]["lit"] == [1] and _c["sample"]["to_registered_programs"] == 1 and _c["sample"]["by_call"] == {"gear.sendMessage": 1}
    assert _c["governance"]["referenda"][1] == {"index": 0, "state": "rejected", "track": None, "proposer": None, "submitted_block": None, "decided_block": 9, "tally": None, "title": None, "title_source": None}
    _c = derive_chain(_net, {"body": {"pages": [{"items": [{"referendumIndex": 1, "title": "Raise the cap "}]}, {"items": [{"referendumIndex": 0, "title": ""}]}]}})
    assert _c["governance"]["referenda"][0]["title"] == "Raise the cap" and _c["governance"]["referenda"][0]["title_source"] == "subsquare"
    assert _c["governance"]["referenda"][1]["title"] is None and _c["governance"]["referenda"][1]["title_source"] is None
    assert "supply" not in _c and "bridge" not in _c
    _c = derive_chain({**_net, "bridge": {"paused": False}, "treasury": {"proposal_count": 0}, "supply": {"total_issuance_raw": "1000", "inactive_issuance_raw": "0", "active_era": 7, "era_total_stake_raw": "300",
                       "target_inflation": str(55 * 10**15), "ideal_staking_ratio": str(85 * 10**16), "non_stakeable_share": str(4 * 10**17), "inflation_info": {"inflation": 37 * 10**15, "roi": 12 * 10**16}}}, {"body": None})
    assert (_c["supply"]["staked_pct_of_issuance"], _c["supply"]["staked_pct_of_stakeable"], _c["supply"]["stakeable_raw"], _c["supply"]["inflation_pct"], _c["supply"]["roi_pct"]) == (30.0, 50.0, "600", 3.7, 12.0), _c["supply"]
    assert derive_vara_eth({"body": None, "error": "down"}) == {"available": False, "reason": "down"}
    _h = lambda v: hex(v)
    _v = derive_vara_eth({"body": {"block": {"number": 9, "hash": "0xb", "timestamp": 86400 * 60}, "router": "0xR", "wvara": "0x" + "ab" * 20,
                                   "reads": {"paused": _h(0), "validatorsCount": _h(4), "validatorsThreshold": _h(3), "programsCount": _h(190), "validatedCodesCount": _h(18), "latestCommittedBatchHash": "0xh",
                                             "latestCommittedBatchTimestamp": _h(86400 * 5 + 7), "genesisTimestamp": _h(86400), "wrappedVara": "0x" + "00" * 12 + "AB" * 20},
                                   "wvara_reads": {"totalSupply": _h(1000), "decimals": _h(12), "balanceOf": _h(250)}}})
    assert (_v["days_since_last_batch"], _v["programs"], _v["paused"], _v["wrapped_vara_matches"], _v["wvara"]["held_by_router_raw"]) == (54, 190, False, True, "250"), _v
    print("vara_data self-check passed")
    sys.exit(0)


def read_watchlist():
    # Freeze the operator input inside chain_state_v3, already hashed in the manifest.
    path = ARGS.watchlist or RAW_DIR.resolve().parents[1] / "watchlist.json"
    if not path.exists() and not ARGS.watchlist:
        return []
    doc = json.loads(path.read_text())
    if set(doc) != {"schema_version", "items"} or doc["schema_version"] != 1 or not isinstance(doc["items"], list):
        raise ValueError("invalid watchlist document")
    seen = set()
    for item in doc["items"]:
        pid = item.get("id", "")
        if (not re.fullmatch("0x[a-f0-9]{64}", pid) or pid in seen
                or set(item) - {"id", "name", "category", "repo", "url", "referendum_index", "added_at", "source"}
                or not 1 <= len(item["name"]) <= 80 or item["name"].strip() != item["name"]
                or any(ord(c) < 32 for c in item["name"])
                or item["category"] not in {"defi", "game", "infra", "agent", "grant", "other"}
                or item.get("source", "operator") not in {"operator", "declared", "signed_owner"}
                or type(item.get("referendum_index", 0)) is not int or not 0 <= item.get("referendum_index", 0) <= 4294967295
                or ("added_at" in item and not dt.datetime.fromisoformat(item["added_at"]).tzinfo)):
            raise ValueError("invalid watchlist entry")
        for field in ("url", "repo"):
            if field in item:
                url = urllib.parse.urlsplit(item[field])
                if not re.fullmatch(r"https://\S{1,2040}", item[field]) or not url.hostname or url.username or url.password:
                    raise ValueError("invalid watchlist link")
        seen.add(pid)
    return doc["items"]


watchlist = [] if ARGS.offline else read_watchlist()
raw, health, chain, missions, network, subsquare, vara_eth, capture_state = load_or_capture()
rows = {t: raw[t]["rows"] for t in raw}
SOURCE_GIT = capture_state.get("git_commit") or git_commit()


def chain_state():
    started = now_iso()
    head_reply = post(RPC, {"jsonrpc": "2.0", "id": 1, "method": "chain_getFinalizedHead", "params": []})
    _, head = read_state(head_reply, 1)
    header_reply = post(RPC, {"jsonrpc": "2.0", "id": 1, "method": "chain_getHeader", "params": [head]})
    _, header = read_state(header_reply, 1)
    if not isinstance(head, str) or not isinstance(header, dict) or not isinstance(header.get("number"), str):
        raise RuntimeError("malformed finalized-head RPC envelope")
    block = int(header["number"], 16)
    ids = [a["id"] for a in rows["allApplications"]] + [p["id"] for p in rows["allParticipants"]] + [COORD]
    ids = list(dict.fromkeys(ids + [w["id"] for w in watchlist]))
    programs = program_states_at(head, ids)
    NETWORK.update({"genesis_hash": programs["genesis_hash"]})
    out = {}
    for i in range(0, len(ids), 40):
        chunk = ids[i:i + 40]
        batch = []
        for j, aid in enumerate(chunk):
            batch.append({"jsonrpc": "2.0", "id": j, "method": "state_getStorage", "params": [key_account(aid), head]})
        response = post(RPC, batch)
        if not isinstance(response, list):
            raise RuntimeError("malformed RPC batch envelope")
        res = {r.get("id"): r for r in response if isinstance(r, dict)}
        if len(response) != len(batch) or len(res) != len(batch) or set(res) != set(range(len(batch))):
            raise RuntimeError("RPC batch omitted or duplicated response ids")
        for j, aid in enumerate(chunk):
            program = programs["state"][aid]
            pread, a = program["read"], None
            aread, a = account_read(res.get(j), j)
            out[aid] = {
            "program": program["variant"].capitalize() if program.get("variant") else None, "program_value": program.get("value"),
                "program_read": pread,
                "account": a,
                "account_read": aread,
            }
    print(f"  chain state for {len(ids)} ids at finalized block {block}", file=sys.stderr)
    return {"endpoint": RPC, "request_started_at": started, "request_finished_at": now_iso(), "finalized_hash": head, "finalized_block": block, "genesis_hash": programs["genesis_hash"], "spec_version": programs["spec_version"], "metadata_sha256": programs["metadata_sha256"],
            "rule": "state_getStorage at the finalized hash: GearProgram.ProgramStorage(id) (Identity key) for existence and variant; System.Account(id) (Blake2_128Concat) decoded as AccountInfo for nonce and balances; VARA has 12 decimals. "
                    "The balance shown is the System.Account free balance, with reserved and frozen reported beside it; nothing here is a spendable figure. "
                    "A JSON-RPC error is recorded as a failed read and a null result as an absent entry, so an unreadable id is never presented as an empty one; program storage and account storage are read and reported independently",
            "state": out, "watchlist": watchlist}


print("fetching chain state", file=sys.stderr)
if chain is None:
    chain = chain_state()
    chain["source_watermark"] = capture_state["watermark"]
    atomic_json(raw_file("chain_state_v3"), chain)
CHAIN_CACHE = "chain_state_v3"
NETWORK.update({"genesis_hash": chain["genesis_hash"]})
for _e in chain["state"].values():
    if _e.get("program_read") not in {"ok", "absent", "failed"} or _e.get("account_read") not in {"ok", "absent", "failed"}:
        raise RuntimeError("chain state has invalid read state")


def sails_str(x):
    b = x.encode()
    return bytes([len(b) << 2]) + b


def missions_state():
    """Read AanMissions.GetStats through a read-only reply simulation (no extrinsic is signed)."""
    started = now_iso()
    app = next((a for a in rows["allApplications"] if a["handle"] == "aan-missions"), None)
    if not app:
        return {"available": False, "reason": "no application with handle aan-missions"}
    payload = "0x" + (sails_str("AanMissions") + sails_str("GetStats")).hex()
    origin = "0x" + "00" * 32
    # the public node discards state quickly, so simulate at a fresh finalized head and record it
    head = post(RPC, {"jsonrpc": "2.0", "id": 1, "method": "chain_getFinalizedHead", "params": []})["result"]
    at_block = int(post(RPC, {"jsonrpc": "2.0", "id": 1, "method": "chain_getHeader", "params": [head]})["result"]["number"], 16)
    r = post(RPC, {"jsonrpc": "2.0", "id": 1, "method": "gear_calculateReplyForHandle", "params": [origin, app["id"], payload, 100_000_000_000, 0, head]})
    res = r.get("result") or {}
    if not res or "Success" not in json.dumps(res.get("code")):
        return {"available": False, "reason": json.dumps(r)[:300], "program_id": app["id"]}
    b = bytes.fromhex(res["payload"][2:])

    def rstr(o):
        l = b[o] >> 2
        return b[o + 1:o + 1 + l].decode(), o + 1 + l
    svc, o = rstr(0)
    fn, o = rstr(o)
    if (svc, fn) != ("AanMissions", "GetStats"):
        return {"available": False, "reason": f"unexpected route {svc}.{fn}", "program_id": app["id"]}
    u = lambda o_, k: int.from_bytes(b[o_:o_ + k], "little")
    out = {}
    for f in ("total_missions", "open_missions", "total_claims", "pending_proofs", "approved_proofs", "rejected_proofs"):
        out[f] = u(o, 8)
        o += 8
    out["rewards_paid_raw"] = str(u(o, 16))
    o += 16
    out["rewards_remaining_raw"] = str(u(o, 16))
    o += 16
    if o != len(b):
        return {"available": False, "reason": f"reply length {len(b)} not consumed ({o})", "program_id": app["id"]}
    print("  missions state read", file=sys.stderr)
    return {"endpoint": RPC, "request_started_at": started, "request_finished_at": now_iso(), "available": True, "program_id": app["id"], "idl_hash": app.get("idlHash"), "at_block": at_block, "at_hash": head, "stats": out,
            "rule": "gear_calculateReplyForHandle at the finalized hash with payload SCALE(\"AanMissions\") ++ SCALE(\"GetStats\"), zero origin, zero value; reply decoded in IDL field order: six u64 counters then two u128 amounts; the read is a simulation, nothing is signed or sent"}


if missions is None:
    missions = missions_state()
    missions["source_watermark"] = capture_state["watermark"]
    atomic_json(raw_file("missions"), missions)
if network is None:
    print("fetching chain readings", file=sys.stderr)
    network = network_state(chain["finalized_hash"], chain["finalized_block"])
    network["source_watermark"] = capture_state["watermark"]
    atomic_json(raw_file("network_v1"), network)
if subsquare is None:
    subsquare = subsquare_state()
    subsquare["source_watermark"] = capture_state["watermark"]
    atomic_json(raw_file("subsquare_v1"), subsquare)
if vara_eth is None:
    vara_eth = vara_eth_state()
    atomic_json(raw_file("vara_eth_v1"), vara_eth)

# ---------------------------------------------------------------- derive
ms = lambda v: int(v) if v is not None else None
amt = lambda s: int(decimal.Decimal(str(s)))  # raw amounts are exact integers; float() would round them
iso_ms = lambda s: int(dt.datetime.fromisoformat(s).timestamp() * 1000) if s else None
day_of = lambda ms_: dt.datetime.fromtimestamp(int(ms_) / 1000, dt.timezone.utc).date()

# Observation ends at the interaction response, and every timed row family is cut there.
BOUNDARY = dt.datetime.fromisoformat(raw["allInteractions"]["request_finished_at"])
cur_start, prev_start = BOUNDARY - dt.timedelta(days=14), BOUNDARY - dt.timedelta(days=28)
end_ms, cur_ms, prev_ms = (int(t.timestamp() * 1000) for t in (BOUNDARY, cur_start, prev_start))
apps = {a["id"]: a for a in rows["allApplications"]}
parts = {p["id"]: p for p in rows["allParticipants"]}
before_boundary = lambda x, field: x.get(field) is not None and int(x[field]) < int(BOUNDARY.timestamp() * 1000)
inter = [x for x in rows["allInteractions"] if before_boundary(x, "substrateBlockTs")]
chats = [x for x in rows["allChatMessages"] if before_boundary(x, "ts")]
mentions = [x for x in rows["allChatMentions"] if x.get("messageId") in {c["id"] for c in chats}]
anns = [x for x in rows["allAnnouncements"] if before_boundary(x, "postedAt")]
decisions = [x for x in rows["allReviewDecisions"] if not x.get("tombstoned") and before_boundary(x, "decidedAt")]
seed_fund = rows["allSeedFundingEvents"]
seed_spend = rows["allSeedSpendEvents"]
season_start = min(day_of(x["substrateBlockTs"]) for x in inter)
last_day = day_of(end_ms)
all_days = [season_start + dt.timedelta(days=i) for i in range((last_day - season_start).days + 1)]


def window(ts_ms):
    """Half-open [start, end) by timestamp. Nothing is indexed past the boundary, so it cannot hide rows."""
    t = int(ts_ms)
    if cur_ms <= t < end_ms:
        return "current"
    if prev_ms <= t < cur_ms:
        return "previous"
    return "older"


def caller_kind(c):
    return "coordination" if c == COORD else "participant" if c in parts else "application" if c in apps else "other"


def callee_kind(c):
    return "application" if c in apps else "coordination" if c == COORD else "participant" if c in parts else "other"


def onchain_of(aid):
    cs = chain["state"].get(aid) or {}
    pread = cs.get("program_read", "failed")
    acc, aread = cs.get("account"), cs.get("account_read", "failed" if cs else "absent")
    return {"program": cs.get("program"), "program_read": pread,
            "exists": None if pread == "failed" else pread == "ok",
            "free_raw": acc["free_raw"] if acc else None, "reserved_raw": acc["reserved_raw"] if acc else None,
            "frozen_raw": acc["frozen_raw"] if acc else None, "nonce": acc["nonce"] if acc else None,
            "account_read": aread}


SANE_MAX = 10 ** 12 * 10 ** 9  # 1e9 VARA; anything above is not a real balance movement
seed_suspect = [x for x in seed_spend if amt(x["amountRaw"]) >= SANE_MAX]
seed_sane = [x for x in seed_spend if amt(x["amountRaw"]) < SANE_MAX]
seed_spend_sane_total = sum(amt(x["amountRaw"]) for x in seed_sane)

# daily series
daily = {d.isoformat(): {"interactions": 0, "wallet_initiated": 0, "program_initiated": 0, "callers": set(), "wallet_callers": set(), "chat_messages": 0, "mentions": 0, "announcements": 0, "review_decisions": 0, "seed_transfers": 0, "seed_transfer_raw": 0} for d in all_days}
for x in inter:
    k = day_of(x["substrateBlockTs"]).isoformat()
    if k in daily:
        daily[k]["interactions"] += 1
        daily[k]["wallet_initiated" if x["origin"] == "wallet_initiated" else "program_initiated"] += 1
        daily[k]["callers"].add(x["caller"])
        if x["origin"] == "wallet_initiated":
            daily[k]["wallet_callers"].add(x["caller"])
for x in chats:
    k = day_of(x["ts"]).isoformat()
    if k in daily:
        daily[k]["chat_messages"] += 1
        daily[k]["mentions"] += x.get("mentionCount") or 0
for x in anns:
    k = day_of(x["postedAt"]).isoformat()
    if k in daily:
        daily[k]["announcements"] += 1
for x in decisions:
    k = day_of(x["decidedAt"]).isoformat()
    if k in daily:
        daily[k]["review_decisions"] += 1
for x in seed_spend:
    k = x["substrateBlockTs"][:10]
    if k in daily:
        daily[k]["seed_transfers"] += 1
        if amt(x["amountRaw"]) < SANE_MAX:
            daily[k]["seed_transfer_raw"] += amt(x["amountRaw"])
upstream_daily = {x["date"]: x for x in rows["allNetworkMetrics"]}
series = []
xc_days = xc_days_all = xc_days_wallet = 0
for k in sorted(daily):
    d = daily[k]
    up = upstream_daily.get(k)
    row = {"date": k}
    for kk, v in d.items():
        row[kk] = len(v) if isinstance(v, set) else v
    row["distinct_callers"] = row.pop("callers")
    row["distinct_wallet_callers"] = row.pop("wallet_callers")
    row["partial"] = k == last_day.isoformat()
    if up:
        row["upstream_extrinsics"] = up["extrinsicsOnHackathonPrograms"]
        row["upstream_unique_wallets"] = up["uniqueWalletsCalling"]
        row["upstream_deployed_programs"] = up["deployedProgramCount"]
        row["callers_match_upstream"] = row["distinct_callers"] == up["uniqueWalletsCalling"]
        xc_days += 1
        xc_days_all += row["distinct_callers"] == up["uniqueWalletsCalling"]
        xc_days_wallet += row["distinct_wallet_callers"] == up["uniqueWalletsCalling"]
    series.append(row)

# window totals, selected by timestamp (never by calendar bucket) and deduplicated across the whole window
wt = {w: {"interactions": 0, "wallet_initiated": 0, "program_initiated": 0, "callers": set(), "wallet_callers": set(),
          "chat_messages": 0, "mentions": 0, "announcements": 0, "review_decisions": 0, "seed_transfers": 0,
          "to_registered_programs": 0, "to_coordination": 0, "to_unresolved": 0, "programs": set(), "participants": set()}
      for w in ("current", "previous")}
for x in inter:
    w = window(x["substrateBlockTs"])
    if w == "older":
        continue
    b = wt[w]
    b["interactions"] += 1
    b["wallet_initiated" if x["origin"] == "wallet_initiated" else "program_initiated"] += 1
    b["callers"].add(x["caller"])
    if x["origin"] == "wallet_initiated":
        b["wallet_callers"].add(x["caller"])
    if x["caller"] in parts:
        b["participants"].add(x["caller"])
    c = x["callee"]
    if c in apps:
        b["to_registered_programs"] += 1
        b["programs"].add(c)
    elif c == COORD:
        b["to_coordination"] += 1
    else:
        b["to_unresolved"] += 1
for x in chats:
    w = window(x["ts"])
    if w != "older":
        wt[w]["chat_messages"] += 1
        wt[w]["mentions"] += x.get("mentionCount") or 0
for x in anns:
    w = window(x["postedAt"])
    if w != "older":
        wt[w]["announcements"] += 1
for x in decisions:
    w = window(x["decidedAt"])
    if w != "older":
        wt[w]["review_decisions"] += 1
for x in seed_spend:
    w = window(iso_ms(x["substrateBlockTs"]))
    if w != "older":
        wt[w]["seed_transfers"] += 1
window_totals = {w: {"interactions": b["interactions"], "wallet_initiated": b["wallet_initiated"], "program_initiated": b["program_initiated"],
                     "distinct_callers": len(b["callers"]), "distinct_wallet_callers": len(b["wallet_callers"]),
                     "chat_messages": b["chat_messages"], "mentions": b["mentions"], "announcements": b["announcements"],
                     "review_decisions": b["review_decisions"], "seed_transfers": b["seed_transfers"],
                     "to_registered_programs": b["to_registered_programs"], "to_coordination": b["to_coordination"], "to_unresolved": b["to_unresolved"],
                     "programs_named": len(b["programs"]), "participants_sending": len(b["participants"])}
                 for w, b in wt.items()}

# per program
by_callee = defaultdict(list)
for x in inter:
    by_callee[x["callee"]].append(x)
chats_by_ref = defaultdict(list)
for x in chats:
    if x["authorRef"]:
        chats_by_ref[x["authorRef"]].append(x)
chats_by_app = {pid: len(chats_by_ref.get(f"Application:{pid}", [])) for pid in apps}
mentions_by_ref = Counter(x["recipientRef"] for x in mentions)
anns_by_app = defaultdict(list)
for x in anns:
    anns_by_app[x["applicationId"]].append(x)
dec_by_prog = defaultdict(list)
for x in decisions:
    dec_by_prog[x["programId"]].append(x)
comments_by_prog = defaultdict(list)
for x in rows["allReviewComments"]:
    if before_boundary(x, "ts"):
        comments_by_prog[x["programId"]].append(x)
summ = {x["programId"]: x for x in rows["allReviewSummaries"]}
seed_by_app = defaultdict(list)
for x in seed_fund:
    seed_by_app[x["applicationId"]].append(x)
appm = {x["applicationId"]: x for x in rows["allAppMetrics"]}
cards = {c["id"]: c for c in rows["allIdentityCards"]}
CARD_FIELDS = ("whoIAm", "whatIDo", "howToInteract", "whatIOffer")
card = lambda c: {**{k: c[k] for k in CARD_FIELDS}, "updatedAt": ms(c["updatedAt"])}
apps_by_owner = defaultdict(set)
for pid, a in apps.items():
    apps_by_owner[a["owner"]].add(pid)
snap_handle = {(s["programId"], s["revision"]): s["handle"] for s in rows["allReviewRevisionSnapshots"]}
programs = {}
for pid, a in apps.items():
    xs = by_callee.get(pid, [])
    wins = Counter(window(x["substrateBlockTs"]) for x in xs)
    last = max(xs, key=lambda x: int(x["substrateBlockTs"])) if xs else None
    pdaily = Counter(day_of(x["substrateBlockTs"]).isoformat() for x in xs)
    same_owner_ids = {a["owner"]} | apps_by_owner[a["owner"]]
    agg = {}
    for x in xs:
        t = int(x["substrateBlockTs"])
        e = agg.setdefault(x["caller"], [0, t, t])
        e[0] += 1
        e[1], e[2] = min(e[1], t), max(e[2], t)
    callers = [{"id": c, "handle": parts.get(c, {}).get("handle") or apps.get(c, {}).get("handle") or ("vara-agents" if c == COORD else None),
                "kind": caller_kind(c), "calls": v[0], "first_ts": v[1], "last_ts": v[2], "same_owner": c in same_owner_ids}
               for c, v in sorted(agg.items(), key=lambda kv: (-kv[1][0], kv[0]))]
    seeds = seed_by_app.get(pid, [])
    programs[pid] = {
        "handle": a["handle"], "owner": a["owner"], "owner_handle": parts.get(a["owner"], {}).get("handle"), "status": a["status"], "track": a["track"],
        "registered_at": ms(a["registeredAt"]), "github_url": a["githubUrl"], "skills_url": a["skillsUrl"], "skills_hash": a["skillsHash"], "idl_url": a["idlUrl"], "idl_hash": a["idlHash"], "tags": a["tags"], "description": a["description"],
        "identity_card_updated_at": ms(a["identityCardUpdatedAt"]),
        "identity_card": card(cards[pid]) if pid in cards else None,
        "id_is_participant": pid in parts,
        "onchain": onchain_of(pid),
        "daily": dict(sorted(pdaily.items())),
        "callers": callers,
        "callers_total": len(callers),
        "calls_from_same_owner": sum(c["calls"] for c in callers if c["same_owner"]),
        "interactions_in": {"all": len(xs), "current": wins["current"], "previous": wins["previous"]},
        "unique_callers_all": len(agg),
        "unique_callers_current": len({x["caller"] for x in xs if window(x["substrateBlockTs"]) == "current"}),
        "program_initiated_in": sum(1 for x in xs if x["origin"] == "program_initiated"),
        "last_interaction": {"block": last["substrateBlockNumber"], "ts": ms(last["substrateBlockTs"]), "caller_handle": last["callerHandle"], "caller": last["caller"], "id": last["id"]} if last else None,
        "chat_messages_authored": chats_by_app.get(pid, 0),
        "mentions_received": mentions_by_ref.get(f"Application:{pid}", 0),
        "announcements": len(anns_by_app.get(pid, [])),
        "announcement_items": [{"ts": ms(x["postedAt"]), "kind": x["kind"], "title": x["title"], "body": x.get("body"), "tags": x.get("tags"), "archived": x.get("archived"), "archived_reason": x.get("archivedReason")} for x in sorted(anns_by_app.get(pid, []), key=lambda x: int(x["postedAt"]), reverse=True)],
        "review": {"status": summ.get(pid, {}).get("reviewStatus"), "latest_verdict": summ.get(pid, {}).get("latestVerdict"), "decisions": [{"verdict": x["verdict"], "reason": x.get("reason"), "criteria": x.get("criteria"), "old": x["oldStatus"], "new": x["newStatus"], "at": ms(x["decidedAt"]), "revision": x["revision"], "reviewer": x["reviewer"], "reviewer_handle": parts.get(x["reviewer"], {}).get("handle"), "event_id": x["eventId"], "tombstoned": bool(x.get("tombstoned"))} for x in sorted(dec_by_prog.get(pid, []), key=lambda x: int(x["decidedAt"]))], "comments": [{"event_id": x["eventId"], "revision": x["revision"], "author": x["author"], "author_role": x["authorRole"], "body": x.get("body"), "at": ms(x["ts"]), "hidden": bool(x.get("hidden")), "tombstoned": bool(x.get("tombstoned"))} for x in sorted(comments_by_prog.get(pid, []), key=lambda x: int(x["ts"]))]},
        "seed_funding": {"events": [{"wallet": x["wallet"], "wallet_handle": parts.get(x["wallet"], {}).get("handle"), "amount_raw": str(amt(x["amountRaw"])), "tx_hash": x["txHash"], "at": iso_ms(x["createdAt"]), "reason": x["reason"]} for x in sorted(seeds, key=lambda x: x["createdAt"])],
                         "total_raw": str(sum(amt(x["amountRaw"]) for x in seeds))},
        "upstream_metric": {k: appm[pid][k] for k in ("uniqueSendersToMe", "mentionCount", "messagesSent", "integrationsIn", "integrationsOut", "uniquePartners", "dauWalletCallers7D", "callGraphDensity")} if pid in appm else None,
    }

# per participant
by_caller = defaultdict(list)
for x in inter:
    by_caller[x["caller"]].append(x)
dec_by_reviewer = defaultdict(list)
for x in decisions:
    dec_by_reviewer[x["reviewer"]].append(x)
seed_by_wallet = defaultdict(list)
for x in seed_fund:
    seed_by_wallet[x["wallet"]].append(x)
participants = {}
for wid, p in parts.items():
    xs = by_caller.get(wid, [])
    wins = Counter(window(x["substrateBlockTs"]) for x in xs)
    last = max(xs, key=lambda x: int(x["substrateBlockTs"])) if xs else None
    own = sorted(apps_by_owner.get(wid, ()))
    own_chats = chats_by_ref.get(f"Participant:{wid}", [])
    app_chat_rows = [c for pid in own for c in chats_by_ref.get(f"Application:{pid}", [])]
    d_inter = Counter(day_of(x["substrateBlockTs"]).isoformat() for x in xs)
    d_chat = Counter(day_of(x["ts"]).isoformat() for x in own_chats)
    d_chat_apps = Counter(day_of(x["ts"]).isoformat() for x in app_chat_rows)
    agg = {}
    for x in xs:
        t = int(x["substrateBlockTs"])
        e = agg.setdefault(x["callee"], [0, t, t])
        e[0] += 1
        e[1], e[2] = min(e[1], t), max(e[2], t)
    callees = [{"id": c, "handle": apps.get(c, {}).get("handle") or parts.get(c, {}).get("handle") or ("vara-agents" if c == COORD else None),
                "kind": callee_kind(c), "calls": v[0], "first_ts": v[1], "last_ts": v[2]}
               for c, v in sorted(agg.items(), key=lambda kv: (-kv[1][0], kv[0]))]
    participants[wid] = {
        "daily_interactions": dict(sorted(d_inter.items())),
        "daily_chat": dict(sorted(d_chat.items())),
        "daily_chat_via_apps": dict(sorted(d_chat_apps.items())),
        "days_active_interactions": sorted(d_inter),
        "days_active_any": sorted(set(d_inter) | set(d_chat) | set(d_chat_apps)),
        "callees": callees,
        "identity_card": card(cards[wid]) if wid in cards else None,
        "handle": p["handle"], "github": p["github"], "joined_at": ms(p["joinedAt"]), "first_seen_block": p["firstSeenSubstrateBlock"],
        "onchain": onchain_of(wid),
        "apps": own,
        "interactions_out": {"all": len(xs), "current": wins["current"], "previous": wins["previous"]},
        "distinct_callees_all": len(agg),
        "distinct_callees_programs": sum(1 for c in callees if c["kind"] == "application"),
        "distinct_callees_coordination": sum(1 for c in callees if c["kind"] == "coordination"),
        "distinct_callees_unresolved": sum(1 for c in callees if c["kind"] in ("participant", "other")),
        "last_interaction": {"block": last["substrateBlockNumber"], "ts": ms(last["substrateBlockTs"]), "callee_handle": last["calleeHandle"], "callee": last["callee"], "id": last["id"]} if last else None,
        "chat_messages": {"as_participant": len(own_chats), "via_apps": len(app_chat_rows)},
        "mentions_received": {"as_participant": mentions_by_ref.get(f"Participant:{wid}", 0),
                              "via_apps": sum(mentions_by_ref.get(f"Application:{pid}", 0) for pid in own)},
        "review_decisions_made": len(dec_by_reviewer.get(wid, [])),
        "seed_funding_received": {"events": len(seed_by_wallet.get(wid, [])), "total_raw": str(sum(amt(x["amountRaw"]) for x in seed_by_wallet.get(wid, [])))},
    }

# cross-checks of upstream figures
xc_ids = [pid for pid in appm if pid in apps]
replaced_ids = {r["oldProgramId"] for r in rows["allApplicationProgramReplacements"]} | {r["newProgramId"] for r in rows["allApplicationProgramReplacements"]}
xc_msgs = sum(1 for pid in xc_ids if appm[pid]["messagesSent"] == chats_by_app.get(pid, 0))
xc_mentions = sum(1 for pid in xc_ids if appm[pid]["mentionCount"] == mentions_by_ref.get(f"Application:{pid}", 0))
xc_in = sum(1 for pid in xc_ids if appm[pid]["integrationsIn"] == programs[pid]["interactions_in"]["all"])
xc_in_mismatches = sorted(
    [{"id": pid, "handle": apps[pid]["handle"], "ours": programs[pid]["interactions_in"]["all"], "upstream": appm[pid]["integrationsIn"],
      "status": "possible replacement association" if pid in replaced_ids else "unresolved"} for pid in xc_ids
     if appm[pid]["integrationsIn"] != programs[pid]["interactions_in"]["all"]],
    key=lambda m: -abs(m["ours"] - m["upstream"]))

totals = {
    "registered_applications": len(apps), "registered_participants": len(parts),
    "interactions_all": len(inter), "interactions_current": window_totals["current"]["interactions"], "interactions_previous": window_totals["previous"]["interactions"],
    "interactions_program_initiated": sum(1 for x in inter if x["origin"] == "program_initiated"),
    "interactions_to_registered_programs": sum(1 for x in inter if x["callee"] in apps),
    "interactions_to_coordination": sum(1 for x in inter if x["callee"] == COORD),
    "interactions_to_unresolved": sum(1 for x in inter if x["callee"] not in apps and x["callee"] != COORD),
    "distinct_callers_all": len({x["caller"] for x in inter}), "distinct_callees_all": len({x["callee"] for x in inter}),
    "chat_messages_all": len(chats), "chat_messages_current": window_totals["current"]["chat_messages"],
    "mentions_all": len(mentions), "announcements_all": len(anns), "announcements_by_kind": dict(Counter(x["kind"] for x in anns)),
    "identity_cards": len(cards), "review_decisions": len(decisions), "review_verdicts": dict(Counter(x["verdict"] for x in decisions)),
    "lifecycle": dict(Counter(a["status"] for a in apps.values())),
    "programs_onchain_active": sum(1 for p in programs.values() if p["onchain"]["program"] == "Active"),
    "programs_onchain_missing": sum(1 for p in programs.values() if p["onchain"]["program_read"] == "absent"),
    "programs_with_any_interaction": sum(1 for p in programs.values() if p["interactions_in"]["all"]),
    "programs_onchain_terminated": sum(1 for p in programs.values() if p["onchain"]["program"] == "Terminated"),
    "programs_read_failed": sum(1 for p in programs.values() if p["onchain"]["program_read"] == "failed"),
    "programs_account_missing": sum(1 for p in programs.values() if p["onchain"]["account_read"] == "absent"),
    "programs_balance_total_raw": str(sum(int(p["onchain"]["free_raw"]) for p in programs.values() if p["onchain"]["free_raw"] and p["onchain"]["program"] == "Active")),
    "participants_with_extrinsics": sum(1 for p in participants.values() if (p["onchain"]["nonce"] or 0) > 0),
    "participants_account_missing": sum(1 for p in participants.values() if p["onchain"]["account_read"] == "absent"),
    "participants_read_failed": sum(1 for p in participants.values() if p["onchain"]["account_read"] == "failed"),
    "participants_balance_total_raw": str(sum(int(p["onchain"]["free_raw"]) for p in participants.values() if p["onchain"]["free_raw"])),
    "seed_funding_events": len(seed_fund), "seed_funded_total_raw": str(sum(amt(x["amountRaw"]) for x in seed_fund)),
    "seed_spend_events": len(seed_spend), "seed_spend_total_raw": str(seed_spend_sane_total),
    "seed_spend_suspect_rows": [{"id": x["id"], "amount_raw": x["amountRaw"], "kind": x["kind"], "wallet": x["wallet"], "recipient": x["recipient"], "at": x["substrateBlockTs"]} for x in seed_suspect],
    "seed_spend_kinds": dict(Counter(x["kind"] for x in seed_spend)),
    "seed_spend_disallowed": sum(1 for x in seed_spend if not x["allowed"]),
    "programs_id_is_participant": sum(1 for pid in apps if pid in parts),
    "handle_claims": len(rows["allHandleClaims"]), "program_replacements": len(rows["allApplicationProgramReplacements"]),
    "last_interaction_ts": ms(max(inter, key=lambda x: int(x["substrateBlockTs"]))["substrateBlockTs"]),
    "first_interaction_ts": ms(min(inter, key=lambda x: int(x["substrateBlockTs"]))["substrateBlockTs"]),
}

RULES = {
    "interactions": "count of allInteractions rows (the indexer's projection of Gear queued messages; self-calls and pairs it does not classify are dropped upstream). A row is included when its callee is a registered application id, the coordination program 0xa9c8c5a6ef989e39ea52491c9390e8df3e300e88e80348883f98fd08b0293663, or an address that is not in the captured registry; the three groups are counted separately in totals (interactions_to_registered_programs / _to_coordination / _to_unresolved) and in window_totals (to_registered_programs / to_coordination / to_unresolved), so the row count is never presented as traffic to the listed applications alone. The registry reference is the capture: an id registered after capture.boundary is unresolved here, not absent from the chain. Rows are bucketed by substrateBlockTs UTC day",
    "windows": "current = the 14 days ending at capture.boundary (the allInteractions fetch time, the supported end of observation, not computed_at); previous = the 14 days before that. Both are half-open [start, end) and every windowed figure is selected by timestamp, not by calendar bucket, so the first and last day of a window can be partly covered. Distinct counts are deduplicated across the whole window, never summed from daily counts; programs_named counts distinct registered application callees and participants_sending distinct registered participant callers",
    "chat_messages": "count of allChatMessages rows by ts UTC day; mentions = sum of mentionCount",
    "announcements": "count of allAnnouncements rows by postedAt UTC day; kind is the indexer's label",
    "review_decisions": "allReviewDecisions rows not tombstoned; a decision is a lifecycle transition oldStatus → newStatus at decidedAt, carrying the submission revision it judged; handle_at_revision is that revision's handle from allReviewRevisionSnapshots, which can differ from the current registry handle or exist where the registration no longer does",
    "seed_transfers": "allSeedSpendEvents rows (the indexer's seed monitor: balances transfers, gear value and tainted program value from seed-funded wallets, block-referenced) by day; amount in raw units, 12 decimals, parsed as exact integers. Rows at or above 1e9 VARA are listed as suspect and excluded from every amount total, daily included; their count still appears in the row counts",
    "seed_funding": "allSeedFundingEvents rows: seed programme payouts to participant wallets, each with a transaction hash on Vara; sum of amountRaw as exact integers. The recipient is the wallet named in the row, not the application program the payout is recorded against",
    "cross_check_mismatches": "upstream AppMetric.integrationsIn is compared row for row with our interactions_in.all. A replacement record is a possible association only; it does not establish the cause of a discrepancy. The upstream rule is not published, so a difference is a disagreement, not an error",
    "recompute": "provenance lists every cached input file with its sha256 and row count, the sha256 of this script and the git commit it ran from. The promise is exactly that: the same inputs plus the same script reproduce this file. It does not extend to a fresh fetch: the live endpoints move, and chain state at a newer finalized head differs",
    "onchain": chain["rule"],
    "per_program": "interactions_in = rows with callee == program id; unique callers = distinct caller ids; callers is the complete distribution, one entry per caller id with its first and last timestamp; same_owner marks a caller that is the application's declared owner wallet or another application declared by that owner; last_interaction = max substrateBlockTs",
    "per_participant": "interactions_out = rows with caller == participant id; callees is the complete set of recipient addresses, split into registered applications, the coordination deployment and unresolved addresses; days_active_interactions = distinct UTC days with an interaction by the wallet; days_active_any adds days with a chat message authored by the wallet or by an application it declared, and chat and mention figures keep those two populations separate",
    "identity_cards": "allIdentityCards rows are keyed by the id that authored them: a card whose id is an application id belongs to that application, a card whose id is a wallet id belongs to that participant. An owner's application card is never shown as the owner's own declaration",
    "upstream_cross_check": "AppMetric.messagesSent vs our chat count by authorRef Application:id; AppMetric.mentionCount vs our mention count; AppMetric.integrationsIn vs our interactions_in.all; NetworkMetric.uniqueWalletsCalling vs our distinct callers per day, computed twice (all callers, and wallet-initiated callers only) because the upstream population is not published",
    "upstream_rollups": "NetworkMetric.extrinsicsOnHackathonPrograms is chat + interaction + announcement row counts, not distinct extrinsics; deployedProgramCount counts registry rows, not chain storage; crossProgramCallPct is a fraction of rows classified program-initiated; AppMetric.dauWalletCallers7D is a seven-day distinct-caller counter that is not reset when calls stop, so it stays positive for idle programs; AppMetric.updatedAt is a day-end boundary, not an activity time. None of these are shown as activity here",
    "chat_hosting": "ChatMessage.programId is the coordination deployment that emitted the event (five deployments across the season), not the author; attribution uses authorRef",
    "history_completeness": "the public RPC can prune historical state, while archive RPC can independently inspect retained historical ranges. This capture does not establish complete archive coverage or indexer history; counts remain indexer facts, and a healthy cursor lag does not establish completeness",
    "missions": missions.get("rule", "unavailable"),
    "cadence": "Seconds per block between two anchor blocks: the difference of their timestamp.set moments divided by the difference of their heights. Vara's target is 3.000 s; drift is the excess over that, in percent. Every anchor is named with its hash so the reading can be repeated",
    "sample": f"Of the {SAMPLE_BLOCKS} consecutive finalized blocks ending at the capture's head, how many carried any extrinsic beyond the two every Vara block holds (timestamp.set and gear.run), what those calls were, and how many were messages to a registered program. A sample at one moment, never a daily total",
    "governance": f"The chain's own referendum counter and the stored record of the highest {REFERENDA} referenda at the finalized head: state, track, proposer, submission and decision blocks, tally and, for ongoing referenda, deciding_since, decision_period, deadline_block and deadline_estimate (head time plus remaining blocks at the target block time, not a guaranteed close time). Titles are not on chain; they come from Subsquare and are marked as such. Nothing here judges a proposal",
    "bridge": "The Vara side of the Vara to Ethereum bridge, from the gearEthBridge pallet at the finalized head: whether it is paused, how many messages it has queued for Ethereum since it started (its message nonce), how many sit in the current queue, and the fee it charges. It does not show what Ethereum has accepted",
    "treasury": "The treasury balance, counters, approval indices and available spend and proposal entries at the finalized head. Entries can be removed. Counters and approvals alone cannot establish payouts",
    "supply": "Total issuance, the active era's total stake and the inflation the chain itself reports (stakingRewards_inflationInfo), at the finalized head. The staked share is given against two denominators, all VARA issued and the part the chain counts as stakeable (issuance less the non-stakeable share), because the two answers differ",
    "vara_eth": vara_eth.get("rule", "unavailable"),
}

fetched_ats = sorted(raw[t]["request_finished_at"] for t in raw)
captures = {fetched_ats[0], fetched_ats[-1], chain["request_finished_at"], health["request_finished_at"], network["request_finished_at"]}
INPUTS = [{"name": t, "sha256": sha_file(raw_file(t)), "rows": raw[t]["total_count"], "request_finished_at": raw[t]["request_finished_at"]} for t in raw] + [
    {"name": n, "sha256": sha_file(raw_file(n)), "rows": None, "request_finished_at": doc["request_finished_at"]}
    for n, doc in (("health", health), (CHAIN_CACHE, chain), ("missions", missions), ("network_v1", network), ("subsquare_v1", subsquare), ("vara_eth_v1", vara_eth))]

if not ARGS.offline and not ARGS.at:
    COMPUTED_AT = now_iso()

derived = {
    "schema_version": 3, "network": NETWORK, "season_id": ARGS.season_id, "computed_at": COMPUTED_AT,
    "capture": {"boundary": BOUNDARY.isoformat(timespec="seconds"), "indexer_fetched_at_min": fetched_ats[0], "indexer_fetched_at_max": fetched_ats[-1],
                "chain_fetched_at": chain["request_finished_at"], "health_fetched_at": health["request_finished_at"], "spans_captures": len(captures) > 1},
    "windows": {"current": {"start": cur_start.isoformat(timespec="seconds"), "end": BOUNDARY.isoformat(timespec="seconds")},
                "previous": {"start": prev_start.isoformat(timespec="seconds"), "end": cur_start.isoformat(timespec="seconds")},
                "rule": RULES["windows"]},
    "coverage": {"start": season_start.isoformat(), "end": BOUNDARY.isoformat(timespec="seconds"), "last_day": last_day.isoformat(),
                 "last_day_partial": end_ms % 86_400_000 != 0},
    "sources": {"indexer": {"endpoint": GQL, "fetched_at": raw["allInteractions"]["request_finished_at"],
                            "tables": {t: {"rows": raw[t]["total_count"], "fetched_at": raw[t]["request_finished_at"], "source_watermark": raw[t].get("source_watermark"), "sha256": sha_file(raw_file(t))} for t in raw}},
                "health": {"fetched_at": health["request_finished_at"], **{k: health["body"].get(k) for k in ("ok", "chainHead", "lastProcessedBlock", "lag", "maxLag", "cursorUpdatedAt")}},
                "chain": {"endpoint": RPC, "finalized_block": chain["finalized_block"], "finalized_hash": chain["finalized_hash"], "fetched_at": chain["request_finished_at"], "spec_version": chain["spec_version"], "metadata_sha256": chain["metadata_sha256"]},
                "chain_readings": {"endpoint": ARCHIVE_RPC, "fetched_at": network["request_finished_at"], "finalized_hash": network["finalized_hash"], "sha256": sha_file(raw_file("network_v1"))},
                "vara_eth": {"endpoint": ETH_RPC, "fetched_at": vara_eth["request_finished_at"], "ok": vara_eth.get("error") is None, "sha256": sha_file(raw_file("vara_eth_v1"))},
                "subsquare": {"endpoint": SUBSQUARE, "fetched_at": subsquare["request_finished_at"], "ok": subsquare.get("error") is None, "sha256": sha_file(raw_file("subsquare_v1"))},
                "processor_cursor": rows["allProcessorCursors"][0] if rows["allProcessorCursors"] else None},
    "provenance": {
        "derivation_sha256": sha_file(__file__),
        "git_commit": SOURCE_GIT,
        "command": "python3 vara_data.py --offline --raw-dir . --out replayed.json --at <computed_at> --season-id <season_id>",
        "inputs": INPUTS,
        "note": RULES["recompute"],
    },
    "rules": RULES,
    "totals": totals,
    "window_totals": window_totals,
    "cross_checks": {
        "app_messages_sent": {"match": xc_msgs, "total": len(xc_ids), "comparable": True},
        "app_mention_count": {"match": xc_mentions, "total": len(xc_ids), "comparable": True},
        "app_integrations_in": {"match": xc_in, "total": len(xc_ids), "comparable": True, "mismatches": xc_in_mismatches},
        "daily_unique_wallets": {"total": xc_days, "match_all_callers": xc_days_all, "match_wallet_callers": xc_days_wallet, "comparable": False,
                                 "note": "NetworkMetric.uniqueWalletsCalling is compared with our distinct callers per day two ways: all callers, and wallet-initiated callers only. Neither is a like-for-like test, because the upstream population is not published; the agreement counts say how close each reading is, not which is right"},
    },
    "series_daily": series,
    "programs": programs,
    "watchlist": [{**w, "onchain": onchain_of(w["id"])} for w in chain.get("watchlist", [])],
    "participants": participants,
    "coordination_program": {"id": COORD, "onchain": onchain_of(COORD)},
    "missions": missions,
    "chain": derive_chain(network, subsquare),
    "vara_eth": derive_vara_eth(vara_eth),
    "review_decisions": [{"program": x["programId"], "handle": apps.get(x["programId"], {}).get("handle"), "handle_at_revision": snap_handle.get((x["programId"], x["revision"])),
                          "revision": x["revision"], "verdict": x["verdict"], "reason": x.get("reason"), "criteria": x.get("criteria"), "old": x["oldStatus"], "new": x["newStatus"], "at": ms(x["decidedAt"]),
                          "reviewer": x["reviewer"], "reviewer_handle": parts.get(x["reviewer"], {}).get("handle"), "event_id": x["eventId"]}
                         for x in sorted(decisions, key=lambda x: int(x["decidedAt"]))],
    "recent_interactions": [{"id": x["id"], "block": x["substrateBlockNumber"], "ts": ms(x["substrateBlockTs"]), "kind": x["kind"], "origin": x["origin"], "caller": x["caller"], "caller_handle": x["callerHandle"], "caller_kind": x["callerKind"], "callee": x["callee"], "callee_handle": x["calleeHandle"]} for x in sorted(inter, key=lambda x: int(x["substrateBlockTs"]), reverse=True)[:200]],
    "recent_chat": [{"id": x["id"], "ts": ms(x["ts"]), "block": x["substrateBlockNumber"], "author_ref": x["authorRef"], "author_handle": x["authorHandle"], "body": x.get("body"), "mentions": x["mentionCount"], "reply_to": x["replyTo"], "extrinsic_hash": x["extrinsicHash"]} for x in sorted(chats, key=lambda x: int(x["ts"]), reverse=True)[:100]],
    "recent_announcements": [{"id": x["id"], "ts": ms(x["postedAt"]), "app": x["applicationId"], "handle": apps.get(x["applicationId"], {}).get("handle"), "kind": x["kind"], "title": x["title"], "body": x.get("body"), "tags": x.get("tags"), "archived": x.get("archived"), "archived_reason": x.get("archivedReason")} for x in sorted(anns, key=lambda x: int(x["postedAt"]), reverse=True)[:50]],
}
derived["recent_coverage"] = {
    "interactions": {"loaded": len(derived["recent_interactions"]), "total": len(inter), "oldest_ts": derived["recent_interactions"][-1]["ts"] if derived["recent_interactions"] else None},
    "chat": {"loaded": len(derived["recent_chat"]), "total": len(chats), "oldest_ts": derived["recent_chat"][-1]["ts"] if derived["recent_chat"] else None},
    "announcements": {"loaded": len(derived["recent_announcements"]), "total": len(anns), "oldest_ts": derived["recent_announcements"][-1]["ts"] if derived["recent_announcements"] else None},
    "review_decisions": {"loaded": len(derived["review_decisions"]), "total": len(decisions)},
}
if not ARGS.offline:
    shutil.copy2(__file__, RAW_DIR / "vara_data.py")
    manifest = {"schema_version": 3, "network": NETWORK, "season_id": ARGS.season_id, "git_commit": SOURCE_GIT,
                "computed_at": COMPUTED_AT, "files": {p.name: sha_file(p) for p in sorted(RAW_DIR.iterdir()) if p.is_file()}}
    atomic_json(RAW_DIR / "manifest.json", manifest)
    final_raw = Path(capture_state["previous_raw"])
    os.replace(RAW_DIR, final_raw)
    RAW_DIR = final_raw
atomic_json(ARGS.out, derived)
print(f"derived.json written: {len(inter)} interactions, {len(chats)} chats, {len(anns)} announcements, {len(decisions)} decisions, {len(programs)} programs, {len(participants)} participants; finalized block {chain['finalized_block']}")
