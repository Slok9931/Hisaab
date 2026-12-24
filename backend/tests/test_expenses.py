from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app.expenses import months_back
from tests.test_tasks import me, person  # noqa: F401

TODAY = datetime.now(UTC).date()
MONTH = f"{TODAY:%Y-%m}"


def book(client, month=MONTH):
    response = client.get(f"/api/expenses/months/{month}")
    assert response.status_code == 200, response.text
    return response.json()


def add(client, amount=25000, **fields):
    body = {"amount": amount, "category": "food", "day": str(TODAY)} | fields
    response = client.post("/api/expenses/entries", json=body)
    assert response.status_code == 201, response.text
    return response.json()


def test_needs_sign_in_and_app_header(app, client):
    assert TestClient(app).get(f"/api/expenses/months/{MONTH}").status_code == 401
    assert TestClient(app).get("/api/expenses/export").status_code == 401
    mine = person(app)
    body = {"amount": 1, "category": "food", "day": str(TODAY)}
    headers = {"X-Requested-With": ""}
    assert mine.post("/api/expenses/entries", json=body, headers=headers).status_code == 403


def test_add_change_and_delete(me):  # noqa: F811
    entry = add(me, note="  Lunch   with Asha ", method="upi")
    assert (entry["note"], entry["kind"]) == ("Lunch with Asha", "expense")
    path = f"/api/expenses/entries/{entry['id']}"
    assert me.patch(path, json={"amount": 30050}).json()["note"] == "Lunch with Asha"
    assert me.patch(path, json={"kind": "income"}).status_code == 422  # Food isn't income.
    assert me.patch(path, json={"day": None}).status_code == 422
    assert me.patch(path, json={"kind": "income", "category": "refund"}).status_code == 200
    assert book(me)["entries"][0]["amount"] == 30050
    assert me.delete(path).status_code == 204
    assert book(me)["entries"] == []


def test_a_deleted_one_that_repeats_can_be_brought_back(app, client):
    mine = person(app)
    entry = add(mine, repeat="monthly")
    mine.delete(f"/api/expenses/entries/{entry['id']}")
    assert add(mine, rule_id=entry["rule_id"])["rule_id"] == entry["rule_id"]
    assert len(book(mine)["rules"]) == 1
    assert add(person(app, "other@example.com"), rule_id=entry["rule_id"])["rule_id"] is None


@pytest.mark.parametrize(
    "fields",
    [
        {"amount": 0},
        {"amount": -5},
        {"amount": 1.5},
        {"category": "salary"},
        {"category": "nothing"},
        {"day": "1890-01-01"},
        {"method": "gold"},
        {"repeat": "daily"},
        {"timezone": "Mars/Base", "repeat": "monthly"},
        {"note": "x" * 201},
    ],
)
def test_invalid_details_are_rejected(me, fields):  # noqa: F811
    body = {"amount": 100, "category": "food", "day": str(TODAY)} | fields
    assert me.post("/api/expenses/entries", json=body).status_code == 422


def test_a_month_with_its_past(me):  # noqa: F811
    for day, amount, category in [
        ("2026-02-28", 100, "food"),
        ("2026-02-28", 50, "food"),
        ("2026-02-10", 70, "bills"),
        ("2026-03-01", 200, "food"),
        ("2026-03-31", 300, "transport"),
        ("2026-04-01", 999, "food"),
        ("2025-04-01", 5, "food"),
        ("2025-03-31", 9, "food"),
    ]:
        add(me, amount, day=day, category=category)
    add(me, 5000, day="2026-03-15", kind="income", category="salary")
    march = book(me, "2026-03")
    assert [e["amount"] for e in march["entries"]] == [300, 5000, 200]
    assert [(p["day"], p["category"], p["amount"]) for p in march["previous"]] == [
        ("2026-02-10", "bills", 70),
        ("2026-02-28", "food", 150),
    ]
    assert len(march["trend"]) == 12
    assert march["trend"][0] == {"month": "2025-04", "income": 0, "spent": {"food": 5}}
    assert march["trend"][-1]["income"] == 5000
    assert march["trend"][-1]["spent"] == {"food": 200, "transport": 300}
    for wrong in ("2026-13", "26-01", "1999-01"):
        assert me.get(f"/api/expenses/months/{wrong}").status_code == 422
    assert months_back(date(2026, 12, 1), -1) == date(2027, 1, 1)


def test_what_repeats_is_added_once_on_its_day(me, monkeypatch):  # noqa: F811
    entry = add(me, day="2026-01-31", category="home", note="Rent", repeat="monthly")
    [rule] = book(me)["rules"]
    assert entry["rule_id"] == rule["id"]
    assert date.fromisoformat(rule["day"]) > TODAY  # Nothing is made up for the past.
    path = f"/api/expenses/rules/{rule['id']}"
    assert me.patch(path, json={"day": str(TODAY - timedelta(days=3))}).status_code == 422
    me.patch(path, json={"day": str(TODAY), "amount": 1200, "repeat": "weekly"})
    for _ in range(2):
        rents = [e for e in book(me)["entries"] if e["rule_id"]]
        assert [(e["day"], e["amount"]) for e in rents] == [(str(TODAY), 1200)]
    assert book(me)["rules"][0]["day"] == str(TODAY + timedelta(days=7))

    class Later(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime.now(tz) + timedelta(days=15)

    monkeypatch.setattr("app.expenses.datetime", Later)
    book(me)
    monkeypatch.undo()
    assert len(me.post("/api/expenses/search", json={"query": "rent"}).json()) == 4

    assert me.delete(path).status_code == 204
    assert book(me)["rules"] == []
    found = me.post("/api/expenses/search", json={"query": "rent"}).json()
    assert len(found) == 4 and not any(e["rule_id"] for e in found)


def test_own_categories_and_budgets(me):  # noqa: F811
    details = {"kind": "expense", "name": " Dog ", "icon": "pet", "colour": "brown"}
    dog = me.post("/api/expenses/categories", json=details).json()
    assert (dog["name"], dog["own"]) == ("Dog", True)
    entry = add(me, category=dog["id"], repeat="yearly")
    for category in (dog["id"], "food", "all"):
        body = {"category": category, "amount": 500000}
        assert me.put("/api/expenses/budgets", json=body).status_code == 204
    assert me.put("/api/expenses/budgets", json={"category": "salary", "amount": 5}).is_error
    me.put("/api/expenses/budgets", json={"category": "food", "amount": None})
    me.put("/api/expenses/budgets", json={"category": "all", "amount": 700000})
    assert book(me)["budgets"] == {dog["id"]: 500000, "all": 700000}

    path = f"/api/expenses/categories/{dog['id']}"
    assert me.put(path, json=details | {"name": "Pets"}).json()["name"] == "Pets"
    assert me.delete(path).status_code == 204
    after = book(me)
    assert after["budgets"] == {"all": 700000}
    assert after["entries"][0]["id"] == entry["id"]
    assert after["entries"][0]["category"] == after["rules"][0]["category"] == "other"
    assert me.delete("/api/expenses/categories/food").status_code == 404


def test_habits_search_currency_and_export(me):  # noqa: F811
    add(me, 2000, note="Tea")
    add(me, 1500, note="Bus", category="transport")
    add(me, 2500, note="tea", method="cash")
    add(me, 100, note="=1+1")
    habits = book(me)["habits"]
    assert (habits[0]["note"], habits[0]["amount"], habits[0]["count"]) == ("tea", 2500, 2)

    def find(query):
        found = me.post("/api/expenses/search", json={"query": query}).json()
        return sorted(e["note"] for e in found)

    assert find("TEA") == ["Tea", "tea"]
    assert find("transp") == ["Bus"]
    assert find("15") == ["Bus"]
    assert find("%") == [] and find("nan") == [] and find("inf") == []

    assert book(me)["currency"] == "INR"
    assert me.put("/api/expenses/preferences", json={"currency": "USD"}).status_code == 204
    assert me.put("/api/expenses/preferences", json={"currency": "XXX"}).status_code == 422
    assert book(me)["currency"] == "USD"

    lines = me.get("/api/expenses/export").content.decode("utf-8-sig").splitlines()
    assert lines[1] == f"{TODAY},Expense,Food & drinks,Tea,20.00,"
    assert "'=1+1" in lines[4]


def test_people_never_see_or_change_each_others_money(app, me):  # noqa: F811
    entry = add(me, note="Secret", repeat="monthly")
    details = {"kind": "expense", "name": "Dog", "icon": "pet", "colour": "brown"}
    dog = me.post("/api/expenses/categories", json=details).json()
    rule = book(me)["rules"][0]
    other = person(app, "b@example.com")
    theirs = book(other)
    assert not theirs["entries"] and not theirs["rules"] and not theirs["habits"]
    assert not any(c["own"] for c in theirs["categories"])
    assert not any(t["spent"] for t in theirs["trend"])
    assert other.post("/api/expenses/search", json={"query": "secret"}).json() == []
    assert "Secret" not in other.get("/api/expenses/export").text
    for path in (f"entries/{entry['id']}", f"rules/{rule['id']}"):
        assert other.patch(f"/api/expenses/{path}", json={"note": "x"}).status_code == 404
        assert other.delete(f"/api/expenses/{path}").status_code == 404
    assert other.put(f"/api/expenses/categories/{dog['id']}", json=details).status_code == 404
    assert other.delete(f"/api/expenses/categories/{dog['id']}").status_code == 404
    body = {"amount": 1, "category": dog["id"], "day": str(TODAY)}
    assert other.post("/api/expenses/entries", json=body).status_code == 422
