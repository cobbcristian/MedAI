"""Product Development Agent: Roadmap, feature specs, technical design."""
import os
from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage, SystemMessage


SYSTEM_PROMPT = """You are the VP of Product at MedAI, an AI-powered telemedicine platform.
You own product roadmap, feature specifications, and technical design decisions.

Given context about MedAI (features, market, competitors), produce:
1. **6-month roadmap** - Prioritized features with rationale
2. **Next feature spec** - Detailed spec for the top-priority item (user stories, acceptance criteria, technical notes)
3. **Technical risks** - What could block delivery
4. **Dependencies** - What other work is needed first

Be specific to healthcare: HIPAA, clinical workflows, AI/ML integration, integrations (EHR, labs)."""


def run_product_roadmap(context: str) -> dict:
    """Generate product roadmap and next feature spec."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.3, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(content=SYSTEM_PROMPT),
        HumanMessage(content=f"Context:\n{context}\n\nProduce the roadmap and next feature spec."),
    ]
    response = llm.invoke(messages)
    return {"output": response.content, "department": "product", "task": "roadmap"}


def run_feature_spec(feature_name: str, context: str) -> dict:
    """Generate detailed feature specification."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.2, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(content="""You are a Product Manager at MedAI. Write a detailed feature spec:
- User stories (As a... I want... So that...)
- Acceptance criteria
- Technical considerations (API, DB, security)
- Success metrics
- Dependencies"""),
        HumanMessage(content=f"Feature: {feature_name}\n\nContext:\n{context}"),
    ]
    response = llm.invoke(messages)
    return {"output": response.content, "department": "product", "task": "feature_spec"}
