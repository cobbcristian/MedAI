"""LangGraph workflow: Planner -> Researcher -> Analyst -> Critic -> Writer."""
from operator import add
from typing import TypedDict, Annotated
from langgraph.graph import StateGraph, START, END

from app.agents.planner import plan_research
from app.agents.researcher import research
from app.agents.analyst import analyze
from app.agents.critic import critique
from app.agents.writer import write_brief
from app.storage.memory import save_run, get_outputs_dir


class ResearchState(TypedDict):
    topic: str
    plan_raw: str
    search_queries: list
    raw_findings: str
    synthesized_findings: str
    analysis: str
    competitor_table: str
    critique: str
    confidence: int
    brief: str
    generated_at: str
    errors: Annotated[list, add]


def planner_node(state: ResearchState) -> dict:
    """Step 1: Create research plan."""
    try:
        out = plan_research(state["topic"])
        return {
            "plan_raw": out["plan_raw"],
            "search_queries": out["search_queries"],
            "errors": [],
        }
    except Exception as e:
        return {"errors": [f"Planner: {e}"]}


def researcher_node(state: ResearchState) -> dict:
    """Step 2: Web search and synthesize."""
    import os
    provider = os.getenv("WEB_SEARCH_PROVIDER", "duckduckgo")
    try:
        out = research(
            state["topic"],
            state["search_queries"],
            provider=provider,
        )
        return {
            "raw_findings": out.get("raw_findings", ""),
            "synthesized_findings": out.get("synthesized", ""),
            "errors": [],
        }
    except Exception as e:
        return {"errors": [f"Researcher: {e}"]}


def analyst_node(state: ResearchState) -> dict:
    """Step 3: Analyze and extract insights."""
    try:
        out = analyze(state["synthesized_findings"], state["topic"])
        return {
            "analysis": out["analysis"],
            "competitor_table": out.get("competitor_table", ""),
            "errors": [],
        }
    except Exception as e:
        return {"errors": [f"Analyst: {e}"]}


def critic_node(state: ResearchState) -> dict:
    """Step 4: QA and confidence check."""
    try:
        out = critique(
            state["plan_raw"],
            state["synthesized_findings"],
            state["analysis"],
            state["topic"],
        )
        return {
            "critique": out["critique"],
            "confidence": out["confidence"],
            "errors": [],
        }
    except Exception as e:
        return {"errors": [f"Critic: {e}"], "confidence": 5}


def writer_node(state: ResearchState) -> dict:
    """Step 5: Produce executive brief."""
    try:
        out = write_brief(
            state["topic"],
            state["plan_raw"],
            state["synthesized_findings"],
            state["analysis"],
            state["critique"],
            state["confidence"],
        )
        return {
            "brief": out["brief"],
            "generated_at": out["generated_at"],
            "errors": [],
        }
    except Exception as e:
        return {"errors": [f"Writer: {e}"]}


def create_graph() -> StateGraph:
    """Build the research workflow graph."""
    builder = StateGraph(ResearchState)
    builder.add_node("planner", planner_node)
    builder.add_node("researcher", researcher_node)
    builder.add_node("analyst", analyst_node)
    builder.add_node("critic", critic_node)
    builder.add_node("writer", writer_node)

    builder.add_edge(START, "planner")
    builder.add_edge("planner", "researcher")
    builder.add_edge("researcher", "analyst")
    builder.add_edge("analyst", "critic")
    builder.add_edge("critic", "writer")
    builder.add_edge("writer", END)

    return builder.compile()


def run_research(topic: str) -> dict:
    """Run the full research pipeline and return state."""
    graph = create_graph()
    initial: ResearchState = {
        "topic": topic,
        "plan_raw": "",
        "search_queries": [],
        "raw_findings": "",
        "synthesized_findings": "",
        "analysis": "",
        "competitor_table": "",
        "critique": "",
        "confidence": 5,
        "brief": "",
        "generated_at": "",
        "errors": [],
    }
    state = graph.invoke(initial)
    return state
