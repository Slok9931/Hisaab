"""The icons and colours that categories and sections can have. The web app draws them."""

from typing import Literal

Colour = Literal[
    "blue", "orange", "aqua", "yellow", "magenta", "green", "violet", "red",
    "brown", "slate", "olive", "plum", "grey",
]  # fmt: skip
Icon = Literal[
    "food", "groceries", "transport", "home", "bills", "shopping", "health", "fun", "travel",
    "education", "personal", "gift", "other", "salary", "business", "invest", "refund", "pet",
    "baby", "sport", "phone", "coffee", "fuel", "music", "tools", "book", "heart", "star",
    # For sections of tasks
    "folder", "work", "idea", "code", "people", "goal", "nature", "laptop", "call", "mail",
    "calendar", "clock", "write", "list", "exam", "research", "project", "talk", "sleep", "camera",
    "game", "art", "award", "flag",
    # For habits
    "water", "walk", "calm",
]  # fmt: skip
