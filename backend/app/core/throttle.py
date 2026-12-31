import time


class LoginThrottle:
    """Counts events in a time window: wrong passwords, orders. Kept in memory, per server process."""

    def __init__(self, limit: int = 5, window_seconds: int = 900):
        self.limit = limit
        self.window = window_seconds
        self._failures: dict[str, list[float]] = {}

    def _recent(self, key: str) -> list[float]:
        cutoff = time.monotonic() - self.window
        recent = [t for t in self._failures.get(key, []) if t > cutoff]
        if recent:
            self._failures[key] = recent
        else:
            self._failures.pop(key, None)
        return recent

    def is_blocked(self, key: str) -> bool:
        return len(self._recent(key)) >= self.limit

    def record(self, key: str) -> None:
        self._failures[key] = [*self._recent(key), time.monotonic()]

    def succeeded(self, key: str) -> None:
        self._failures.pop(key, None)
