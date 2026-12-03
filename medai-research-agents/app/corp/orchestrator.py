"""Orchestrator: Runs full corp cycle - all departments, then executive brief."""
import os
from datetime import datetime
from app.agents.pilot_ops import run_operations_bundle
from app.agents.client_acquisition import run_acquisition_bundle
from app.workflows.market_research_graph import run_research
from app.agents.product_development import run_product_roadmap
from app.agents.gtm import run_buyer_segments, run_sales_channels, run_pricing_strategy
from app.agents.project_management import run_sprint_planning, run_status_report
from app.agents.marketing import run_positioning, run_campaign_ideas
from app.agents.sales import run_lead_list, run_outreach_strategy
from app.agents.legal import run_regulatory_check, run_compliance_audit
from app.storage.corp_memory import save_cycle, load_latest_cycle, build_context


BASE_CONTEXT = """
MedAI is an AI-powered telemedicine platform with:
- Patient dashboard, symptom checker, medical records, video consultations
- AI scan analysis, bloodwork parsing, medication/vaccination tracking
- Surgical guides, doctor copilot, security/compliance tools
- React frontend, FastAPI backend, OpenAI integration
- Target: healthcare providers, clinics, health systems, insurers
"""


def _run_research(topic: str) -> dict:
    """Run market research pipeline."""
    state = run_research(topic)
    return {"output": state.get("brief", state.get("analysis", str(state))), "department": "research"}


def _run_executive_brief(outputs: dict, priorities: list) -> str:
    """CEO: Synthesize all department outputs into exec brief."""
    from langchain_openai import ChatOpenAI
    from langchain_core.messages import HumanMessage, SystemMessage

    ctx = build_context(outputs, priorities)
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.3, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(content="""You are the CEO of MedAI. Synthesize all department outputs into an executive brief:
1. **Strategic Summary** - Key insights across all departments
2. **Top 5 Priorities** - What to do next, ranked
3. **Risks** - What could block us
4. **Opportunities** - Where we're winning
5. **Resource Needs** - What we need to execute
6. **Next Cycle Focus** - What each department should focus on next
Be decisive. No fluff."""),
        HumanMessage(content=f"Department outputs:\n\n{ctx}\n\nProduce the executive brief."),
    ]
    response = llm.invoke(messages)
    return response.content


def run_department(dept: str, context: str, outputs_so_far: dict) -> dict:
    """Run a single department's tasks."""
    outputs_so_far = outputs_so_far or {}
    ctx = context or BASE_CONTEXT
    if outputs_so_far:
        ctx = build_context(outputs_so_far) + "\n\n" + ctx

    result = {}
    if dept == "research":
        result = _run_research("AI telemedicine market 2024-2026, competitors, regulatory")
    elif dept == "product":
        result = run_product_roadmap(ctx)
    elif dept == "gtm":
        r1 = run_buyer_segments(ctx)
        r2 = run_sales_channels(ctx)
        r3 = run_pricing_strategy(ctx)
        result = {"output": f"{r1['output']}\n\n---\n{r2['output']}\n\n---\n{r3['output']}", "department": "gtm"}
    elif dept == "project_mgmt":
        result = run_sprint_planning(ctx)
    elif dept == "marketing":
        r1 = run_positioning(ctx)
        r2 = run_campaign_ideas(ctx)
        result = {"output": f"{r1['output']}\n\n---\n{r2['output']}", "department": "marketing"}
    elif dept == "sales":
        r1 = run_lead_list(ctx)
        r2 = run_outreach_strategy(ctx)
        result = {"output": f"{r1['output']}\n\n---\n{r2['output']}", "department": "sales"}
    elif dept == "operations":
        vertical = os.getenv("MEDAI_TARGET_VERTICAL", "independent primary care")
        result = run_operations_bundle(ctx, vertical=vertical)
    elif dept == "acquisition":
        vertical = os.getenv("MEDAI_TARGET_VERTICAL", "independent primary care")
        metro = os.getenv("MEDAI_TARGET_METRO", "")
        result = run_acquisition_bundle(ctx, vertical=vertical, metro=metro)
    elif dept == "legal":
        r1 = run_regulatory_check(ctx)
        r2 = run_compliance_audit(ctx)
        result = {"output": f"{r1['output']}\n\n---\n{r2['output']}", "department": "legal"}

    return result


def run_corp_cycle(
    research_topic: str = "AI telemedicine market 2024-2026, competitors, regulatory",
    departments: list[str] | None = None,
    priorities: list[str] | None = None,
) -> dict:
    """
    Run a full corp cycle: all departments, then executive synthesis.

    departments: list of dept names to run. Default: all.
    priorities: strategic priorities for this cycle.
    """
    if departments is None:
        departments = [
            "research",
            "product",
            "gtm",
            "project_mgmt",
            "marketing",
            "sales",
            "operations",
            "legal",
        ]

    priorities = priorities or ["revenue", "product-market fit", "compliance"]
    outputs = {}
    context = BASE_CONTEXT

    # Load previous cycle for context
    prev = load_latest_cycle()
    if prev:
        context += f"\n\nPrevious cycle ({prev.get('cycle_id', '')}):\n"
        context += prev.get("exec_brief", "")[:500] + "..."

    # Run each department
    for dept in departments:
        try:
            result = run_department(dept, context, outputs)
            if result:
                outputs[dept] = result
                context = build_context(outputs) + "\n\n" + BASE_CONTEXT
        except Exception as e:
            outputs[dept] = {"output": f"Error: {e}", "department": dept, "error": str(e)}

    # Project management status report (uses all outputs)
    try:
        pm_report = run_status_report(context, outputs)
        outputs["project_mgmt"] = pm_report
    except Exception as e:
        outputs["project_mgmt"] = {"output": f"Status report error: {e}", "department": "project_mgmt"}

    # Executive brief
    exec_brief = _run_executive_brief(outputs, priorities)

    # Save cycle
    cycle_id = datetime.now().strftime("%Y%m%d_%H%M")
    save_cycle(cycle_id, outputs, exec_brief)

    return {
        "cycle_id": cycle_id,
        "outputs": outputs,
        "exec_brief": exec_brief,
        "departments_run": departments,
    }
