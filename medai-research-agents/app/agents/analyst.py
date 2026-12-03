"""Analyst Agent: Extracts insights, builds competitor matrix, identifies opportunities."""
import os
from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage, SystemMessage


SYSTEM_PROMPT = """You are a Competitive Intelligence Analyst for MedAI.
Given research findings, extract:
1. **Competitor table** - Name, key features, pricing (if known), positioning, weakness
2. **Market opportunity** - TAM/SAM/SOM estimates, fastest-growing segments
3. **White space** - Gaps competitors don't address that MedAI could
4. **Risks** - Regulatory, competitive, market risks
5. **Top 3 strategic recommendations** for MedAI

Output in clear markdown. Include a CSV-ready competitor table."""


def analyze(findings: str, topic: str) -> dict:
    """Analyze research findings and produce structured insights."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.2, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(content=SYSTEM_PROMPT),
        HumanMessage(content=f"Topic: {topic}\n\nFindings:\n{findings}"),
    ]
    response = llm.invoke(messages)
    return {
        "topic": topic,
        "analysis": response.content,
        "competitor_table": _extract_table(response.content),
    }


def _extract_table(text: str) -> str:
    """Extract markdown table for CSV export."""
    lines = text.split("\n")
    table_lines = []
    in_table = False
    for line in lines:
        if "|" in line and ("---" in line or in_table or table_lines):
            table_lines.append(line)
            in_table = True
        elif in_table and "|" not in line:
            break
    return "\n".join(table_lines) if table_lines else ""
