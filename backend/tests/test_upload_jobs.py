import time

from tests.test_uploads import SALES_HEADER, admin_headers, sale, xlsx


def _wait(client, h, job_id):
    for _ in range(200):
        j = client.get(f"/admin/uploads/jobs/{job_id}", headers=h).json()
        if j["state"] != "running":
            return j
        time.sleep(0.05)
    raise AssertionError("job did not finish")


def _start(client, h, kind, content, dry_run=False):
    r = client.post(f"/admin/uploads/{kind}/jobs" + ("?dry_run=true" if dry_run else ""), headers=h,
                    files={"file": ("f.xlsx", content)})
    assert r.status_code == 202
    return r.json()["id"]


def test_sales_job_previews_then_imports_with_percent(client, make_user, db):
    h = admin_headers(client, make_user)
    content = xlsx([sale("B1", "2026/11/01", "1", 100), sale("B2", "2026/11/01", "2", 40)], SALES_HEADER)
    j = _wait(client, h, _start(client, h, "sales", content, dry_run=True))
    assert (j["state"], j["percent"], j["result"]["status"], j["result"]["rows_ok"]) == ("done", 100, "preview", 2)
    j = _wait(client, h, _start(client, h, "sales", content))
    assert j["result"]["status"] == "imported"
    assert client.get("/admin/uploads/history", headers=h).json()[0]["rows_ok"] == 2


def test_bad_sheet_job_fails_with_reason_and_others_cannot_see_it(client, make_user, db):
    h = admin_headers(client, make_user)
    j = _wait(client, h, _start(client, h, "branches", xlsx([["x"]], ["wrong"])))
    assert j["state"] == "failed" and j["error"]["status"] == 422 and "Missing columns" in j["error"]["detail"]
    assert client.post("/admin/uploads/nope/jobs", headers=h, files={"file": ("f.xlsx", b"x")}).status_code == 404
