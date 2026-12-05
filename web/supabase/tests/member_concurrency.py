"""Race invitation transactions in a migrated, disposable local PostgreSQL database.

Run ``python3 web/supabase/tests/member_concurrency.py`` with standard libpq
settings pointing to the test database and a role that owns the migrations.
"""

from concurrent.futures import ThreadPoolExecutor
import json
import os
import subprocess
import time
from uuid import uuid4


PSQL = ["psql", "-XqAt", "-v", "ON_ERROR_STOP=1"]
CIRCLE = uuid4()
SPONSOR, RECIPIENT, THIRD, FOURTH = (uuid4() for _ in range(4))
USERS = (SPONSOR, RECIPIENT, THIRD, FOURTH)


def execute(sql, session="member-concurrency"):
    return subprocess.run(
        PSQL,
        input=sql,
        text=True,
        capture_output=True,
        timeout=12,
        env={**os.environ, "PGAPPNAME": session},
        check=False,
    )


def query(sql):
    result = execute(sql)
    if result.returncode:
        raise AssertionError("Fixture or verification SQL failed")
    return result.stdout.strip()


def email(user):
    return f"synthetic-{user.hex}@example.test"


def call(actor, route, body):
    path = "ARRAY[" + ",".join(f"'{part}'" for part in route.split("/")) + "]"
    payload = json.dumps(body).replace("'", "''")
    return f"""
        begin;
        set local "request.jwt.claim.sub" = '{actor}';
        set local "request.jwt.claims" = '{{"sub":"{actor}","role":"authenticated"}}';
        select (public.sc_api('POST', {path}, '{payload}'::jsonb, '{uuid4()}')->'data')::text;
        commit;
    """


def issued(recipient):
    return call(SPONSOR, "invites", {
        "circleId": str(CIRCLE), "recipientEmail": email(recipient), "knows": True, "attributionConsent": True,
    })


def race(first, second):
    sessions = [f"member-race-{uuid4().hex[:16]}" for _ in range(2)]
    with subprocess.Popen(PSQL, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True) as gate:
        assert gate.stdin is not None and gate.stdout is not None
        gate.stdin.write(f"begin; select 1 from public.circles where id='{CIRCLE}' for update;\n")
        gate.stdin.flush()
        assert gate.stdout.readline().strip() == "1", "Could not lock the fixture circle"
        with ThreadPoolExecutor(max_workers=2) as pool:
            work = [pool.submit(execute, sql, name) for sql, name in zip((first, second), sessions)]
            try:
                deadline = time.monotonic() + 5
                names = ",".join(f"'{name}'" for name in sessions)
                while query(f"select count(*) from pg_stat_activity where application_name in ({names}) and wait_event_type='Lock';") != "2":
                    assert time.monotonic() < deadline, "Both transactions must contend on the circle lock"
                    time.sleep(0.025)
            finally:
                gate.stdin.write("rollback;\n\\q\n")
                gate.stdin.flush()
            return [job.result() for job in work]


def winner(results, expected_conflict):
    succeeded = [result for result in results if result.returncode == 0]
    rejected = [result for result in results if result.returncode != 0]
    assert len(succeeded) == len(rejected) == 1, "Exactly one competing write must commit"
    assert f"ERROR:  {expected_conflict}" in rejected[0].stderr, "Unexpected database conflict"
    return json.loads(succeeded[0].stdout)


def main():
    if os.environ.get("PGHOST", "").split(",")[0] not in ("", "localhost", "127.0.0.1", "::1") and not os.environ["PGHOST"].startswith("/"):
        raise RuntimeError("Use a disposable local PostgreSQL database")
    users = ",".join(f"'{user}'" for user in USERS)
    rows = ",".join(f"('{user}','{email(user)}',now())" for user in USERS)
    try:
        query(f"""
            begin;
            insert into auth.users(id,email,email_confirmed_at) values {rows};
            insert into public.circles(id,name,is_demo) values ('{CIRCLE}','Synthetic concurrency fixture',true);
            insert into public.creator_cards(user_id,display_name,bio,city,niche_tags,stage,strength_tags,need_tags,card_share)
              select id,'Synthetic creator','Concurrency test fixture','Toronto',array['test'],'building',array['editing'],array['writing'],true
              from auth.users where id in ({users});
            insert into public.creator_settings(user_id,profile_complete) select id,true from auth.users where id in ({users});
            insert into public.memberships(circle_id,user_id,path,status,admitted_at)
              values ('{CIRCLE}','{SPONSOR}','founding','admitted',now());
            commit;
        """)
        original = json.loads(query(issued(RECIPIENT)))
        winner(race(issued(THIRD), issued(FOURTH)), "cap_exhausted")
        rotate = f"invites/{original['inviteId']}/reissue"
        assert str(original["inviteId"]) in query(f"select id from public.invites where circle_id='{CIRCLE}' and status='issued';")
        rotated = winner(race(call(SPONSOR, rotate, {"expectedStatus": "issued"}),
                              call(SPONSOR, rotate, {"expectedStatus": "issued"})), "state_conflict")
        redeem = {"token": rotated["token"], "knows": True, "attributionConsent": True}
        results = race(call(RECIPIENT, "invites/redeem", redeem), call(RECIPIENT, "invites/redeem", redeem))
        assert all(result.returncode == 0 for result in results), "Both redemption retries must succeed"
        memberships = [json.loads(result.stdout) for result in results]
        assert memberships[0] == memberships[1] and memberships[0]["status"] == "admitted", "Retries must return one admission"
        assert query(f"select used || '/' || reserved from public.sc_member_invite_counts('{CIRCLE}','{SPONSOR}',clock_timestamp());") == "1/1"
        assert query(f"select count(*) from public.sponsorships where circle_id='{CIRCLE}';") == "1"
        assert query(f"select count(*) from public.known_connections where circle_id='{CIRCLE}' and status='active';") == "1"
        print("Concurrent issue, rotation and redemption passed.")
    finally:
        query(f"""
            begin;
            delete from public.known_connections where circle_id='{CIRCLE}';
            delete from public.sponsorships where circle_id='{CIRCLE}';
            delete from public.invites where circle_id='{CIRCLE}';
            delete from public.memberships where circle_id='{CIRCLE}';
            delete from public.audit_events where circle_id='{CIRCLE}';
            delete from public.mutation_receipts where actor_id in ({users});
            delete from public.creator_settings where user_id in ({users});
            delete from public.creator_cards where user_id in ({users});
            delete from public.circles where id='{CIRCLE}';
            delete from auth.users where id in ({users});
            commit;
        """)


if __name__ == "__main__":
    main()
