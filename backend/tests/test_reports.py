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
