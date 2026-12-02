"""Critic Agent: QA - checks claims vs sources, flags weak evidence."""
import os
from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage, SystemMessage


SYSTEM_PROMPT = """You are a Skeptic/QA Analyst for MedAI's research team.
Review the research and analysis for:
1. **Unsupported claims** - Statements without sources or data
2. **Outdated data** - Anything that might be stale (pre-2023)
3. **Logical gaps** - Missing steps in reasoning
4. **Overstated conclusions** - Recommendations that overreach the evidence
5. **Confidence score** - 1-10, how confident should we be in these findings?

Output a brief QA report. Flag critical issues. Suggest what to verify before using."""


def critique(plan: str, findings: str, analysis: str, topic: str) -> dict:
    """Critique the research pipeline output."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.1, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(content=SYSTEM_PROMPT),
        HumanMessage(content=f"""Topic: {topic}

Research plan:
{plan[:1500]}

Findings:
{findings[:2000]}

Analysis:
{analysis[:2000]}

Review for quality and confidence."""),
    ]
    response = llm.invoke(messages)
    return {
        "topic": topic,
        "critique": response.content,
        "confidence": _extract_confidence(response.content),
    }


def _extract_confidence(text: str) -> int:
    """Extract confidence score from critique."""
    import re
    match = re.search(r"confidence[:\s]+(\d+)", text, re.I)
    if match:
        return min(10, max(1, int(match.group(1))))
    match = re.search(r"(\d+)/10", text)
    if match:
        return min(10, max(1, int(match.group(1))))
    return 6  # Default
