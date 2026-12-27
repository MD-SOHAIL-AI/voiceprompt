"""How much was dictated each day. Counts only, on this computer, never any text.

One record answers everything: today's words, streaks, personal bests, the year
in pictures and what each cloud provider was asked to do.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta
import json
from pathlib import Path
import threading
import uuid

TYPING_SPEED = 40  # Words a minute. Saved time is measured against this.
KEEP_DAYS = 1100
RESTS_A_WEEK = 2  # Days off in any seven that do not end a streak.
STREAKS = (3, 7, 14, 30, 50, 100, 200, 365, 500, 1000)
WORDS = (1_000, 5_000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000)
# Themes that come with use. Everything else was always free, and stays so.
REWARDS = (("lantern", "streak", 3), ("prism", "words", 2_500), ("comet", "streak", 7), ("umbra", "words", 10_000))
UNITS = ("requests", "tokens", "seconds")
# Cloud use is kept in half hours, because a provider's day can begin at any
# hour here, and India's own midnight falls on a half hour.
SLOT = 1800


def saved_seconds(words: float, seconds: float) -> float:
    return max(0.0, words / TYPING_SPEED * 60 - seconds)


def _day(value) -> dict:
    """One day as it is kept. Anything unreadable counts as nothing."""
    value = value if isinstance(value, dict) else {}

    def number(name, kind=int):
        try:
            return max(kind(0), kind(value.get(name, 0)))
        except (TypeError, ValueError, OverflowError):
            return kind(0)
    hours = value.get("hours")
    hours = [max(0, item) if type(item) is int else 0 for item in hours] if isinstance(hours, list) and len(hours) == 24 else [0] * 24
    apps = {name[:60]: count for name, count in (value.get("apps") or {}).items() if type(count) is int and count > 0} if isinstance(value.get("apps"), dict) else {}
    return {"words": number("words"), "recordings": number("recordings"), "seconds": number("seconds", float),
            "longest": number("longest"), "hours": hours, "apps": apps}


def _uses(value) -> dict[int, dict[str, dict]]:
    found = {}
    for slot, providers in value.items() if isinstance(value, dict) else ():
        if str(slot).isdigit() and isinstance(providers, dict):
            found[int(slot)] = {str(name)[:40]: {unit: amounts[unit] for unit in UNITS if type(amounts.get(unit)) in (int, float) and amounts[unit] > 0}
                                for name, amounts in providers.items() if isinstance(amounts, dict)}
    return found


def streaks(active: set[date], today: date) -> dict:
    """The current and best run. Two days off in any seven are rest, not a break."""
    def follows(run: list[date], day: date) -> bool:
        missed = [run[-1] + timedelta(days=step) for step in range(1, (day - run[-1]).days)]
        if len(missed) > RESTS_A_WEEK:
            return False
        days = set(run)
        window = [day - timedelta(days=step) for step in range(1, 7)]
        return sum(other not in days and other > run[0] for other in window) <= RESTS_A_WEEK

    runs: list[list[date]] = []
    for day in sorted(day for day in active if day <= today):
        if runs and follows(runs[-1], day):
            runs[-1].append(day)
        else:
            runs.append([day])
    run = runs[-1] if runs else []
    # Today is still open, so it never counts as missed.
    alive = bool(run) and (run[-1] == today or follows(run, today))
    days = set(run)
    rests = sum(today - timedelta(days=step) not in days and today - timedelta(days=step) > run[0] for step in range(1, 7)) if alive else 0
    return {"current": len(run) if alive else 0, "best": max(map(len, runs), default=0),
            "runs": [[run[0].isoformat(), run[-1].isoformat(), len(run)] for run in runs if len(run) > 1], "since": run[0].isoformat() if alive else "",
            "restsLeft": max(0, RESTS_A_WEEK - rests), "today": today in active}


class Stats:
    def __init__(self, path: Path, *, now=datetime.now) -> None:
        self.path, self._now = path, now
        self._lock = threading.RLock()
        self._days: dict[str, dict] | None = None
        self._streak = None
        self._use: dict[int, dict[str, dict]] = {}
        self._won: set[str] = set()  # Themes that were celebrated. Erasing the counts keeps them.
        self.last: dict | None = None
        #: Something to be glad about after the last dictation.
        self.moment: dict | None = None

    def _today(self) -> str:
        return self._now().date().isoformat()

    def load(self, history=()) -> None:
        """Read the record. The first time, begin with what is already known."""
        with self._lock:
            if self._days is not None:
                return
            self._days = {}
            try:
                record = json.loads(self.path.read_text(encoding="utf-8"))
                self._won = {name for name, _, _ in REWARDS if name in record.get("themes", ())}
                self._use = _uses(record.get("use"))
                saved = record["days"]
                for name, value in saved.items():
                    date.fromisoformat(name)
                    self._days[name] = _day(value)
            except FileNotFoundError:
                self._begin(history)
            except (OSError, ValueError, KeyError, TypeError, AttributeError):
                self._days = {}  # Counts are a nicety; an unreadable file starts again.

    def _begin(self, history) -> None:
        for item in history:
            try:
                at = datetime.fromisoformat(item.created_at).astimezone()
                words = len(item.text.split())
                self._count(self._entry(at.date().isoformat()), words, float(item.duration_seconds), at.hour, item.app)
            except (ValueError, TypeError, AttributeError, OverflowError):
                continue
        try:
            # Versions before 2.1 kept only the current day, but all of it.
            old = json.loads(self.path.with_name("usage.json").read_text(encoding="utf-8"))
            day = self._entry(date.fromisoformat(old["date"]).isoformat())
            for name, kind in (("words", int), ("recordings", int), ("seconds", float)):
                day[name] = max(day[name], kind(old[name]))
        except (OSError, ValueError, KeyError, TypeError):
            pass
        if self._days:
            self._save()

    def _entry(self, name: str) -> dict:
        return self._days.setdefault(name, _day({}))

    @staticmethod
    def _count(day: dict, words: int, seconds: float, hour: int, app: str) -> None:
        day["words"] += words
        day["recordings"] += 1
        day["seconds"] += max(0.0, seconds)
        day["longest"] = max(day["longest"], words)
        day["hours"][hour] += words
        if app and (app in day["apps"] or len(day["apps"]) < 12):
            day["apps"][app[:60]] = day["apps"].get(app[:60], 0) + words

    def add(self, text: str, seconds: float, app: str = "") -> None:
        words = len(text.split())
        if not words:
            return
        with self._lock:
            self.load()
            before = self._facts()
            self._count(self._entry(self._today()), words, seconds, self._now().hour, app)
            self._streak = None
            self.last = {"id": uuid.uuid4().hex, "words": words, "seconds": round(seconds, 1),
                         "saved": round(saved_seconds(words, seconds), 1)}
            self.moment = self._celebrate(before, self._facts(), words)
            self._save()

    def _facts(self) -> dict:
        today = self._today()
        earlier = [day for name, day in self._days.items() if name != today]
        return {"words": sum(day["words"] for day in self._days.values()),
                "recordings": sum(day["recordings"] for day in self._days.values()),
                "today": self._days.get(today, {}).get("words", 0), "days": len(earlier),
                "best": max((day["words"] for day in earlier), default=0),
                "longest": max((day["longest"] for day in self._days.values()), default=0),
                "streak": self.streak()["current"]}

    def _celebrate(self, before: dict, after: dict, words: int) -> dict | None:
        """At most one, the rarest first. Never for something missed."""
        def reached(steps, name):
            return next((step for step in reversed(steps) if before[name] < step <= after[name]), None)
        found = None
        won = next((reward["theme"] for reward in self.rewards() if reward["won"] and reward["theme"] not in self._won), None)
        if won:
            self._won.add(won)
            found = ("theme", f"New theme: {won.title()}", "You earned it by talking.")
        elif step := reached(WORDS, "words"):
            found = ("words", f"{step:,} words spoken", "All with your voice.")
        elif step := reached(STREAKS, "streak"):
            found = ("streak", f"{step} days in a row", "Rest days included.")
        elif after["days"] >= 3 and after["best"] >= 50 and before["today"] <= after["best"] < after["today"]:
            found = ("day", "Your best day yet", f"{after['today']:,} words so far.")
        elif before["recordings"] >= 20 and before["longest"] >= 30 and words > before["longest"]:
            found = ("longest", "Your longest dictation yet", f"{words:,} words in one go.")
        return {"id": uuid.uuid4().hex, "kind": found[0], "title": found[1], "detail": found[2], "theme": won or ""} if found else None

    def rewards(self) -> list[dict]:
        """What each earned theme asks for, and how far along that is."""
        with self._lock:
            self.load()
            have = {"streak": self.streak()["best"], "words": sum(day["words"] for day in self._days.values())}
            return [{"theme": name, "kind": kind, "goal": goal, "have": min(goal, have[kind]), "won": name in self._won or have[kind] >= goal}
                    for name, kind, goal in REWARDS]

    def used(self, provider: str, **amounts: float) -> None:
        """What one request to a cloud provider cost, in the provider's own units."""
        with self._lock:
            self.load()
            use = self._use.setdefault(int(self._now().timestamp() // SLOT), {}).setdefault(provider, {})
            for unit, amount in amounts.items():
                if unit in UNITS and amount and amount > 0:
                    use[unit] = round(use.get(unit, 0) + amount, 2)
            self._save()

    def usage(self, provider: str, since: float = 0) -> dict:
        """The total for one provider from a moment on."""
        with self._lock:
            self.load()
            total = dict.fromkeys(UNITS, 0)
            for slot, providers in self._use.items():
                if slot * SLOT >= since:
                    for unit, amount in providers.get(provider, {}).items():
                        total[unit] = round(total[unit] + amount, 2)
            return total

    def streak(self) -> dict:
        with self._lock:
            self.load()
            today = self._now().date()
            if self._streak is None or self._streak[0] != today:
                active = {date.fromisoformat(name) for name, day in self._days.items() if day["words"]}
                self._streak = (today, streaks(active, today))
            return self._streak[1]

    def snapshot(self) -> dict:
        """The few numbers every window shows."""
        with self._lock:
            self.load()
            day = self._days.get(self._today()) or _day({})
            streak = self.streak()
            return {"words": day["words"], "recordings": day["recordings"], "seconds": round(day["seconds"], 1),
                    "streak": streak["current"], "streakToday": streak["today"]}

    def summary(self) -> dict:
        """Everything the Voiceprint page shows."""
        with self._lock:
            self.load()
            today = self._now().date()
            use: dict[str, dict] = {}
            for slot, asked in sorted(self._use.items()):
                there = use.setdefault(datetime.fromtimestamp(slot * SLOT).date().isoformat(), {})
                for name, amounts in asked.items():
                    total = there.setdefault(name, {})
                    for unit, amount in amounts.items():
                        total[unit] = round(total.get(unit, 0) + amount, 2)
            days = [{"date": name, "words": day["words"], "seconds": round(day["seconds"], 1), "recordings": day["recordings"],
                     "hours": day["hours"] if any(day["hours"]) else [],
                     "app": max(day["apps"], key=day["apps"].get) if day["apps"] else "", "use": use.get(name, {})}
                    for name, day in sorted({**{name: _day({}) for name in use}, **self._days}.items()) if day["words"] or name in use]
            spoken = [day for day in days if day["words"]]
            best = max(spoken, key=lambda day: day["words"], default=None)
            midnight = datetime.combine(today, datetime.min.time())
            week = midnight - timedelta(days=today.weekday())
            providers = sorted({name for asked in self._use.values() for name in asked})
            return {"today": today.isoformat(), "days": days, "streak": self.streak(), "typingSpeed": TYPING_SPEED,
                    "best": {"date": best["date"], "words": best["words"]} if best else None,
                    "longest": max((day["longest"] for day in self._days.values()), default=0),
                    "recap": self._recap(today), "rewards": self.rewards(),
                    "use": {name: {"today": self.usage(name, midnight.timestamp()), "week": self.usage(name, week.timestamp()),
                                   "all": self.usage(name)} for name in providers}}

    def _recap(self, today: date) -> dict | None:
        """Last week, Monday to Sunday, once there is something to tell."""
        monday = today - timedelta(days=today.weekday() + 7)
        week = [self._days.get((monday + timedelta(days=step)).isoformat()) or _day({}) for step in range(7)]
        words = [day["words"] for day in week]
        if not any(words):
            return None
        before = sum(self._days.get((monday - timedelta(days=step)).isoformat(), {}).get("words", 0) for step in range(1, 8))
        apps: dict[str, int] = {}
        for day in week:
            for name, count in day["apps"].items():
                apps[name] = apps.get(name, 0) + count
        seconds = sum(day["seconds"] for day in week)
        return {"monday": monday.isoformat(), "words": words, "total": sum(words), "before": before,
                "saved": round(sum(saved_seconds(day["words"], day["seconds"]) for day in week)), "seconds": round(seconds),
                "days": sum(count > 0 for count in words), "app": max(apps, key=apps.get) if apps else ""}

    def clear(self) -> None:
        with self._lock:
            self._won.update(reward["theme"] for reward in self.rewards() if reward["won"])
            # What was used in the last two days still counts towards a limit.
            recent = self._now().timestamp() - 2 * 86400
            self._use = {slot: asked for slot, asked in self._use.items() if slot * SLOT >= recent}
            self._days, self._streak, self.last, self.moment = {}, None, None, None
            self._save()

    def _save(self) -> None:
        for name in sorted(self._days)[:-KEEP_DAYS]:
            del self._days[name]
        kept = {name: {key: value for key, value in {**day, "seconds": round(day["seconds"], 1)}.items()
                       if value and not (key == "hours" and not any(value))} for name, day in self._days.items()}
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            temporary = self.path.with_suffix(".tmp")
            temporary.write_text(json.dumps({"version": 1, "themes": sorted(self._won), "days": kept,
                                             "use": {str(slot): asked for slot, asked in sorted(self._use.items())[-48 * KEEP_DAYS:]}}, separators=(",", ":")), encoding="utf-8")
            temporary.replace(self.path)
        except OSError:
            pass
