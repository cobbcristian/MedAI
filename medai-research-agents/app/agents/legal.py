"""Legal/Compliance Agent: Regulatory, HIPAA, FDA."""
import os
from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage, SystemMessage


def run_regulatory_check(context: str) -> dict:
    """Check regulatory landscape for MedAI."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.1, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(content="""You are the Chief Compliance Officer at MedAI. Assess regulatory landscape:
- HIPAA requirements for AI telemedicine
- FDA guidance on AI/ML in healthcare (SaMD, etc.)
- State telehealth laws (key states)
- ONC/TEFCA considerations
- Recent 2024-2025 updates
- Risk level per area (low/med/high)
- Action items"""),
        HumanMessage(content=f"Context:\n{context}"),
    ]
    response = llm.invoke(messages)
    return {"output": response.content, "department": "legal", "task": "regulatory_check"}


def run_compliance_audit(context: str) -> dict:
    """Generate compliance audit checklist."""
    llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.1, api_key=os.getenv("OPENAI_API_KEY"))
    messages = [
        SystemMessage(content="""You are the CCO at MedAI. Create compliance audit checklist:
- HIPAA: BAA, encryption, access controls, audit logs
- SOC 2 considerations
- Data retention, deletion
- Vendor management
- Incident response
- Checklist format with pass/fail criteria"""),
        HumanMessage(content=f"Context:\n{context}"),
    ]
    response = llm.invoke(messages)
    return {"output": response.content, "department": "legal", "task": "compliance_audit"}
