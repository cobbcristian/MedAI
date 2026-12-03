"""Client acquisition agent: ICP, discovery channels, outreach angles — you send the messages."""
import os
from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage, SystemMessage

BASE_RULES = """
You help MedAI find **paying clinic pilots**. You do NOT fabricate real clinic emails or claim verified contacts.
Always instruct the founder to verify identity and opt-in before messaging. No spam tactics, no scraped PHI.
MedAI wedge: documentation assist (SOAP / visit summary drafts), provider-reviewed only.
"""


def run_client_discovery_plan(context: str, vertical: str, metro: str = "") -> dict:
    """Where to look, how to qualify, and how to open conversations (ethical outbound)."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.35, api_key=os.getenv("OPENAI_API_KEY"))
    geo = f" Geographic focus: {metro}." if metro else ""
    messages = [
        SystemMessage(
            content=f"""You are MedAI's Head of Growth. Build a **Client Discovery Plan** (Markdown).
{BASE_RULES}

Include:
1. **ICP** — 5 bullets on ideal clinic (size, buyer title, tech tolerance).
2. **Where to find them** — LinkedIn search strings, state/local medical society ideas, conference types, associations (no fake URLs; suggest search phrases).
3. **Qualification checklist** — 8 yes/no questions before a pilot call.
4. **First-touch angles** — 12 **distinct** one-line hooks (problem-first, not "we are an AI platform").
5. **7-day cadence** — day-by-day follow-up for one prospect (email + voicemail script ideas).
6. **Pilot ask** — single paragraph to book a 15-minute validation call.
7. **What NOT to say** — liability, diagnosis claims, HIPAA guarantees.

Tailor to vertical: **{vertical}**.{geo}"""
        ),
        HumanMessage(content=f"Product/context:\n{context}"),
    ]
    response = llm.invoke(messages)
    return {"output": response.content, "department": "acquisition", "task": "discovery_plan"}


def run_lead_list_tactical(context: str, vertical: str, count: int = 40) -> dict:
    """Tactical list: types of targets + how to source real names (not invented contacts)."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.3, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(
            content=f"""You are a B2B healthcare SDR strategist. Output a **tactical lead list** for MedAI.

Rules:
- Do **not** invent real company names, addresses, or emails as if verified.
- Instead produce **{count} rows** with columns: **Segment** | **Why reachable** | **How to find real clinics** (specific: e.g. state license search, maps query, DPC directory pattern) | **Likely buyer title** | **First pain hypothesis**.
- Focus vertical: **{vertical}**.
- End with **10 Google search query templates** the founder can paste into a browser (replace CITY)."""
        ),
        HumanMessage(content=f"Context:\n{context}"),
    ]
    response = llm.invoke(messages)
    return {"output": response.content, "department": "acquisition", "task": "lead_list_tactical"}


def run_acquisition_bundle(context: str, vertical: str, metro: str = "") -> dict:
    a = run_client_discovery_plan(context, vertical, metro)
    b = run_lead_list_tactical(context, vertical, count=35)
    combined = f"## Discovery plan\n{a['output']}\n\n---\n\n## Tactical lead sourcing\n{b['output']}"
    return {"output": combined, "department": "acquisition", "task": "acquisition_bundle"}
