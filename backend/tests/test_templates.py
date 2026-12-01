import io

import pandas as pd

from app.templates import HEADERS
from tests.test_uploads import admin_headers


def test_templates_have_the_upload_headers(client, make_user):
    h = admin_headers(client, make_user)
    for kind, header in HEADERS.items():
        r = client.get(f"/admin/uploads/templates/{kind}", headers=h)
        assert r.status_code == 200 and "attachment" in r.headers["content-disposition"]
        assert list(pd.read_excel(io.BytesIO(r.content)).columns) == header
    assert client.get("/admin/uploads/templates/nope", headers=h).status_code == 404


def test_blank_template_uploads_cleanly(client, make_user):
    h = admin_headers(client, make_user)
    blank = client.get("/admin/uploads/templates/branches", headers=h).content
    r = client.post("/admin/uploads/branches?dry_run=true", headers=h, files={"file": ("b.xlsx", blank)})
    assert r.status_code == 200


def test_sample_previews_with_real_branches(client, make_user):
    h = admin_headers(client, make_user)
    sample = client.get("/admin/uploads/sample/sales", headers=h).content
    r = client.post("/admin/uploads/sales?dry_run=true", headers=h, files={"file": ("sample.xlsx", sample)}).json()
    assert r["status"] == "preview" and r["rows_ok"] == 15 and r["rows_bad"] == 0 and r["unknown_branches"] == []
    assert client.get("/admin/uploads/history", headers=h).json() == []


def test_targets_template_cosmetics_column_is_read(client, make_user, db):
    from sqlalchemy import select
    from app.models import Branch, Target
    from tests.test_uploads import xlsx
    for b in db.scalars(select(Branch)):
        b.code = str(100 + b.id)
    db.commit()
    h = admin_headers(client, make_user)
    body = xlsx([["101", "2026-11", 500000, 40000, 300, 60000, 120]], HEADERS["targets"])
    assert client.post("/admin/uploads/targets", headers=h, files={"file": ("t.xlsx", body)}).status_code == 200
    assert db.query(Target).filter_by(line="cosmetics").one().value == 60000
    assert db.query(Target).filter_by(line="tsf").one().value == 120
