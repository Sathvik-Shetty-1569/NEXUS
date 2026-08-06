"""
Static grounding material for the role/company -> requirements extraction
step. This is NOT meant to be an authoritative, up-to-date source of what
any specific company's bar actually is right now (that goes stale
immediately and we have no way to verify it). It exists purely to nudge
the LLM's structured-output guess toward something more specific than
generic platitudes, and the UI must be honest that this is a best-effort
estimate, not a verified requirement list.

The single most reliable source of truth is a pasted job description --
`job_description` on the request, when present, always takes priority over
everything in here (see nodes.extract_requirements_node).
"""

ROLE_OPTIONS = [
    "AI / LLM Engineer",
    "Backend Engineer",
    "Frontend Engineer",
    "Full-Stack Engineer",
    "Data Scientist",
    "ML Engineer",
    "DevOps / SRE",
    "Mobile Engineer (Android)",
    "Mobile Engineer (iOS)",
    "QA / SDET",
    "Product Manager",
    "Other",
]

COMPANY_OPTIONS = [
    "Google",
    "Amazon",
    "Microsoft",
    "Meta",
    "Netflix",
    "Startup (Seed/Series A)",
    "Startup (Series B+)",
    "Mid-size product company",
    "IT services / consulting",
    "Other / Generic",
]

# Short, intentionally high-level notes on interview *style*, not a live
# list of requirements -- style is far more stable over time than the
# actual tech-stack bar, which is what makes it safe to hardcode here.
_COMPANY_STYLE_NOTES: dict[str, str] = {
    "Google": (
        "Historically leans on DSA rigor (clean, optimal code under time "
        "pressure), Googleyness/leadership behavioral questions, and for "
        "senior+ roles, open-ended system design. Bar for correctness and "
        "complexity analysis is high."
    ),
    "Amazon": (
        "Heavily structured around the Leadership Principles -- expect "
        "STAR-format behavioral questions probing ownership, bias for "
        "action, and customer obsession alongside technical rounds. "
        "System design rounds often emphasize scale and operational "
        "tradeoffs (cost, availability)."
    ),
    "Microsoft": (
        "Balanced technical + behavioral bar, generally less "
        "adversarial than Google/Amazon. Emphasis on collaboration, "
        "clear communication of tradeoffs, and practical problem-solving "
        "over pure algorithmic cleverness."
    ),
    "Meta": (
        "Fast-paced technical rounds, strong emphasis on execution speed "
        "and pragmatic tradeoffs. Behavioral rounds probe conflict "
        "resolution and moving fast with imperfect information."
    ),
    "Netflix": (
        "Bar is on senior-level independent judgment and ownership even "
        "for less senior titles -- 'freedom and responsibility' culture. "
        "Expect deep questions on why you made past technical decisions, "
        "not just what you built."
    ),
    "Startup (Seed/Series A)": (
        "Breadth over depth -- expect questions probing whether you can "
        "operate with little process, wear multiple hats, and ship end "
        "to end without a large team. Less DSA rigor, more 'walk me "
        "through something you actually shipped'."
    ),
    "Startup (Series B+)": (
        "Similar breadth expectations to earlier-stage startups but with "
        "more emphasis on working within some existing process/codebase "
        "and scaling systems that already have real traffic."
    ),
    "Mid-size product company": (
        "Practical, product-outcome-oriented interviewing. Expect "
        "questions tying technical decisions to user/business impact, "
        "plus standard technical-depth checks for the role."
    ),
    "IT services / consulting": (
        "Broad-but-shallow technical screening across common "
        "stacks/tools, with heavier weight on communication, client "
        "handling, and adaptability across projects than on deep "
        "specialization."
    ),
}

# Baseline skill scaffolding per role, used only as a fallback seed if the
# LLM's own extraction comes back thin -- the LLM is still the one that
# tailors this to the specific company/JD.
_ROLE_BASELINE_SKILLS: dict[str, list[str]] = {
    "AI / LLM Engineer": [
        "LLM prompting & structured output",
        "RAG pipelines (retrieval, chunking, reranking)",
        "vector databases",
        "Python + ML framework fluency (PyTorch/similar)",
        "evaluation of model/agent outputs",
    ],
    "Backend Engineer": [
        "API design (REST/GraphQL)",
        "relational database modeling",
        "concurrency/async fundamentals",
        "system design at moderate scale",
        "testing & debugging production issues",
    ],
    "Frontend Engineer": [
        "modern JS framework (React/similar)",
        "state management",
        "performance & rendering fundamentals",
        "accessibility & responsive design",
        "API integration",
    ],
    "Full-Stack Engineer": [
        "frontend framework fluency",
        "backend API/data modeling",
        "auth & security basics",
        "deployment/CI-CD literacy",
        "end-to-end feature ownership",
    ],
    "Data Scientist": [
        "statistics & experiment design",
        "SQL & data wrangling",
        "classical ML modeling",
        "communicating results to non-technical stakeholders",
        "Python data stack (pandas/numpy/sklearn)",
    ],
    "ML Engineer": [
        "model training & evaluation pipelines",
        "feature engineering",
        "ML system deployment/serving",
        "monitoring model drift/performance",
        "Python + ML framework depth",
    ],
    "DevOps / SRE": [
        "CI/CD pipelines",
        "containerization/orchestration (Docker/K8s)",
        "cloud infra (AWS/GCP/Azure)",
        "monitoring/observability",
        "incident response & on-call practices",
    ],
    "Mobile Engineer (Android)": [
        "Kotlin/Java fundamentals",
        "Android lifecycle & architecture (MVVM/similar)",
        "async & concurrency on Android",
        "local storage & networking",
        "app performance/memory management",
    ],
    "Mobile Engineer (iOS)": [
        "Swift fundamentals",
        "iOS lifecycle & architecture (MVVM/similar)",
        "async & concurrency (GCD/async-await)",
        "local storage & networking",
        "app performance/memory management",
    ],
    "QA / SDET": [
        "test strategy & coverage design",
        "automation frameworks",
        "API/UI testing",
        "bug triage & reporting quality",
        "basic scripting/programming",
    ],
    "Product Manager": [
        "prioritization frameworks",
        "stakeholder communication",
        "metrics-driven decision making",
        "technical fluency to work with engineering",
        "product sense / user empathy",
    ],
}


def grounding_for(role: str, company: str) -> str:
    """Best-effort context string to hand the LLM before it produces the
    structured RequirementsOutput. Empty pieces are simply omitted -- an
    unrecognized role/company just means less grounding, not an error."""
    parts = []
    style = _COMPANY_STYLE_NOTES.get(company)
    if style:
        parts.append(f"Known interview style at {company}: {style}")

    baseline = _ROLE_BASELINE_SKILLS.get(role)
    if baseline:
        parts.append(
            f"Baseline skill areas typically relevant for a {role} role: "
            + ", ".join(baseline)
        )

    return "\n".join(parts)
