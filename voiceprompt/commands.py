"""Things you can ask VoicePrompt to do by voice.

These are read only while VoicePrompt's own window is in front, so dictation
into another app can never be taken for a command. A sentence counts only when
all of it fits a command; anything else stays ordinary text.
"""
from __future__ import annotations

import re
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from voiceprompt.planner import local_timestamp

_SMALL = {word: value for value, word in enumerate(
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen "
    "sixteen seventeen eighteen nineteen".split())}
_TENS = {"twenty": 20, "thirty": 30, "forty": 40, "fourty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90}
_DAYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
_PAGES = {
    "home": "Dictation", "history": "History", "voiceprint": "Voiceprint", "voice print": "Voiceprint", "stats": "Voiceprint", "task": "Tasks", "tasks": "Tasks", "to do list": "Tasks",
    "timer": "Focus timer", "timers": "Focus timer", "focus timer": "Focus timer", "alarm": "Alarms",
    "alarms": "Alarms", "contest": "Contests", "contests": "Contests", "settings": "Settings",
}

_NUMBER = (r"(?:\d{1,3}|(?:" + "|".join(_TENS) + r")(?:[ -](?:" + "|".join(list(_SMALL)[1:10]) + r"))?|(?:"
           + "|".join(sorted(_SMALL, key=len, reverse=True)) + r"))")
_CLOCK = (r"(?:(?P<named>noon|midnight)|(?P<past>half|quarter) past (?P<past_hour>" + _NUMBER + r")|"
          r"quarter to (?P<to_hour>" + _NUMBER + r")|"
          r"(?P<hour>" + _NUMBER + r")(?:[:. ]?(?P<minute>[0-5]\d|oh \w+|" + _NUMBER + r"))?(?: ?o'?clock)?)"
          r"(?: ?(?P<half>a\.?m\.?|p\.?m\.?))?(?: in the (?P<part>morning|afternoon|evening))?")
_DAY = r"(?P<day>today|tonight|tomorrow(?: morning| evening| night)?|(?:on |this |next )?(?:" + "|".join(_DAYS) + r"))"
_LENGTH = (r"(?:(?P<halfhour>half an hour|half hour|thirty minutes)|(?P<anhour>an hour|one hour)(?P<andhalf> and a half)?|"
           r"(?P<count>" + _NUMBER + r")(?: (?P<counthalf>and a half))?[ -](?P<unit>minutes?|mins?|hours?|hrs?)"
           r"(?:(?: and)? (?P<extra>" + _NUMBER + r")[ -](?:minutes?|mins?))?)")


@dataclass
class Outcome:
    """What the interface shows after a command."""
    kind: str
    message: str
    undo: object = None  # A function, or None when there is nothing to take back.
    page: str = ""
    id: str = field(default_factory=lambda: uuid.uuid4().hex)

    def public(self) -> dict:
        return {"id": self.id, "kind": self.kind, "message": self.message, "page": self.page, "canUndo": self.undo is not None}


def number(text: str | None) -> int | None:
    if not text:
        return None
    text = text.strip().casefold()
    if text.isdigit():
        return int(text)
    if text.startswith("oh "):
        return number(text[3:])
    total = 0
    for word in re.split(r"[ -]", text):
        if word in _TENS:
            total += _TENS[word]
        elif word in _SMALL:
            total += _SMALL[word]
        else:
            return None
    return total


def _match(pattern: str, text: str):
    return re.fullmatch(pattern, text, re.IGNORECASE)


def _seconds(match) -> int | None:
    if match["halfhour"]:
        return 1800
    if match["anhour"]:
        return 5400 if match["andhalf"] else 3600
    count = number(match["count"])
    if not count:
        return None
    hours = match["unit"].casefold().startswith("h")
    total = count * (3600 if hours else 60)
    if match["counthalf"]:
        total += 1800 if hours else 30
    if match["extra"]:
        if not hours:
            return None
        total += (number(match["extra"]) or 0) * 60
    return total if total <= 24 * 3600 else None


def _clock(match) -> tuple[int, int, bool] | None:
    """Hour, minute, and whether morning or afternoon is certain."""
    if match["named"]:
        return (12, 0, True) if match["named"].casefold() == "noon" else (0, 0, True)
    minute = 0
    if match["past"]:
        hour, minute = number(match["past_hour"]), 30 if match["past"].casefold() == "half" else 15
    elif match["to_hour"]:
        hour, minute = number(match["to_hour"]), 45
        hour = 12 if hour == 1 else (hour or 0) - 1
    else:
        hour, minute = number(match["hour"]), number(match["minute"]) or 0
    if hour is None or not 0 <= hour <= 23 or not 0 <= minute <= 59:
        return None
    half = (match["half"] or "").casefold().replace(".", "")
    part = (match["part"] or "").casefold()
    if half or part:
        if not 1 <= hour <= 12:
            return (hour, minute, True) if hour > 12 and (half == "pm" or part in {"afternoon", "evening"}) else None
        hour = hour % 12 + (12 if half == "pm" or part in {"afternoon", "evening"} else 0)
        return hour, minute, True
    return hour, minute, hour == 0 or hour > 12


def _moment(match, now: float, zone: str, *, alarm: bool) -> float | None:
    """The next time that fits what was said, in the person's own zone."""
    groups = match.groupdict()
    local = datetime.fromtimestamp(now, ZoneInfo(zone))
    day = (groups.get("day") or "").casefold()
    spoken = any(groups.get(name) for name in ("named", "past", "to_hour", "hour"))
    evening = day == "tonight" or day.endswith(("evening", "night"))
    if spoken:
        clock = _clock(match)
        if clock is None:
            return None
        hour, minute, certain = clock
    elif evening:
        hour, minute, certain = 20, 0, True
    else:
        hour, minute, certain = 9, 0, True
    if not certain and evening and hour < 12:
        hour, certain = hour + 12, True
    weekday = next((index for index, name in enumerate(_DAYS) if day.endswith(name)), None)
    if day.startswith("tomorrow"):
        date = local.date() + timedelta(days=1)
    elif weekday is not None:
        date = local.date() + timedelta(days=(weekday - local.weekday() - 1) % 7 + 1)
    else:
        date = local.date()
    if not certain and (day and day != "today"):
        # "Tomorrow at 5" is the afternoon, "tomorrow at 8" the morning.
        if not alarm and 1 <= hour <= 6:
            hour += 12
        certain = True
    choices = [hour] if certain else [hour, (hour + 12) % 24]
    for extra in (0, 1):
        for choice in sorted(choices):
            due = local_timestamp(f"{date + timedelta(days=extra)} {choice:02}:{minute:02}", zone)
            if due > now:
                return due
        if day:
            break
    raise ValueError("That time has already passed. Say a later time.")


def say_time(due: float, now: float, zone: str) -> str:
    local, today = (datetime.fromtimestamp(value, ZoneInfo(zone)) for value in (due, now))
    clock = f"{local.hour % 12 or 12}:{local.minute:02} {'PM' if local.hour >= 12 else 'AM'}"
    days = (local.date() - today.date()).days
    if days == 0:
        return f"today at {clock}"
    if days == 1:
        return f"tomorrow at {clock}"
    return f"on {local:%A} at {clock}"


def _length(seconds: int) -> str:
    hours, minutes = divmod(round(seconds / 60), 60)
    parts = ([f"{hours} hour{'s' if hours != 1 else ''}"] if hours else []) + ([f"{minutes} minute{'s' if minutes != 1 else ''}"] if minutes else [])
    return " ".join(parts)


def _title(text: str) -> str:
    text = re.sub(r"\s+", " ", text).strip(" ,.;:")
    return text[:1].upper() + text[1:]


def _task(text: str, planner, now: float, zone: str) -> Outcome | None:
    match = _match(r"(?:add|create|make|new) (?:a |an |another )?(?:new )?(?:task|to-?do|reminder)(?:[,:]| to| called| saying|\.)? (?P<title>.+)", text) \
        or _match(r"remind me to (?P<title>.+)", text)
    timed = None
    if match:
        title = match["title"]
        for tail in (rf"(?P<title>.+?),? (?:{_DAY},? )?(?:at|by) {_CLOCK}", rf"(?P<title>.+?),? (?:at|by) {_CLOCK},? {_DAY}",
                     rf"(?P<title>.+?),? in {_LENGTH}", rf"(?P<title>.+?),? (?:by )?{_DAY}"):
            timed = _match(tail, title)
            if timed:
                title = timed["title"]
                break
    else:
        for when in (rf"in {_LENGTH}", rf"(?:{_DAY},? )?at {_CLOCK}", rf"at {_CLOCK},? {_DAY}", _DAY):
            match = timed = _match(rf"remind me {when} to (?P<title>.+)", text)
            if match:
                break
        if not match:
            return None
        title = match["title"]
    title, due = _title(title), None
    if not title:
        return None
    if timed:
        groups = timed.groupdict()
        if groups.get("halfhour") or groups.get("anhour") or groups.get("count"):
            seconds = _seconds(timed)
            due = now + seconds if seconds else None
        else:
            due = _moment(timed, now, zone, alarm=False)
        if due is None:  # "Call room at 99" is a title, not a time.
            title, due = _title(match["title"]), None
    item = planner.save_task(title, due=due)
    short = title if len(title) <= 60 else title[:59].rstrip() + "…"
    message = f"Task added: {short}" + (f", {say_time(due, now, zone)}" if due else "")
    return Outcome("task", message, lambda: planner.delete("task", item))


def _timer(text: str, planner) -> Outcome | None:
    match = _match(rf"(?:start|set|begin|run) (?:a |an |my |the )?(?:new )?{_LENGTH} (?:focus |study |work |break )?(?:timer|session)(?: (?:for|to|called) (?P<title>.+))?", text) \
        or _match(rf"(?:start|set|begin|run) (?:a |an |my |the )?(?:new )?(?:focus |study |work )?(?:timer|session) (?:for|of) {_LENGTH}(?: (?:for|to|called) (?P<title>.+))?", text) \
        or _match(rf"focus for {_LENGTH}(?: on (?P<title>.+))?", text)
    if match:
        seconds, title = _seconds(match), _title(match["title"] or "")
    elif _match(r"start (?:a |my |the )?(?:focus |study |work )?(?:timer|session)|start focusing", text):
        seconds, title = 1500, ""
    else:
        return None
    if not seconds:
        return None
    active = planner.store.get("timer", "active")
    if active and active["status"] in {"running", "paused"}:
        return Outcome("timer", "A timer is already running. Say “stop the timer” first.", page="Focus timer")
    planner.start_timer(title or "Focus session", seconds)
    session = planner.store.get("timer", "active")["session"]
    return Outcome("timer", f"Timer started for {_length(seconds)}",
                   lambda: planner.timer_action("cancel", expected_session=session))


def _control(text: str, planner) -> Outcome | None:
    match = _match(r"(?P<verb>pause|resume|continue|unpause|stop|cancel|end|restart) (?:the |my |this )?(?:focus )?(?:timer|session)", text)
    if not match:
        return None
    action = {"continue": "resume", "unpause": "resume", "stop": "cancel", "end": "cancel"}.get(match["verb"].casefold(), match["verb"].casefold())
    timer = planner.store.get("timer", "active")
    if not timer or timer["status"] not in {"running", "paused"}:
        return Outcome("timer", "No timer is running.")
    if (action, timer["status"]) in {("pause", "paused"), ("resume", "running")}:
        return Outcome("timer", "The timer is already " + timer["status"] + ".")
    session = timer["session"]
    planner.timer_action(action, expected_session=session)
    reverse = {"pause": "resume", "resume": "pause"}.get(action)
    return Outcome("timer", {"pause": "Timer paused", "resume": "Timer running again", "cancel": "Timer stopped", "restart": "Timer restarted"}[action],
                   (lambda: planner.timer_action(reverse, expected_session=session)) if reverse else None)


def _alarm(text: str, planner, now: float, zone: str) -> Outcome | None:
    lead = r"(?:(?:set|add|create|make) (?:a |an |my |the |another )?(?:new )?alarm(?: for| at)?|wake me(?: up)?(?: at)?)"
    repeat = r"(?: (?P<repeat>every day|daily|on weekdays|every weekday))?"
    named = r"(?: (?:called|named|to) (?P<title>.+))?"
    match = _match(rf"{lead} (?:{_DAY},? (?:at )?)?{_CLOCK}{repeat}{named}", text) \
        or _match(rf"{lead} {_CLOCK},? {_DAY}{named}", text) or _match(rf"{lead} in {_LENGTH}{named}", text)
    if not match:
        return None
    groups = match.groupdict()
    if "count" in groups:
        seconds = _seconds(match)
        due = now + seconds if seconds else None
    else:
        due = _moment(match, now, zone, alarm=True)
    if due is None:
        return None
    repeated = (groups.get("repeat") or "").casefold()
    weekdays = [] if not repeated else list(range(5)) if "weekday" in repeated else list(range(7))
    item = planner.save_alarm(_title(groups.get("title") or "") or "Alarm", due, weekdays)
    due = planner.store.get("alarm", item)["due"]
    when = say_time(due, now, zone)
    if weekdays:
        when += ", then every weekday" if len(weekdays) == 5 else ", then every day"
    return Outcome("alarm", f"Alarm set for {when.removeprefix('today at ')}", lambda: planner.delete("alarm", item))


def run_command(text: str, planner, *, now: float | None = None) -> Outcome | None:
    """Do what was asked, or return None when this is just something to write."""
    said = re.sub(r"\s+", " ", text).strip().strip(" .!?,")
    said = re.sub(r"^(?:please|hey,?|okay,?|ok,?)\s+|,?\s+please$", "", said, flags=re.IGNORECASE)
    if not said or len(said) > 300:
        return None
    match = _match(r"(?:open|show|go to|show me) (?:me )?(?:my |the )?(?P<page>" + "|".join(sorted(_PAGES, key=len, reverse=True)) + r")(?: page| list)?", said)
    if match:
        page = _PAGES[match["page"].casefold()]
        return Outcome("open", f"Opened {'Home' if page == 'Dictation' else page}", page=page)
    if planner is None:
        return None
    now = planner.now() if now is None else now
    zone = planner.preferences()["timezone"]
    try:
        return _control(said, planner) or _timer(said, planner) or _alarm(said, planner, now, zone) or _task(said, planner, now, zone)
    except ValueError as error:
        return Outcome("problem", str(error))
