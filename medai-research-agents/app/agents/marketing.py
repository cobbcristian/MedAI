"""Marketing Agent: Positioning, campaigns, messaging."""
import os
from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage, SystemMessage


def run_positioning(context: str) -> dict:
    """Refine MedAI positioning and messaging."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.3, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(content="""You are the CMO at MedAI. Define positioning:
- Tagline (3-5 words)
- Value proposition (1 sentence)
- Key differentiators vs competitors
- Target persona messaging (clinician, admin, patient)
- Elevator pitch (30 sec)"""),
        HumanMessage(content=f"Context:\n{context}"),
    ]
    response = llm.invoke(messages)
    return {"output": response.content, "department": "marketing", "task": "positioning"}


def run_campaign_ideas(context: str) -> dict:
    """Generate marketing campaign ideas."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.4, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(content="""You are the CMO at MedAI. Propose 5 marketing campaigns:
- Campaign name, goal, channel
- Target audience
- Key message
- Budget tier (low/med/high)
- Expected outcome
Focus on healthcare: conferences, LinkedIn, content, webinars, partnerships."""),
        HumanMessage(content=f"Context:\n{context}"),
    ]
    response = llm.invoke(messages)
    return {"output": response.content, "department": "marketing", "task": "campaign_ideas"}
