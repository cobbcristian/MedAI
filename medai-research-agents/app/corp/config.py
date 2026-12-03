"""Corp configuration: departments, roles, task types."""
from enum import Enum
from typing import TypedDict


class Department(str, Enum):
    RESEARCH = "research"
    PRODUCT = "product"
    GTM = "gtm"
    PROJECT_MGMT = "project_mgmt"
    MARKETING = "marketing"
    SALES = "sales"
    LEGAL = "legal"
    EXECUTIVE = "executive"


class TaskType(str, Enum):
    MARKET_RESEARCH = "market_research"
    COMPETITOR_ANALYSIS = "competitor_analysis"
    PRODUCT_ROADMAP = "product_roadmap"
    FEATURE_SPEC = "feature_spec"
    USER_RESEARCH = "user_research"
    BUYER_SEGMENTS = "buyer_segments"
    SALES_CHANNELS = "sales_channels"
    PRICING_STRATEGY = "pricing_strategy"
    SPRINT_PLANNING = "sprint_planning"
    STATUS_REPORT = "status_report"
    POSITIONING = "positioning"
    CAMPAIGN_IDEAS = "campaign_ideas"
    LEAD_LIST = "lead_list"
    OUTREACH_STRATEGY = "outreach_strategy"
    REGULATORY_CHECK = "regulatory_check"
    COMPLIANCE_AUDIT = "compliance_audit"
    EXEC_BRIEF = "exec_brief"


DEPARTMENT_TASKS = {
    Department.RESEARCH: [
        TaskType.MARKET_RESEARCH,
        TaskType.COMPETITOR_ANALYSIS,
        TaskType.USER_RESEARCH,
    ],
    Department.PRODUCT: [
        TaskType.PRODUCT_ROADMAP,
        TaskType.FEATURE_SPEC,
    ],
    Department.GTM: [
        TaskType.BUYER_SEGMENTS,
        TaskType.SALES_CHANNELS,
        TaskType.PRICING_STRATEGY,
    ],
    Department.PROJECT_MGMT: [
        TaskType.SPRINT_PLANNING,
        TaskType.STATUS_REPORT,
    ],
    Department.MARKETING: [
        TaskType.POSITIONING,
        TaskType.CAMPAIGN_IDEAS,
    ],
    Department.SALES: [
        TaskType.LEAD_LIST,
        TaskType.OUTREACH_STRATEGY,
    ],
    Department.LEGAL: [
        TaskType.REGULATORY_CHECK,
        TaskType.COMPLIANCE_AUDIT,
    ],
    Department.EXECUTIVE: [
        TaskType.EXEC_BRIEF,
    ],
}


class CorpContext(TypedDict):
    company: str
    product: str
    stage: str
    recent_outputs: dict
    priorities: list
    last_cycle: str
