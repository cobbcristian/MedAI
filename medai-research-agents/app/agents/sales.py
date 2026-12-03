"""Sales Agent: Lead lists, outreach, channels."""
import os
from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage, SystemMessage


def run_lead_list(context: str) -> dict:
    """Generate target lead list."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.3, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(content="""You are the VP of Sales at MedAI. Create a target lead list:
- Company types (rural clinics, urgent care chains, health systems, insurers)
- Specific companies or org types to target
- Titles/roles to reach (CMO, CTO, Medical Director)
- Where to find them (LinkedIn, conferences, associations)
- Top 20 targets with rationale
Output as table."""),
        HumanMessage(content=f"Context:\n{context}"),
    ]
    response = llm.invoke(messages)
    return {"output": response.content, "department": "sales", "task": "lead_list"}


def run_outreach_strategy(context: str) -> dict:
    """Generate outreach and sales strategy."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.3, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(content="""You are the VP of Sales at MedAI. Create outreach strategy:
- Cold email templates (3 variants)
- LinkedIn outreach sequence
- Objection handling
- Demo script outline
- Follow-up cadence
- Conversion funnel stages"""),
        HumanMessage(content=f"Context:\n{context}"),
    ]
    response = llm.invoke(messages)
    return {"output": response.content, "department": "sales", "task": "outreach_strategy"}
