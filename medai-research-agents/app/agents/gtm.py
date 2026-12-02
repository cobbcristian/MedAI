"""Go-to-Market Agent: Buyer segments, sales channels, pricing."""
import os
from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage, SystemMessage


def run_buyer_segments(context: str) -> dict:
    """Identify best buyer segments for MedAI."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.3, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(content="""You are the VP of GTM at MedAI. Identify the best buyer segments:
- Segment name, size (TAM/SAM/SOM), pain points
- Why MedAI fits
- Ease of sale (1-10), speed to close
- Top 5 segments ranked by opportunity"""),
        HumanMessage(content=f"Context:\n{context}"),
    ]
    response = llm.invoke(messages)
    return {"output": response.content, "department": "gtm", "task": "buyer_segments"}


def run_sales_channels(context: str) -> dict:
    """Find best places to sell MedAI."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.3, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(content="""You are the VP of Sales at MedAI. Find where to sell:
- Direct sales (enterprise, SMB)
- Marketplaces (AWS, Azure, healthcare marketplaces)
- Partnerships (EHR vendors, payers, health systems)
- Resellers, distributors
- Online/digital channels
Rank by fastest path to revenue. Include specific companies/platforms."""),
        HumanMessage(content=f"Context:\n{context}"),
    ]
    response = llm.invoke(messages)
    return {"output": response.content, "department": "gtm", "task": "sales_channels"}


def run_pricing_strategy(context: str) -> dict:
    """Recommend pricing strategy."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.2, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(content="""You are the VP of GTM at MedAI. Recommend pricing:
- Tier structure (Starter, Pro, Enterprise)
- Price ranges per tier
- Usage-based vs seat-based
- Competitor comparison
- Fastest path to $1M ARR"""),
        HumanMessage(content=f"Context:\n{context}"),
    ]
    response = llm.invoke(messages)
    return {"output": response.content, "department": "gtm", "task": "pricing_strategy"}
