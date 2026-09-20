"""
Fetches a candidate-supplied job posting URL and extracts clean job-text
from it, for use as an authoritative job_description in
extract_requirements_node.

Security note: this fetches a URL supplied directly by an end user, from
your server. Without guards, that's a classic SSRF vector -- someone could
paste `http://169.254.169.254/...` (cloud metadata endpoint) or an internal
hostname and use your backend as a proxy to probe your own infrastructure.
_validate_url() blocks non-http(s) schemes and resolves the hostname to
reject loopback/private/link-local/reserved IP ranges before ever making
a request.
"""

import ipaddress
import socket
from dataclasses import dataclass
from urllib.parse import urlparse

import httpx
import trafilatura

MAX_CONTENT_BYTES = 3_000_000  # 3MB cap, job postings are never this big
FETCH_TIMEOUT_SECONDS = 10
USER_AGENT = (
    "Mozilla/5.0 (compatible; AnteroomInterviewBot/1.0; "
    "+https://nexus-dsgg.onrender.com) fetching a user-provided job posting URL"
)


@dataclass
class JobFetchResult:
    success: bool
    text: str = ""
    message: str = ""


def _validate_url(url: str) -> str | None:
    """Returns an error message if the URL is unsafe/invalid, else None."""
    try:
        parsed = urlparse(url)
    except ValueError:
        return "That doesn't look like a valid URL."

    if parsed.scheme not in ("http", "https"):
        return "Only http/https URLs are supported."

    hostname = parsed.hostname
    if not hostname:
        return "That doesn't look like a valid URL."

    try:
        resolved_ips = socket.getaddrinfo(hostname, None)
    except socket.gaierror:
        return "Couldn't resolve that URL's host -- double check it's correct."

    for family, _, _, _, sockaddr in resolved_ips:
        ip = ipaddress.ip_address(sockaddr[0])
        if (
            ip.is_private
            or ip.is_loopback
            or ip.is_link_local
            or ip.is_reserved
            or ip.is_multicast
            or ip.is_unspecified
        ):
            return "That URL points to a private/internal address and can't be fetched."

    return None


def fetch_job_posting(url: str) -> JobFetchResult:
    """
    Fetches the given URL and extracts clean job-posting text from it.
    Never raises -- always returns a JobFetchResult, with success=False and
    a human-readable message on any failure (blocked, JS-rendered empty
    page, timeout, etc.) so the caller can ask the candidate to paste the
    text manually instead.
    """
    validation_error = _validate_url(url)
    if validation_error:
        return JobFetchResult(success=False, message=validation_error)

    try:
        with httpx.Client(
            timeout=FETCH_TIMEOUT_SECONDS,
            follow_redirects=True,
            max_redirects=5,
            headers={"User-Agent": USER_AGENT},
        ) as client:
            resp = client.get(url)
    except httpx.TimeoutException:
        return JobFetchResult(success=False, message="The page took too long to respond.")
    except httpx.HTTPError as e:
        return JobFetchResult(success=False, message=f"Couldn't reach that URL ({e.__class__.__name__}).")

    # A redirect could have landed somewhere new -- re-validate the final
    # host so a redirect chain can't be used to sidestep the SSRF check.
    final_error = _validate_url(str(resp.url))
    if final_error:
        return JobFetchResult(success=False, message="That URL redirected somewhere that can't be fetched.")

    if resp.status_code == 403 or resp.status_code == 999:
        return JobFetchResult(
            success=False,
            message="That site blocked automated fetching (common on LinkedIn/Indeed). "
            "Copy the job description text and paste it in directly instead.",
        )
    if resp.status_code != 200:
        return JobFetchResult(success=False, message=f"That URL returned an error (HTTP {resp.status_code}).")

    if len(resp.content) > MAX_CONTENT_BYTES:
        return JobFetchResult(success=False, message="That page is too large to process.")

    extracted = trafilatura.extract(
        resp.text,
        include_comments=False,
        include_tables=False,
        favor_recall=True,
    )

    if not extracted or len(extracted.strip()) < 100:
        return JobFetchResult(
            success=False,
            message="Couldn't extract readable job text from that page -- it may be rendered by "
            "JavaScript, which this can't run. Copy the job description text and paste it in "
            "directly instead.",
        )

    # Cap what we hand to the LLM later -- a full page dump with nav/footer
    # remnants that slipped through isn't worth more than a few thousand words.
    extracted = extracted[:12000]

    return JobFetchResult(success=True, text=extracted)
