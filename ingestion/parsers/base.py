from __future__ import annotations

import html
import re
from bs4 import BeautifulSoup

WHITESPACE_RE = re.compile(r"\s+")

GRAD_YEAR_RE = re.compile(r"\b(202[4-9]|203[0-5])\b")
GRAD_CONTEXT_KEYWORD_RE = re.compile(
    r"\b(?:batch|graduat(?:e|es|ing|ion)|class\s+of|pass\s*-?\s*out|students?|"
    r"final\s+year|pre-?final|eligible|fresher|b\.?\s*tech|b\.?\s*e|m\.?\s*tech|mca|bca|b\.?\s*sc)\b",
    re.IGNORECASE,
)

CGPA_RE = re.compile(
    r"(?:cgpa|gpa)\s*(?:>=|≥|of|above|min(?:imum)?|:)?\s*(\d(?:\.\d{1,2})?)",
    re.IGNORECASE,
)

BACKLOGS_RE = re.compile(
    r"(?:no|zero|0)\s+active\s+backlogs|max(?:imum)?\s*(\d+)\s*(?:active\s+)?backlogs?",
    re.IGNORECASE,
)

KNOWN_BRANCH_TOKENS: dict[str, str] = {
    "cse": "CSE",
    "computer science": "CSE",
    "cs": "CSE",
    "it": "IT",
    "information technology": "IT",
    "ece": "ECE",
    "electronics": "ECE",
    "eee": "EEE",
    "electrical": "EEE",
    "aiml": "AIML",
    "ai/ml": "AIML",
    "data science": "DS",
    "mechanical": "ME",
    "all branches": "ALL",
}

DEGREE_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\bb\.?\s*tech\b", re.IGNORECASE), "B.Tech"),
    (re.compile(r"\bb\.?\s*e\b\.?", re.IGNORECASE), "B.E."),
    (re.compile(r"\bm\.?\s*tech\b", re.IGNORECASE), "M.Tech"),
    (re.compile(r"\bmca\b", re.IGNORECASE), "MCA"),
    (re.compile(r"\bbca\b", re.IGNORECASE), "BCA"),
    (re.compile(r"\bb\.?\s*sc\b", re.IGNORECASE), "B.Sc"),
    (re.compile(r"\bm\.?\s*sc\b", re.IGNORECASE), "M.Sc"),
    (re.compile(r"\bmba\b", re.IGNORECASE), "MBA"),
    (re.compile(r"\bbachelor(?:'s)?\s+(?:of|in|degree)\b", re.IGNORECASE), "Bachelor's"),
    (re.compile(r"\bmaster(?:'s)?\s+(?:of|in|degree)\b", re.IGNORECASE), "Master's"),
]

CURATED_SKILLS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\bpython\b", re.IGNORECASE), "Python"),
    (re.compile(r"\btypescript\b", re.IGNORECASE), "TypeScript"),
    (re.compile(r"\bjavascript\b", re.IGNORECASE), "JavaScript"),
    (re.compile(r"\breact(?:\.js|js)?\b", re.IGNORECASE), "React"),
    (re.compile(r"\bnext\.?js\b", re.IGNORECASE), "Next.js"),
    (re.compile(r"\bnode\.?js\b", re.IGNORECASE), "Node.js"),
    (re.compile(r"\bexpress(?:\.js)?\b", re.IGNORECASE), "Express"),
    (re.compile(r"\bjava\b", re.IGNORECASE), "Java"),
    (re.compile(r"\bspring\s*boot\b", re.IGNORECASE), "Spring Boot"),
    (re.compile(r"\bgolang\b", re.IGNORECASE), "Go"),
    (re.compile(r"(?<![A-Za-z0-9])Go(?![A-Za-z0-9])"), "Go"),
    (re.compile(r"(?<![A-Za-z0-9])c\+\+(?![A-Za-z0-9])", re.IGNORECASE), "C++"),
    (re.compile(r"\bsql\b", re.IGNORECASE), "SQL"),
    (re.compile(r"\bpostgres(?:ql)?\b", re.IGNORECASE), "PostgreSQL"),
    (re.compile(r"\bmysql\b", re.IGNORECASE), "MySQL"),
    (re.compile(r"\bmongodb\b", re.IGNORECASE), "MongoDB"),
    (re.compile(r"\bredis\b", re.IGNORECASE), "Redis"),
    (re.compile(r"\bkafka\b", re.IGNORECASE), "Kafka"),
    (re.compile(r"\bdocker\b", re.IGNORECASE), "Docker"),
    (re.compile(r"\bkubernetes\b|\bk8s\b", re.IGNORECASE), "Kubernetes"),
    (re.compile(r"\baws\b|amazon web services", re.IGNORECASE), "AWS"),
    (re.compile(r"\bgcp\b|google cloud", re.IGNORECASE), "GCP"),
    (re.compile(r"\bfastapi\b", re.IGNORECASE), "FastAPI"),
    (re.compile(r"\bdjango\b", re.IGNORECASE), "Django"),
    (re.compile(r"\bflask\b", re.IGNORECASE), "Flask"),
    (re.compile(r"\btailwind\s*css\b", re.IGNORECASE), "Tailwind CSS"),
    (re.compile(r"\bgraphql\b", re.IGNORECASE), "GraphQL"),
    (re.compile(r"\bgit\b", re.IGNORECASE), "Git"),
    (re.compile(r"\blinux\b", re.IGNORECASE), "Linux"),
    (re.compile(r"\bpandas\b", re.IGNORECASE), "Pandas"),
    (re.compile(r"\bpytorch\b", re.IGNORECASE), "PyTorch"),
    (re.compile(r"\btensorflow\b", re.IGNORECASE), "TensorFlow"),
    (re.compile(r"\bmachine learning\b", re.IGNORECASE), "Machine Learning"),
    (re.compile(r"\bdata\s+science\b", re.IGNORECASE), "Data Science"),
    (re.compile(r"\bdevops\b", re.IGNORECASE), "DevOps"),
    (re.compile(r"\bterraform\b", re.IGNORECASE), "Terraform"),
    (re.compile(r"\bci\s*/?\s*cd\b", re.IGNORECASE), "CI/CD"),
    (re.compile(r"\bplaywright\b", re.IGNORECASE), "Playwright"),
    (re.compile(r"\bselenium\b", re.IGNORECASE), "Selenium"),
    (re.compile(r"\bcypress\b", re.IGNORECASE), "Cypress"),
    (re.compile(r"\bsdet\b|\bqa\b|\bquality\s+assurance\b", re.IGNORECASE), "QA / SDET"),
    (re.compile(r"\brest\s*apis?\b", re.IGNORECASE), "REST APIs"),
]

INDIA_LOCATION_TOKENS = (
    "india",
    "bengaluru",
    "bangalore",
    "hyderabad",
    "pune",
    "mumbai",
    "gurugram",
    "gurgaon",
    "noida",
    "delhi",
    "chennai",
    "kolkata",
    "ahmedabad",
    "jaipur",
    "kochi",
    "chandigarh",
    "indore",
    "karnataka",
    "maharashtra",
    "telangana",
    "tamil nadu",
    "haryana",
    "uttar pradesh",
)

SENIOR_TITLE_RE = re.compile(
    r"\b(?:senior|sr\.?|staff|principal|lead|architect|manager|director|vp|vice\s+president|head\s+of|chief|iii|iv)\b",
    re.IGNORECASE,
)
INTERN_TITLE_RE = re.compile(
    r"\b(?:intern|internship|trainee|apprentice|co-?op)\b",
    re.IGNORECASE,
)
FRESHER_SIGNAL_RE = re.compile(
    r"\b(?:fresher|graduate|new\s*grad|entry\s*level|campus|sde[\s-]*1|sde[\s-]*i|software\s+engineer\s*i\b|associate|0[\s-]*[12]\s*years?)\b",
    re.IGNORECASE,
)
HIGH_EXPERIENCE_RE = re.compile(
    r"\b([3-9]|\d{2})\+?\s*(?:to\s*\d+\s*)?years?\s+(?:of\s+)?experience\b",
    re.IGNORECASE,
)


def strip_html_tags(raw_html: str) -> str:
    """Convert raw or double-encoded HTML snippet into clean readable plain text."""
    if not raw_html:
        return ""
    unescaped = html.unescape(raw_html)
    soup = BeautifulSoup(unescaped, "html.parser")
    text = soup.get_text(separator=" ")
    return WHITESPACE_RE.sub(" ", text).strip()


def extract_grad_years(text: str) -> list[int]:
    """Extract sorted graduation batch years only from clauses mentioning academic eligibility."""
    years: set[int] = set()
    for clause in re.split(r"(?<!\b[BME])(?<!\bRs)\.(?=\s|$)|[\n;!]+", text):
        if GRAD_CONTEXT_KEYWORD_RE.search(clause):
            for match in GRAD_YEAR_RE.finditer(clause):
                years.add(int(match.group(1)))
    return sorted(years)


def extract_min_cgpa(text: str) -> float | None:
    """Extract a 10-point CGPA cutoff when explicitly stated."""
    match = CGPA_RE.search(text)
    if not match:
        return None
    value = float(match.group(1))
    if 0.0 < value <= 10.0:
        return round(value, 2)
    return None


def extract_max_backlogs(text: str) -> int | None:
    """Extract maximum allowed active backlogs when explicitly stated."""
    match = BACKLOGS_RE.search(text)
    if not match:
        return None
    if match.group(1) is None:
        return 0
    return int(match.group(1))


def extract_branches(text: str) -> list[str]:
    """Normalize common Indian engineering branch tokens from eligibility text."""
    lowered = text.lower()
    found: list[str] = []
    for token, normalized in KNOWN_BRANCH_TOKENS.items():
        if re.search(rf"\b{re.escape(token)}\b", lowered) and normalized not in found:
            found.append(normalized)
    return found


def extract_qualifications(text: str) -> list[str]:
    """Extract explicitly stated degree qualifications."""
    found: list[str] = []
    for pattern, label in DEGREE_PATTERNS:
        if pattern.search(text) and label not in found:
            found.append(label)
    return found


def extract_skills(text: str) -> list[str]:
    """Extract explicitly mentioned technical skills using curated word-boundary patterns."""
    found: list[str] = []
    for pattern, canonical in CURATED_SKILLS:
        if pattern.search(text) and canonical not in found:
            found.append(canonical)
    return found


def is_india_location(location: str, description: str = "") -> bool:
    """Check whether a role targets an Indian city, state, or India Remote."""
    combined = f"{location} {description}".lower()
    return any(token in combined for token in INDIA_LOCATION_TOKENS)


def classify_early_career(
    title: str,
    commitment: str = "",
    description: str = "",
    *,
    early_career_only: bool = True,
) -> str | None:
    """Classify role as INTERNSHIP or FRESHER_JOB, returning None if senior when filtering."""
    title_and_commit = f"{title} {commitment}".strip()
    if INTERN_TITLE_RE.search(title_and_commit):
        return "INTERNSHIP"

    if early_career_only:
        if SENIOR_TITLE_RE.search(title):
            return None
        if HIGH_EXPERIENCE_RE.search(description) and not FRESHER_SIGNAL_RE.search(
            title_and_commit
        ):
            return None

    return "FRESHER_JOB"
