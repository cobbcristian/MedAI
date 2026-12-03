"""Small JSON HTTP helper. Network and parse failures return a status, never raise."""
from __future__ import annotations

import json
from typing import Any, Dict, Optional, Tuple
from urllib import error, request


def request_json(
    method: str,
    url: str,
    headers: Optional[Dict[str, str]] = None,
    body: Optional[Dict[str, Any]] = None,
    form: Optional[Dict[str, str]] = None,
    timeout: float = 12,
) -> Tuple[int, Any]:
    data = None
    outbound = dict(headers or {})
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        outbound.setdefault("Content-Type", "application/json")
    elif form is not None:
        from urllib.parse import urlencode

        data = urlencode(form).encode("utf-8")
        outbound.setdefault("Content-Type", "application/x-www-form-urlencoded")
    outbound.setdefault("Accept", "application/json")
    req = request.Request(url, data=data, headers=outbound, method=method.upper())
    try:
        with request.urlopen(req, timeout=timeout) as response:
            raw = response.read().decode("utf-8", errors="replace")
            if not raw:
                return response.status, {}
            try:
                return response.status, json.loads(raw)
            except json.JSONDecodeError:
                return response.status, {"message": raw[:300]}
    except error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(raw) if raw else {}
        except json.JSONDecodeError:
            parsed = {"message": raw[:300]}
        return exc.code, parsed
    except Exception as exc:
        return 0, {"message": str(exc)[:300]}
