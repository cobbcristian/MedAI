"""Project Management Agent: Sprints, tasks, status reports."""
import os
from datetime import datetime
from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage, SystemMessage


def run_sprint_planning(context: str) -> dict:
    """Generate sprint plan and task breakdown."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.2, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(content="""You are the PM at MedAI. Create a 2-week sprint plan:
- Sprint goals
- Task list with estimates (story points or hours)
- Dependencies
- Risks/blockers
- Definition of done
Output as markdown table."""),
        HumanMessage(content=f"Context:\n{context}"),
    ]
    response = llm.invoke(messages)
    return {"output": response.content, "department": "project_mgmt", "task": "sprint_planning"}


def run_status_report(context: str, outputs: dict) -> dict:
    """Generate executive status report."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.2, api_key=os.getenv("OPENAI_API_KEY"))
    outputs_str = "\n\n".join(f"**{k}**:\n{v.get('output', v)[:500]}..." for k, v in list(outputs.items())[:5])
    messages = [
        SystemMessage(content="""You are the PM at MedAI. Create a weekly status report:
- Key accomplishments
- In progress
- Blockers
- Next week priorities
- Risks
- Resource needs"""),
        HumanMessage(content=f"Department outputs this cycle:\n{outputs_str}\n\nContext:\n{context}"),
    ]
    response = llm.invoke(messages)
    return {"output": response.content, "department": "project_mgmt", "task": "status_report"}
