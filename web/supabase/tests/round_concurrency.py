"""Exercise authenticated round races against a migrated local test database.

Run with PGHOST pointing to an isolated Unix socket directory, 127.0.0.1,
or ::1, PGPORT and PGDATABASE set, and psql and bun on PATH. The fixture is
synthetic and removed afterward. Use the database's migration-owner role.
"""

import json
import os
from pathlib import Path
import subprocess
from time import monotonic, sleep
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[3]
RUN_ID = uuid4().hex[:12]
PSQL = ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1"]
LOOPBACK_HOSTS = ("127.0.0.1", "::1")
CURATOR, ALICE, BOB, THIRD, CIRCLE, ROUND, CAFE = (str(uuid4()) for _ in range(7))


def sql_literal(value):
    return "'" + str(value).replace("'", "''") + "'"


def db_environment(name):
    env = {**os.environ, "PGAPPNAME": f"round-{RUN_ID}-{name}"}
    # A libpq service profile can override the explicit local target.
    env.pop("PGSERVICE", None)
    return env


def db_raw(statement, name="control", *, check=True):
    return subprocess.run(
        PSQL, input=statement, text=True, capture_output=True, timeout=12,
        env=db_environment(name), check=check,
    )


def db(statement):
    return db_raw(statement).stdout.strip()


def call(actor, method, path, body=None, key=None):
    route = "array[" + ",".join(sql_literal(part) for part in path) + "]"
    payload = sql_literal(json.dumps(body or {}))
    request_id = f"{sql_literal(key or uuid4())}::uuid" if method != "GET" else "null"
    return f"""
        set local role authenticated;
        set local "request.jwt.claim.sub" = '{actor}';
        select public.sc_api('{method}',{route},{payload}::jsonb,{request_id})->'data';
    """


def result_json(output):
    return json.loads(next(line for line in output.splitlines() if line.startswith("{")))


def request(actor, method, path, body=None, key=None):
    statement = call(actor, method, path, body, key)
    return result_json(db(f"begin; {statement} commit;"))


def wait_for(name, wait_event):
    deadline = monotonic() + 3
    while monotonic() < deadline:
        condition = "wait_event_type = 'Lock'" if wait_event == "Lock" else "wait_event = 'PgSleep'"
        if db(f"select count(*) from pg_stat_activity where application_name = 'round-{RUN_ID}-{name}' and {condition}") == "1":
            return
        sleep(0.025)
    raise AssertionError(f"{name} never reached the expected {wait_event} state")


def start_transaction(statement, name):
    process = subprocess.Popen(
        PSQL, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        env=db_environment(name),
    )
    process.stdin.write(statement)
    process.stdin.flush()
    return process


def race(winner, contender, error=None):
    # The first transaction holds the real domain row lock after its operation.
    # The second must enter an observed database lock wait before we commit it.
    first = start_transaction(f"begin; {winner} select pg_sleep(8); commit;\n", "first")
    second = None
    try:
        wait_for("first", "PgSleep")
        second = start_transaction(f"begin; {contender} commit;\n", "second")
        wait_for("second", "Lock")
        first_out, first_err = first.communicate(timeout=10)
        second_out, second_err = second.communicate(timeout=10)
        assert first.returncode == 0, first_err
        if error:
            assert second.returncode != 0 and f"ERROR:  {error}" in second_err, second_err
            return result_json(first_out), None
        assert second.returncode == 0, second_err
        return result_json(first_out), result_json(second_out)
    finally:
        for process in (first, second):
            if process is not None and process.poll() is None:
                process.kill()
                process.wait(timeout=2)


def seed():
    for i, creator in enumerate((CURATOR, ALICE, BOB, THIRD), 1):
        db(f"""
            insert into auth.users(id,email,email_confirmed_at)
                values('{creator}','round-{RUN_ID}-{i}@example.test',clock_timestamp());
            insert into public.creator_cards(user_id,display_name,bio,city,niche_tags,format_tags,stage,strength_tags,need_tags,card_share)
                values('{creator}','Synthetic creator {i}','Synthetic test data','Toronto',array['technology'],array['short_demo'],
                    'building',array['editing'],array['storytelling'],true);
            insert into public.creator_settings(user_id,profile_complete,ai_consent,pair_evidence_consent)
                values('{creator}',true,true,true);
        """)

    db(f"""
        insert into public.circles(id,name,is_demo) values('{CIRCLE}','Synthetic round concurrency fixture',true);
        insert into public.memberships(circle_id,user_id,path,status,admitted_at)
            select '{CIRCLE}',id,'founding','admitted',clock_timestamp() from auth.users
            where id in ('{CURATOR}','{ALICE}','{BOB}','{THIRD}');
        insert into public.curator_roles(circle_id,user_id) values('{CIRCLE}','{CURATOR}');
        insert into public.venues(id,circle_id,name,address,city,source_url,checked_at)
            values('{CAFE}','{CIRCLE}','Synthetic cafe','Synthetic test address','Toronto','https://example.test/cafe',clock_timestamp());
        insert into public.rounds(id,circle_id,starts_at,ends_at,opt_in_cutoff)
            select '{ROUND}','{CIRCLE}',base,base + interval '6 hours',clock_timestamp() + interval '5 minutes'
            from (select date_bin(interval '15 minutes',clock_timestamp(),'2000-01-01Z'::timestamptz)
                + interval '2 hours' as base) t;
    """)
    first, later = json.loads(db(f"""
        select jsonb_build_array(starts_at,starts_at + interval '1 hour') from public.rounds where id = '{ROUND}';
    """))
    entry = {"expectedVersion": 0, "intents": ["conversation"], "slots": [first, later],
             "venueIds": [CAFE], "shareConsent": True}
    request(ALICE, "PUT", ["rounds", ROUND, "entry"], entry)
    request(BOB, "PUT", ["rounds", ROUND, "entry"], entry)
    db(f"update public.rounds set opt_in_cutoff = clock_timestamp() - interval '1 second' where id = '{ROUND}'")
    return later


def cleanup():
    users = ",".join(sql_literal(user) for user in (CURATOR, ALICE, BOB, THIRD))
    matches = f"(select id from public.matches where round_id = '{ROUND}')"
    db(f"""
        begin;
        delete from public.mutation_receipts where actor_id in ({users});
        delete from public.audit_events where circle_id = '{CIRCLE}';
        delete from public.safety_reports where circle_id = '{CIRCLE}';
        delete from public.member_blocks where circle_id = '{CIRCLE}';
        delete from public.match_briefs where match_id in {matches};
        delete from public.match_messages where match_id in {matches};
        delete from public.plan_approvals where match_id in {matches};
        update public.matches set scheduled_version = null,status = 'closed_cancelled' where round_id = '{ROUND}';
        delete from public.proposals where match_id in {matches};
        delete from public.match_members where round_id = '{ROUND}';
        delete from public.matches where round_id = '{ROUND}';
        delete from public.round_runs where round_id = '{ROUND}';
        delete from public.round_entries where round_id = '{ROUND}';
        delete from public.rounds where id = '{ROUND}';
        delete from public.venues where circle_id = '{CIRCLE}';
        delete from public.curator_roles where circle_id = '{CIRCLE}';
        delete from public.memberships where circle_id = '{CIRCLE}';
        delete from public.circles where id = '{CIRCLE}';
        delete from public.creator_settings where user_id in ({users});
        delete from public.creator_cards where user_id in ({users});
        delete from auth.users where id in ({users});
        commit;
    """)


def test():
    later = seed()
    run = ["curator", "rounds", ROUND, "run"]
    body = {"kind": "initial"}
    first_key = uuid4()
    result, duplicate = race(call(CURATOR, "POST", run, body, first_key), call(CURATOR, "POST", run, body))
    assert result == duplicate == request(CURATOR, "POST", run, body, first_key)
    assert len(result["matchIds"]) == 1
    assert db(f"select count(*) from public.match_members where round_id = '{ROUND}' and released_at is null") == "2"
    print("Concurrent initial requests and a same-key replay return one committed allocation")

    replay = db(f"""
        select jsonb_build_object('graph',replay_input,'decision',sc_round_internal.replay(replay_input))
        from public.round_runs where round_id = '{ROUND}' and kind = 'initial';
    """)
    subprocess.run(
        ["bun", "-e", """
          import { deepStrictEqual } from 'node:assert';
          import { replay } from './web/lib/matching/replay';
          const { graph, decision } = JSON.parse(await Bun.stdin.text());
          deepStrictEqual(replay(graph), decision);
        """],
        cwd=ROOT, input=replay, text=True, check=True, timeout=10,
    )
    print("TypeScript replay matches the committed PostgreSQL decision")

    match_id = result["matchIds"][0]
    match = ["matches", match_id]
    assert request(ALICE, "GET", match)["partner"]["userId"] == BOB
    third = db_raw(f"begin; {call(THIRD, 'GET', match)} commit;", check=False)
    assert third.returncode and "ERROR:  not_found" in third.stderr
    for actor, version in ((ALICE, 1), (BOB, 2)):
        request(actor, "POST", match + ["respond"],
                {"expectedVersion": version, "expectedStatus": "offered", "response": "accept"})
    approval_v1 = {"expectedVersion": 1}
    request(ALICE, "POST", match + ["approve"], approval_v1)
    edited, _ = race(
        call(BOB, "POST", match + ["proposals"], {"expectedVersion": 1, "venueId": CAFE, "slotStart": later}),
        call(BOB, "POST", match + ["approve"], approval_v1),
        error="stale_version",
    )
    assert edited["currentVersion"] == 2
    assert request(ALICE, "GET", match)["approvalCount"] == 0
    approval_v2 = {"expectedVersion": 2}
    pending, scheduled = race(
        call(ALICE, "POST", match + ["approve"], approval_v2),
        call(BOB, "POST", match + ["approve"], approval_v2),
    )
    assert pending["status"] == "planning" and scheduled["status"] == "scheduled"
    assert request(ALICE, "GET", match)["scheduledVersion"] == 2
    print("A concurrent edit rejects the old approval, then both new approvals schedule exactly version 2")

    message = {"clientMessageId": str(uuid4()), "text": "Synthetic test message"}
    message_key = uuid4()
    saved = request(ALICE, "POST", match + ["messages"], message, message_key)
    assert request(ALICE, "POST", match + ["messages"], message, message_key) == saved
    assert request(BOB, "GET", match + ["messages"])["messages"] == [saved]
    block = {"circleId": CIRCLE, "subjectId": BOB, "matchId": match_id,
             "category": "safety", "note": "Synthetic block race", "block": True}
    race(
        call(ALICE, "POST", ["reports"], block),
        call(BOB, "POST", match + ["messages"], {**message, "clientMessageId": str(uuid4())}),
        error="not_found",
    )
    assert db(f"select status from public.matches where id = '{match_id}'") == "closed_cancelled"
    assert db(f"select count(*) from public.match_messages where match_id = '{match_id}'") == "1"
    assert db(f"select count(*) from public.match_members where match_id = '{match_id}' and released_at is null") == "0"
    print("Blocking races safely with messaging and atomically releases the pair")


if __name__ == "__main__":
    host = os.environ.get("PGHOST", "")
    address = os.environ.get("PGHOSTADDR", "")
    local_host = (host.startswith("/") and "," not in host) or host in LOOPBACK_HOSTS
    if not local_host or (address and address not in LOOPBACK_HOSTS) or not os.environ.get("PGDATABASE"):
        raise SystemExit("Set PGHOST to a local Unix socket directory, 127.0.0.1, or ::1 and PGDATABASE to the test database")
    try:
        test()
    finally:
        cleanup()
