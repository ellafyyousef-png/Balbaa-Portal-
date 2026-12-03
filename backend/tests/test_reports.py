import io

from openpyxl import load_workbook

from tests.test_uploads import admin_headers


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
