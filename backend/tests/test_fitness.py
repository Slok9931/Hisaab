from datetime import UTC, datetime, timedelta
from uuid import uuid4

from tests.test_tasks import me, person  # noqa: F401

TODAY = datetime.now(UTC).date()
BENCH = {"name": "Bench press", "sets": [{"weight": 62.5, "reps": 8}, {}]}
ROTI = {"meal": "lunch", "name": "Roti", "quantity": 2, "unit": "piece", "kcal": 220, "protein": 7}


def put(client, path, status=204, **body):
    response = client.put(f"/api/fitness/{path}", json=body)
    assert response.status_code == status, response.text


def everything(client):
    response = client.get("/api/fitness")
    assert response.status_code == 200, response.text
    return response.json()


def test_nothing_yet(me):  # noqa: F811
    assert everything(me) == {
        "workouts": [],
        "routines": [],
        "food": [],
        "weights": {},
        "goals": {"kcal": None, "protein": None},
    }


def test_workouts(me):  # noqa: F811
    first, second = uuid4().hex, uuid4().hex
    run = {"name": "Running", "kind": "time", "sets": [{"seconds": 1200, "km": 3.2}]}
    put(me, f"workouts/{first}", day=str(TODAY), name=" Push ", exercises=[BENCH])
    put(me, f"workouts/{first}", day=str(TODAY), name="Push", exercises=[BENCH, run], note="Good")
    put(me, f"workouts/{second}", day=str(TODAY - timedelta(days=2)), name="Legs", exercises=[])
    push, legs = everything(me)["workouts"]
    assert (push["id"], push["name"], push["note"], legs["name"]) == (first, "Push", "Good", "Legs")
    assert push["exercises"][0]["sets"] == [
        {"weight": 62.5, "reps": 8, "seconds": None, "km": None},
        {"weight": None, "reps": None, "seconds": None, "km": None},
    ]
    assert push["exercises"][1]["sets"][0]["km"] == 3.2
    for _ in range(2):
        assert me.delete(f"/api/fitness/workouts/{first}").status_code == 204
    assert [w["id"] for w in everything(me)["workouts"]] == [second]


def test_routines_food_weight_and_goals(me):  # noqa: F811
    routine, food = uuid4().hex, uuid4().hex
    put(me, f"routines/{routine}", name="Push", exercises=[{"name": "Bench press", "sets": 4}])
    put(me, f"food/{food}", day=str(TODAY), **ROTI)
    put(me, f"weights/{TODAY}", kg=70.4)
    put(me, f"weights/{TODAY}", kg=70.2)
    put(me, "goals", kcal=2200, protein=120)
    put(me, "goals", kcal=2300)
    shown = everything(me)
    assert shown["routines"][0]["exercises"] == [{"name": "Bench press", "kind": "reps", "sets": 4}]
    assert shown["food"][0] == ROTI | {"id": food, "day": str(TODAY), "carbs": None, "fat": None}
    assert shown["weights"] == {str(TODAY): 70.2}
    assert shown["goals"] == {"kcal": 2300, "protein": None}
    put(me, f"weights/{TODAY}", kg=None)
    assert me.delete(f"/api/fitness/routines/{routine}").status_code == 204
    assert me.delete(f"/api/fitness/food/{food}").status_code == 204
    shown = everything(me)
    assert (shown["routines"], shown["food"], shown["weights"]) == ([], [], {})


def test_refuses_nonsense(me):  # noqa: F811
    new = f"workouts/{uuid4().hex}"
    put(me, "workouts/x", 422, day=str(TODAY), name="Push", exercises=[])
    put(me, new, 422, day=str(TODAY), name=" ", exercises=[])
    put(me, new, 422, day=str(TODAY + timedelta(days=5)), name="Push", exercises=[])
    put(me, new, 422, day="2001-01-01", name="Push", exercises=[])
    negative = {"name": "Squat", "sets": [{"weight": -5, "reps": 3}]}
    put(me, new, 422, day=str(TODAY), name="Push", exercises=[negative])
    put(me, f"food/{uuid4().hex}", 422, day=str(TODAY), **ROTI | {"kcal": -1})
    put(me, f"food/{uuid4().hex}", 422, day=str(TODAY), **ROTI | {"meal": "brunch"})
    put(me, f"weights/{TODAY}", 422, kg=5)
    put(me, "goals", 422, kcal=300)
    assert me.delete(f"/api/fitness/goals/{uuid4().hex}").status_code == 422
    assert everything(me)["workouts"] == []


def test_limits(me):  # noqa: F811
    for _ in range(10):
        put(me, f"workouts/{uuid4().hex}", day=str(TODAY), name="Push", exercises=[])
    put(me, f"workouts/{uuid4().hex}", 400, day=str(TODAY), name="Push", exercises=[])
    yesterday = str(TODAY - timedelta(days=1))
    put(me, f"workouts/{uuid4().hex}", day=yesterday, name="Push", exercises=[])


def test_private(app, client, me):  # noqa: F811
    workout = uuid4().hex
    put(me, f"workouts/{workout}", day=str(TODAY), name="Push", exercises=[BENCH])
    other = person(app, "other@example.com")
    assert everything(other)["workouts"] == []
    put(other, f"workouts/{workout}", 404, day=str(TODAY), name="Mine", exercises=[])
    assert other.delete(f"/api/fitness/workouts/{workout}").status_code == 404
    assert everything(me)["workouts"][0]["name"] == "Push"
    refused = me.delete(f"/api/fitness/workouts/{workout}", headers={"X-Requested-With": ""})
    assert refused.status_code == 403
    client.cookies.clear()
    assert client.get("/api/fitness").status_code == 401


def test_ticks_the_gym_habit(app, me):  # noqa: F811
    def add_habit(name, goal=1):
        body = {"name": name, "icon": "sport", "colour": "orange", "goal": goal, "timezone": "UTC"}
        response = me.post("/api/habits", json=body)
        assert response.status_code == 201, response.text
        return response.json()["id"]

    def marks():
        return {h["name"]: h["marks"] for h in me.get("/api/habits").json()}

    def save(item, day=TODAY, exercises=(BENCH,)):
        put(me, f"workouts/{item}", day=str(day), name="Push", exercises=list(exercises))

    first, second, yesterday = uuid4().hex, uuid4().hex, TODAY - timedelta(days=1)
    save(first)  # Without such a habit, it is only a workout.
    add_habit("Gymkhana")
    gym = add_habit("Morning gym", goal=2)
    save(second, exercises=[{"name": "Squat", "sets": [{}]}])
    assert marks()["Morning gym"] == {}  # Nothing was done yet.
    save(second)
    assert marks() == {"Gymkhana": {}, "Morning gym": {str(TODAY): 2}}

    # Taken back by hand, it stays that way.
    me.put(f"/api/habits/{gym}/marks", json={"marks": {str(TODAY): 0}})
    save(second)
    assert marks()["Morning gym"] == {}

    save(second, day=yesterday)
    assert marks()["Morning gym"] == {str(yesterday): 2}
    save(first, day=yesterday)
    me.delete(f"/api/fitness/workouts/{second}")
    assert marks()["Morning gym"] == {str(yesterday): 2}  # The other one is still there.

    # What was ticked by hand isn't the workout's to take back.
    me.put(f"/api/habits/{gym}/marks", json={"marks": {str(TODAY): 2}})
    save(second)
    me.delete(f"/api/fitness/workouts/{second}")
    me.delete(f"/api/fitness/workouts/{first}")
    assert marks()["Morning gym"] == {str(TODAY): 2}


def test_ticks_only_your_own_habit(app, me):  # noqa: F811
    other = person(app, "other@example.com")
    body = {"name": "Gym", "icon": "sport", "colour": "orange", "goal": 1, "timezone": "UTC"}
    assert other.post("/api/habits", json=body).status_code == 201
    put(me, f"workouts/{uuid4().hex}", day=str(TODAY), name="Push", exercises=[BENCH])
    assert other.get("/api/habits").json()[0]["marks"] == {}
