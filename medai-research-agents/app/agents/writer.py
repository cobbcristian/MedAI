"""Writer Agent: Produces executive brief and attachments."""
import os
from datetime import datetime
from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage, SystemMessage


SYSTEM_PROMPT = """You are an Executive Report Writer for MedAI.
Produce a board-ready strategic brief in markdown with:
1. **Executive Summary** - 3-5 bullet points
2. **Market Overview** - Size, growth, key segments
3. **Competitive Landscape** - Top competitors, positioning, gaps
4. **Regulatory & Risk** - Key considerations
5. **Top 5 Opportunities This Month** - Actionable items
6. **Risks & Unknowns** - What to monitor
7. **Recommendations** - Prioritized next steps
8. **Sources / Citations** - Links and references

Keep it scannable. Use bullets. No fluff."""


def write_brief(
    topic: str,
    plan: str,
    findings: str,
    analysis: str,
    critique: str,
    confidence: int,
) -> dict:
    """Produce the final executive brief."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.3, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(content=SYSTEM_PROMPT),
        HumanMessage(content=f"""Topic: {topic}
QA Confidence: {confidence}/10

Research Plan:
{plan[:1000]}

Findings:
{findings[:2500]}

Analysis:
{analysis[:2500]}

QA Notes:
{critique[:1000]}

Produce the executive brief. Incorporate QA feedback. Be concise."""),
    ]
    response = llm.invoke(messages)
    return {
        "topic": topic,
        "brief": response.content,
        "generated_at": datetime.now().isoformat(),
        "confidence": confidence,
    }
