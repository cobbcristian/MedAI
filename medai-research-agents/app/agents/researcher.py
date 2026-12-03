"""Researcher Agent: Uses web search to gather sources and synthesize findings."""
import os
from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage, SystemMessage

# Try OpenAI Responses API with web_search; fallback to DuckDuckGo
try:
    from duckduckgo_search import DDGS
    HAS_DUCKDUCKGO = True
except ImportError:
    HAS_DUCKDUCKGO = False


def web_search_duckduckgo(queries: list[str], max_results: int = 5) -> str:
    """Search the web using DuckDuckGo (no API key required)."""
    if not HAS_DUCKDUCKGO:
        return "DuckDuckGo search not available. Install: pip install duckduckgo-search"
    all_results = []
    with DDGS() as ddgs:
        for q in queries[:3]:  # Limit to 3 queries to avoid rate limits
            try:
                results = list(ddgs.text(q, max_results=max_results))
                for r in results:
                    all_results.append(f"**{r.get('title', '')}**\n{r.get('body', '')}\nSource: {r.get('href', '')}")
            except Exception as e:
                all_results.append(f"Search error for '{q}': {e}")
    return "\n\n---\n\n".join(all_results) if all_results else "No search results found."


def web_search_openai_responses(query: str) -> str:
    """Use OpenAI Responses API with web_search tool (requires recent openai package)."""
    try:
        from openai import OpenAI
        client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))
        response = client.responses.create(
            model="gpt-4o",
            input=f"Research and summarize with citations: {query}",
            tools=[{"type": "web_search"}],
        )
        # Extract text from response
        if hasattr(response, "output_text"):
            return response.output_text
        if hasattr(response, "output") and response.output:
            for item in response.output:
                if hasattr(item, "content") and item.content:
                    for c in item.content:
                        if hasattr(c, "text"):
                            return c.text
        return str(response)
    except Exception as e:
        return f"OpenAI Responses API error: {e}. Falling back to DuckDuckGo."


def research(topic: str, search_queries: list[str], provider: str = "duckduckgo") -> dict:
    """Run web research and synthesize findings."""
    if provider == "openai" and os.getenv("OPENAI_API_KEY"):
        # Single comprehensive query for OpenAI Responses API
        combined = f"MedAI telemedicine: {topic}. " + " ".join(search_queries[:2])
        raw_findings = web_search_openai_responses(combined)
    else:
        raw_findings = web_search_duckduckgo(search_queries)

    # Synthesize with LLM
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.2, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(content="""You are a Market Research Analyst for MedAI. Synthesize the web search results into structured findings.
Include: market size/estimates, key competitors, regulatory notes, pricing insights, and opportunities.
Cite sources when possible. Be concise but data-rich."""),
        HumanMessage(content=f"Topic: {topic}\n\nSearch results:\n{raw_findings}\n\nSynthesize into structured findings."),
    ]
    response = llm.invoke(messages)
    return {
        "topic": topic,
        "raw_findings": raw_findings[:3000],  # Truncate for state
        "synthesized": response.content,
    }
