from datetime import UTC, datetime
from uuid import uuid4

from tests.conftest import HEADERS
from tests.test_tasks import me, person  # noqa: F401

TODAY = str(datetime.now(UTC).date())
ROTI = {"date": TODAY, "meal": "lunch", "name": "Roti", "quantity": 2, "kcal": 220, "protein": 7}


def new_token(client):
    response = client.post("/api/token", headers=HEADERS)
    assert response.status_code == 201, response.text
    return {"Authorization": f"Bearer {response.json()['token']}"}


def test_the_token_is_made_replaced_and_revoked(me):  # noqa: F811
    assert me.get("/api/token").json() is None
    first = new_token(me)
    assert me.get(f"/api/v1/days/{TODAY}", headers=first).status_code == 200
    info = me.get("/api/token").json()
    assert info["used_at"] and "token" not in info and "hash" not in info
    second = new_token(me)
    assert me.get(f"/api/v1/days/{TODAY}", headers=first).status_code == 401
    assert me.delete("/api/token", headers=HEADERS).status_code == 204
    assert me.get(f"/api/v1/days/{TODAY}", headers=second).status_code == 401


def test_being_signed_in_is_not_enough(me):  # noqa: F811
    assert me.post("/api/v1/food", json=ROTI, headers=HEADERS).status_code == 401
    other_site = {"X-Requested-With": ""}
    assert me.post("/api/token", headers=other_site).status_code == 403


def test_food_and_the_day(me):  # noqa: F811
    token = new_token(me)
    me.cookies.clear()
    assert me.get("/api/token").status_code == 401  # The token can't manage itself.
    item = uuid4().hex
    for kcal in (200, 220):  # The second replaces the first.
        added = me.post("/api/v1/food", json=ROTI | {"id": item, "kcal": kcal}, headers=token)
        assert added.status_code == 201, added.text
    dal = {"date": TODAY, "meal": "dinner", "name": "Dal", "kcal": 150}
    assert me.post("/api/v1/food", json=dal, headers=token).status_code == 201
    day = me.get(f"/api/v1/days/{TODAY}", headers=token).json()
    assert day["totals"] == {"kcal": 370, "protein": 7, "carbs": 0, "fat": 0}
    assert [e["name"] for e in day["entries"]] == ["Roti", "Dal"]
    for wrong in ({"meal": "brunch"}, {"protien": 3}, {"date": "2001-01-01"}, {"kcal": -1}):
        assert me.post("/api/v1/food", json=ROTI | wrong, headers=token).status_code == 422


def test_moving_a_job(me):  # noqa: F811
    job = me.post("/api/jobs", json={"company": "Infosys"}, headers=HEADERS).json()
    token = new_token(me)
    assert me.get("/api/v1/jobs", headers=token).json() == [
        {"id": job["id"], "company": "Infosys", "role": "", "stage": "saved"}
    ]
    moved = me.patch(f"/api/v1/jobs/{job['id']}", json={"stage": "applied"}, headers=token)
    assert moved.json()["stage"] == "applied", moved.text
    saved = me.get("/api/jobs").json()[0]
    assert (saved["company"], saved["applied_on"] is not None) == ("Infosys", True)
    assert saved["timeline"][-1]["stage"] == "applied"
    wrong = me.patch(f"/api/v1/jobs/{job['id']}", json={"stage": "hired"}, headers=token)
    assert wrong.status_code == 422
    assert me.patch("/api/v1/jobs/none", json={"stage": "offer"}, headers=token).status_code == 404


def test_one_person_cannot_reach_another(app, me):  # noqa: F811
    job = me.post("/api/jobs", json={"company": "Infosys"}, headers=HEADERS).json()
    mine = new_token(me)
    item = uuid4().hex
    me.post("/api/v1/food", json=ROTI | {"id": item}, headers=mine)
    app.state.oauth.google.email = "other@example.com"
    me.get("/api/auth/callback", follow_redirects=False)
    theirs = new_token(me)
    assert me.get("/api/v1/jobs", headers=theirs).json() == []
    assert me.get(f"/api/v1/days/{TODAY}", headers=theirs).json()["entries"] == []
    assert me.post("/api/v1/food", json=ROTI | {"id": item}, headers=theirs).status_code == 404
    move = me.patch(f"/api/v1/jobs/{job['id']}", json={"stage": "offer"}, headers=theirs)
    assert move.status_code == 404
