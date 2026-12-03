# MedAI Corp – Full Agentic Team

A complete agentic team simulating a real corporation: research, product, GTM, project management, marketing, sales, legal, and executive synthesis. **Agent-operated:** the AI runs the corp and does the work when you ask (e.g. "run the corp", "do the research", "run the team"). You don't need to run scripts yourself.

## Departments (Agents)

| Department | Role | Outputs |
|------------|------|---------|
| **Research** | Market Intelligence | Market brief, competitors, regulatory |
| **Product** | VP Product | Roadmap, feature specs |
| **GTM** | VP GTM | Buyer segments, sales channels, pricing |
| **Project Mgmt** | PM | Sprint plans, status reports |
| **Marketing** | CMO | Positioning, campaign ideas |
| **Sales** | VP Sales | Lead lists, outreach strategy |
| **Legal** | CCO | Regulatory check, compliance audit |
| **Executive** | CEO | Synthesized exec brief |

## Quick Start

```bash
cd medai-research-agents
pip install -r requirements.txt
cp .env.example .env
# Add OPENAI_API_KEY=sk-...
python scripts/run_corp.py
```

## Run Options

| Command | What it does |
|---------|--------------|
| `python scripts/run_corp.py` | Full cycle – all 7 departments |
| `python scripts/run_corp.py --quick` | Skip research (faster) |
| `python scripts/run_corp.py -d product gtm marketing` | Specific departments |
| `python scripts/run_weekly_brief.py -t "topic"` | Research-only pipeline |
| `python scripts/run_scheduled.py` | One-off for cron/Task Scheduler |
| `python scripts/run_daemon.py` | Daemon – runs every 24h |
| `python scripts/run_daemon.py --once` | Single cycle, exit |

## Outputs

- `outputs/corp/exec_brief_<cycle>.md` – Executive brief
- `outputs/corp/cycle_<cycle>.json` – Full department outputs
- `outputs/brief_*.md`, `outputs/competitors_*.csv` – Research pipeline outputs

## Scheduling (24/7-style)

**Cron (Linux/Mac):**
```bash
0 8 * * * cd /path/to/medai-research-agents && python scripts/run_scheduled.py
```

**Windows Task Scheduler:** Create daily task → `python scripts/run_scheduled.py`

**Daemon (runs in foreground):**
```bash
python scripts/run_daemon.py --hours 12
```

## Project Structure

```
medai-research-agents/
├── app/
│   ├── agents/
│   │   ├── planner.py, researcher.py, analyst.py, critic.py, writer.py  # Research
│   │   ├── product_development.py
│   │   ├── gtm.py
│   │   ├── project_management.py
│   │   ├── marketing.py
│   │   ├── sales.py
│   │   └── legal.py
│   ├── corp/
│   │   ├── config.py
│   │   └── orchestrator.py
│   ├── workflows/
│   │   └── market_research_graph.py
│   └── storage/
│       ├── memory.py
│       └── corp_memory.py
├── scripts/
│   ├── run_corp.py
│   ├── run_weekly_brief.py
│   ├── run_scheduled.py
│   └── run_daemon.py
└── outputs/
```

## Requirements

- Python 3.10+
- `OPENAI_API_KEY`
- `duckduckgo-search` (free web search)
