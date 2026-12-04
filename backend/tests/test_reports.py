import io

from openpyxl import load_workbook

from app.models import Role
from tests.conftest import login
from tests.test_uploads import SALES_HEADER, admin_headers, sale, upload, xlsx


def test_table_to_xlsx(client, make_user):
    h = admin_headers(client, make_user)
    body = {"file_name": "الملخص_الشهري_نوفمبر_2026", "title": "الملخص الشهري", "subtitle": "1–20 نوفمبر", "rtl": True,
            "groups": [{"label": "", "span": 1}, {"label": "Total sales", "span": 2}],
            "columns": ["الفرع", "المبيعات", "الإنجاز"], "kinds": ["text", "num", "pct"],
            "rows": [["سموحة", 1200.4, 87.5], ["الإجمالي", 1200.4, None]], "total_last": True}
    r = client.post("/reports/xlsx", json=body, headers=h)
    assert r.status_code == 200 and "filename*=UTF-8''" in r.headers["content-disposition"]
    ws = load_workbook(io.BytesIO(r.content)).active
    assert ws.sheet_view.rightToLeft and ws["A1"].value == "الملخص الشهري"
    assert [c.value for c in ws[5]] == ["الفرع", "المبيعات", "الإنجاز"]
    assert ws["C6"].value == 0.875 and ws["C6"].number_format == "0%" and ws["A7"].font.bold
    assert client.post("/reports/xlsx", json=body).status_code == 401


def test_files_kept_and_downloaded_again(client, make_user):
    h = admin_headers(client, make_user)
    body = {"file_name": "Custom_Last_month", "title": "Custom report", "columns": ["Branch"], "kinds": ["text"],
            "rows": [["B1"]], "custom": True}
    first = client.post("/reports/xlsx", json=body, headers=h).content
    r = client.get("/reports/files", headers=h).json()
    assert r["week"] == 1 and len(r["week_at"]) == 1 and r["files"][0]["name"] == "Custom_Last_month.xlsx" and r["files"][0]["custom"]
    again = client.get(f"/reports/files/{r['files'][0]['id']}", headers=h)
    assert again.content == first
    make_user("77", Role.owner)
    other = {"Authorization": "Bearer " + login(client, "77").json()["access_token"]}
    assert client.get("/reports/files", headers=other).json()["files"] == []
    assert client.get(f"/reports/files/{r['files'][0]['id']}", headers=other).status_code == 404


def test_overview_through_and_day(client, make_user):
    h = admin_headers(client, make_user)
    upload(client, h, "sales", xlsx([sale("B1", "2026/10/30", "1", 70), sale("B1", "2026/11/02", "2", 50)], SALES_HEADER))
    r = client.get("/sales/overview?period=month&through=2026-10-31", headers=h).json()
    assert r["through"] == "2026-10-31" and r["period"]["key"] == "2026-10" and r["period"]["elapsed"] == 31
    assert [b["lines"]["total"]["sales"] for b in r["branches"] if b["name"] == "B1"] == [70.0]
    d = client.get("/sales/overview?period=day", headers=h).json()
    assert d["period"]["start"] == d["period"]["end"] == "2026-11-02" and d["period"]["days"] == 30 and d["period"]["elapsed"] == 1
    assert [b["lines"]["total"]["sales"] for b in d["branches"] if b["name"] == "B1"] == [50.0]


def test_schedule_runs_once(client, make_user, monkeypatch):
    import datetime as dt
    from app.routers import reports
    h = admin_headers(client, make_user)
    today = dt.date(2026, 12, 2)  # a Wednesday
    monkeypatch.setattr(reports, "_today", lambda: today)
    r = client.put("/reports/schedules/month", json={"on": True}, headers=h).json()
    # Turned on after the 1st: the first file is for December, made on 1 January.
    assert r["schedules"] == [{"report": "month", "next": "2027-01-01", "due": None, "through": None}]
    client.put("/reports/schedules/quarter", json={"on": True}, headers=h)
    today = dt.date(2027, 1, 3)  # Sunday
    s = {x["report"]: x for x in client.get("/reports/schedules", headers=h).json()["schedules"]}
    assert s["month"]["due"] == "2027-01-01" and s["month"]["through"] == "2026-12-31"
    assert s["quarter"]["due"] == "2027-01-03" and s["quarter"]["through"] == "2027-01-02"
    body = {"file_name": "Monthly_Summary_December_2026", "title": "Monthly summary", "columns": ["Branch"], "kinds": ["text"],
            "rows": [["B1"]], "schedule": {"report": "month", "run": "2027-01-01"}}
    assert client.post("/reports/xlsx", json=body, headers=h).status_code == 200
    assert client.post("/reports/xlsx", json=body, headers=h).status_code == 409  # a second tab
    assert len(client.get("/reports/files", headers=h).json()["files"]) == 1
    s = {x["report"]: x for x in client.get("/reports/schedules", headers=h).json()["schedules"]}
    assert s["month"]["due"] is None and s["month"]["next"] == "2027-02-01" and s["quarter"]["due"] == "2027-01-03"
    r = client.put("/reports/schedules/quarter", json={"on": False}, headers=h).json()
    assert [x["report"] for x in r["schedules"]] == ["month"]
    body["schedule"] = {"report": "quarter", "run": "2027-01-03"}
    assert client.post("/reports/xlsx", json=body, headers=h).status_code == 409  # switched off


def test_table_to_pdf(client, make_user):
    h = admin_headers(client, make_user)
    body = {"file_name": "الملخص_الشهري_نوفمبر_2026", "title": "الملخص الشهري", "subtitle": "⁦1–20 نوفمبر⁩", "rtl": True,
            "groups": [{"label": "", "span": 1}, {"label": "الإجمالي", "span": 2}],
            "columns": ["الفرع", "المبيعات", "الإنجاز"], "kinds": ["text", "num", "pct"],
            "rows": [["سموحة", 1200.4, -12.5], ["الإجمالي", 1200.4, None]], "total_last": True}
    r = client.post("/reports/pdf", json=body, headers=h)
    assert r.status_code == 200 and r.headers["content-type"] == "application/pdf" and r.content.startswith(b"%PDF")
    assert "filename*=UTF-8''" in r.headers["content-disposition"] and 'filename="report.pdf"' in r.headers["content-disposition"]
    f = client.get("/reports/files", headers=h).json()["files"][0]
    assert f["name"] == "الملخص_الشهري_نوفمبر_2026.pdf" and f["size"] == len(r.content)
    again = client.get(f"/reports/files/{f['id']}", headers=h)
    assert again.content == r.content and again.headers["content-type"] == "application/pdf"
    assert client.post("/reports/pdf", json=body).status_code == 401
