"""How much of a cloud provider was used today, and how much is left.

Every figure comes from the one record in stats.py. The provider's own figures
are what it publishes; the person's own limit is the one that stops a request.
"""
from __future__ import annotations

from datetime import datetime
import time
from zoneinfo import ZoneInfo

from voiceprompt.cloud import CHECKED, PROVIDERS, CloudError

NEAR = 0.8
WORDS = {"requests": "requests", "tokens": "tokens", "seconds": "seconds of sound"}


def day_start(provider: str, now: float | None = None) -> float:
    """When the provider's day began."""
    zone = ZoneInfo(PROVIDERS[provider].clock)
    here = datetime.fromtimestamp(time.time() if now is None else now, zone)
    return here.replace(hour=0, minute=0, second=0, microsecond=0).timestamp()


def own_limits(settings, provider: str) -> dict[str, int]:
    return {unit: settings.cloud_limits[f"{provider}:{unit}"] for unit in WORDS if settings.cloud_limits.get(f"{provider}:{unit}")}


def today(stats, settings, provider: str) -> dict:
    """What the interface draws for one provider."""
    begun = day_start(provider)
    used, own, published = stats.usage(provider, begun), own_limits(settings, provider), dict(PROVIDERS[provider].limits)
    units = [unit for unit in WORDS if unit in own or unit in published or unit in {"requests", PROVIDERS[provider].unit}]
    rows = [{"unit": unit, "used": round(used[unit]), "limit": own.get(unit) or published.get(unit) or 0, "own": unit in own} for unit in units]
    limited = [row for row in rows if row["limit"]]
    nearest = max(limited, key=lambda row: row["used"] / row["limit"], default=None)
    share = nearest["used"] / nearest["limit"] if nearest else 0
    return {"provider": provider, "rows": rows, "resets": begun + 86400, "share": round(min(1, share), 3),
            "near": share >= NEAR, "full": bool(nearest and nearest["own"] and share >= 1), "checked": CHECKED}


def room(stats, settings, provider: str, **coming: float) -> None:
    """Raises before a request that would go past the person's own limit."""
    used = stats.usage(provider, day_start(provider))
    for unit, limit in own_limits(settings, provider).items():
        if used[unit] >= limit or used[unit] + coming.get(unit, 0) > limit:
            raise CloudError("limit", f"Your daily limit for {PROVIDERS[provider].name} is reached: {limit:,} {WORDS[unit]}.")
