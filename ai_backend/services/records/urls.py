"""Reject FHIR and Junction base URLs that are not public https endpoints.

Environment overrides are operator-controlled, but a mistaken or injected value
must not make the API call a link-local, loopback, or cloud-metadata address.
"""
from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urlparse


class UnsafeUrl(ValueError):
    """The URL is not safe to request."""


_BLOCKED_HOSTS = {
    "localhost",
    "metadata.google.internal",
    "metadata.internal",
}


def assert_safe_url(url: str) -> None:
    parsed = urlparse(url)
    if parsed.scheme != "https":
        raise UnsafeUrl("Only https URLs are allowed.")
    if parsed.username or parsed.password:
        raise UnsafeUrl("URLs must not include credentials.")
    host = (parsed.hostname or "").lower().rstrip(".")
    if not host or host in _BLOCKED_HOSTS or host.endswith(".local") or host.endswith(".internal"):
        raise UnsafeUrl("That host is not allowed.")
    addresses = []
    try:
        addresses.append(ipaddress.ip_address(host))
    except ValueError:
        try:
            infos = socket.getaddrinfo(host, parsed.port or 443, type=socket.SOCK_STREAM)
        except socket.gaierror as exc:
            raise UnsafeUrl("Host could not be resolved.") from exc
        for info in infos:
            addresses.append(ipaddress.ip_address(info[4][0]))
    if not addresses:
        raise UnsafeUrl("Host could not be resolved.")
    for ip in addresses:
        if not ip.is_global:
            raise UnsafeUrl("Host is not a public address.")
