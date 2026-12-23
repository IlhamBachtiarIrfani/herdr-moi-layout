#!/usr/bin/env python3
"""Claude Code's use of AWS Bedrock, read from its saved conversations (~/.claude/projects).

Bedrock replies carry message ids starting "msg_bdrk_"; the Claude account's don't, so
sessions on either share the same folder (claude / claude-aws --continue) and still split.
Prints JSON: {"today": Totals, "week": Totals, "sessions": n, "lastAtMs": ms|null}, where
Totals = {"input", "output", "cacheWrite", "cacheRead", "tokens", "cost"}; cost is US$ at
Anthropic list prices (an estimate, not the AWS bill).

Cached in ~/.cache/agent-usage/bedrock.json: each run reads only bytes added since the last.
`--test` runs the self-check.
"""
import datetime, json, os, sys, tempfile, time

DAYS = 7
# US$ per million tokens: input, output, cache write 5m, cache write 1h, cache read.
# ponytail: list prices by model family; add a row when a new model is used.
PRICES = {
    "opus": (4.0, 20.0, 5.0, 8.0, 0.20),
    "sonnet": (2.0, 10.0, 2.5, 4.0, 0.10),
    "haiku": (0.10, 0.50, 0.125, 0.20, 0.01),
}


def family(model):
    return next((f for f in PRICES if f in (model or "")), None)


def records_in(path, offset, out):
    """Adds this file's Bedrock replies from byte `offset`; returns the offset after the last full line."""
    with open(path, "rb") as fh:
        fh.seek(offset)
        data = fh.read()
    end = data.rfind(b"\n") + 1
    for line in data[:end].splitlines():
        if b'"msg_bdrk_' not in line or b'"assistant"' not in line:
            continue
        try:
            d = json.loads(line)
        except ValueError:
            continue
        m = d.get("message") if isinstance(d.get("message"), dict) else {}
        if d.get("type") != "assistant" or not str(m.get("id", "")).startswith("msg_bdrk_"):
            continue
        u = m.get("usage") or {}
        split = u.get("cache_creation") or {}
        w1h = split.get("ephemeral_1h_input_tokens") or 0
        ts = datetime.datetime.fromisoformat(d["timestamp"].replace("Z", "+00:00")).timestamp() * 1000
        # One reply is saved once per content block, each with the same id and usage.
        out[m["id"]] = [ts, m.get("model"), d.get("sessionId"), u.get("input_tokens") or 0, u.get("output_tokens") or 0,
                        (u.get("cache_creation_input_tokens") or 0) - w1h, w1h, u.get("cache_read_input_tokens") or 0]
    return offset + end


def collect(root, cache_path, now_ms):
    try:
        with open(cache_path) as fh:
            cache = json.load(fh)
    except (OSError, ValueError):
        cache = {}
    since = now_ms - (DAYS + 1) * 86400000
    files = {}
    for dirpath, _dirs, names in os.walk(root):
        for name in names:
            if not name.endswith(".jsonl"):
                continue
            path = os.path.join(dirpath, name)
            try:
                st = os.stat(path)
            except OSError:
                continue
            if st.st_mtime * 1000 < since:
                continue
            old = cache.get(path)
            if old and old["size"] == st.st_size:
                files[path] = old
                continue
            # A file that shrank was rewritten: read it again from the start.
            entry = old if old and old["size"] < st.st_size else {"offset": 0, "records": {}}
            entry["offset"] = records_in(path, entry["offset"], entry["records"])
            entry["size"] = st.st_size
            entry["records"] = {k: r for k, r in entry["records"].items() if r[0] >= since}
            files[path] = entry
    os.makedirs(os.path.dirname(cache_path), exist_ok=True)
    tmp = cache_path + ".tmp"
    with open(tmp, "w") as fh:
        json.dump(files, fh)
    os.replace(tmp, cache_path)

    # A resumed session can copy earlier replies into its new file: count each id once.
    replies = {}
    for entry in files.values():
        replies.update(entry["records"])
    midnight = datetime.datetime.fromtimestamp(now_ms / 1000).replace(hour=0, minute=0, second=0, microsecond=0).timestamp() * 1000
    week_start = now_ms - DAYS * 86400000
    zero = lambda: {"input": 0, "output": 0, "cacheWrite": 0, "cacheRead": 0, "tokens": 0, "cost": 0.0}
    today, week, sessions, last = zero(), zero(), set(), None
    for ts, model, session, inp, out, w5, w1, read in replies.values():
        if ts < week_start:
            continue
        p = PRICES.get(family(model)) or (0, 0, 0, 0, 0)
        cost = (inp * p[0] + out * p[1] + w5 * p[2] + w1 * p[3] + read * p[4]) / 1e6
        for t in (week, today) if ts >= midnight else (week,):
            t["input"] += inp; t["output"] += out; t["cacheWrite"] += w5 + w1; t["cacheRead"] += read
            t["tokens"] += inp + out + w5 + w1 + read; t["cost"] += cost
        sessions.add(session)
        last = ts if last is None else max(last, ts)
    for t in (today, week):
        t["cost"] = round(t["cost"], 4)
    return {"today": today, "week": week, "sessions": len(sessions), "lastAtMs": last}


def test():
    with tempfile.TemporaryDirectory() as tmp:
        now = time.time() * 1000
        stamp = datetime.datetime.utcfromtimestamp(now / 1000 - 60).isoformat() + "Z"
        reply = lambda id_, model="claude-opus-5-5": json.dumps({"type": "assistant", "timestamp": stamp, "sessionId": "s1", "message": {
            "id": id_, "model": model, "usage": {"input_tokens": 1000000, "output_tokens": 1000000,
                                                  "cache_creation_input_tokens": 0, "cache_read_input_tokens": 0}}}) + "\n"
        f, cache = os.path.join(tmp, "p", "a.jsonl"), os.path.join(tmp, "cache.json")
        os.makedirs(os.path.dirname(f))
        with open(f, "w") as fh:  # one reply saved twice (two content blocks), one Claude-account reply
            fh.write(reply("msg_bdrk_1") + reply("msg_bdrk_1") + reply("msg_01abc"))
        r = collect(os.path.join(tmp, "p"), cache, now)
        assert r["week"]["cost"] == 24.0 and r["today"]["tokens"] == 2000000 and r["sessions"] == 1, r
        with open(f, "a") as fh:  # a new reply, then half a line still being written
            fh.write(reply("msg_bdrk_2", "claude-sonnet-5-6") + '{"type":"assis')
        r = collect(os.path.join(tmp, "p"), cache, now)
        assert r["week"]["cost"] == 36.0, r
        with open(f, "a") as fh:  # the half line finishes as a Bedrock reply
            fh.write('tant","timestamp":"%s","sessionId":"s1","message":{"id":"msg_bdrk_3","model":"claude-haiku-5-5","usage":{"input_tokens":1000000}}}\n' % stamp)
        r = collect(os.path.join(tmp, "p"), cache, now)
        assert abs(r["week"]["cost"] - 36.1) < 1e-9, r
        print("ok")


if __name__ == "__main__":
    if "--test" in sys.argv:
        test()
    else:
        print(json.dumps(collect(os.path.expanduser("~/.claude/projects"),
                                 os.path.expanduser("~/.cache/agent-usage/bedrock.json"), time.time() * 1000)))
