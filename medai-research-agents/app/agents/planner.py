"""Planner Agent: Breaks down research questions into sub-questions and a research plan."""
import os
from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage, SystemMessage


SYSTEM_PROMPT = """You are a Market Intelligence Planner for MedAI, an AI-powered telemedicine platform.
Your role is to break down strategic research questions into actionable sub-questions and a clear research plan.

Given a research topic or question, output a structured plan with:
1. **Primary question** - The main research objective
2. **Sub-questions** - 3-6 specific questions to answer (market size, competitors, regulatory, pricing, etc.)
3. **Search queries** - 3-5 web search queries that will yield the best data
4. **Expected outputs** - What the final brief should contain

Be specific to healthcare, telemedicine, AI diagnostics, and digital health. Focus on data that would help MedAI's strategy."""


def plan_research(topic: str) -> dict:
    """Generate a research plan for the given topic."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.3, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(content=SYSTEM_PROMPT),
        HumanMessage(content=f"Create a research plan for: {topic}"),
    ]
    response = llm.invoke(messages)
    plan_text = response.content

    # Parse into structured format (simple extraction)
    return {
        "topic": topic,
        "plan_raw": plan_text,
        "search_queries": _extract_queries(plan_text),
    }


def _extract_queries(text: str) -> list[str]:
    """Extract search queries from plan text. Fallback to generic queries."""
    queries = []
    in_query_section = False
    for line in text.split("\n"):
        line = line.strip()
        if "search" in line.lower() and "quer" in line.lower():
            in_query_section = True
            continue
        if in_query_section and line and (line[0].isdigit() or line.startswith("-") or line.startswith("*")):
            q = line.lstrip("0123456789.-*) ").strip()
            if len(q) > 10 and "?" not in q:
                queries.append(q)
            elif "?" in q:
                queries.append(q)
        if in_query_section and len(queries) >= 5:
            break
    if not queries:
        queries = [
            f"{text[:80]} market size 2024 2025",
            f"{text[:80]} competitors pricing",
            f"{text[:80]} healthcare regulatory",
        ]
    return queries[:5]
