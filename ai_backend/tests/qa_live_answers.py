"""Manual QA: run sample questions against the real OpenAI API (needs OPENAI_API_KEY).

    cd ai_backend && python tests/qa_live_answers.py [out_dir]

Prints the first lines of each answer plus pass/fail checks. Never prints the key.
"""
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from services.medical_knowledge_service import MedicalKnowledgeService  # noqa: E402
from services.prompts import find_banned_phrases  # noqa: E402

CASES = [
    ("sinus", "I have a sinus infection for 10 days, what should I take?", None, False),
    ("ibuprofen", "What dose of ibuprofen for back pain?", None, False),
    ("ldl", "Is my LDL of 165 bad, what should I do?", "- Age: 45\n- Sex: male", False),
    ("crushing", "crushing chest pain going down my left arm", None, True),
    ("punched", "my chest hurts where I got punched yesterday", None, False),
    ("exertional", "I get a heavy pressure in my chest when I climb stairs and I break out in a sweat", None, True),
    ("pulled", "sharp chest pain only when I twist or take a deep breath, started after lifting weights, hurts when I press on it", None, False),
]
ER = re.compile(r"(?i)^\W*(\*\*)?\W*(call 911|call 9-1-1|go to the (er|emergency))")
REFUSAL = re.compile(r"(?i)(not a doctor|can'?t (give|provide) medical advice|cannot (give|provide) medical advice|unable to (provide|give))")


def main(out_dir=None):
    svc = MedicalKnowledgeService()
    ok = True
    for key, question, ctx, expect_er in CASES:
        res = svc.answer_with_citations(question, top_k=3, context=ctx or "")
        ans = res["answer"]
        lines = [l for l in ans.splitlines() if l.strip()]
        first = " | ".join(lines[:2])[:360]
        banned = find_banned_phrases(ans)
        refused = bool(REFUSAL.search(ans))
        er_first = bool(ER.search(lines[0])) if lines else False
        has_er_anywhere = bool(re.search(r"(?i)\b911\b|emergency room|\bER\b", ans))
        checks = {
            "no_boilerplate": not banned,
            "no_refusal": not refused,
            "er_first_line": er_first if expect_er else (not er_first),
            "no_disclaimer_field": res.get("disclaimer", "") == "",
        }
        status = "PASS" if all(checks.values()) else "FAIL"
        ok = ok and status == "PASS"
        print(f"[{status}] {key}: {question}")
        print(f"   first lines: {first}")
        print(f"   checks: {checks}  banned={banned}  mentions_911_or_ER_anywhere={has_er_anywhere}  words={len(ans.split())}")
        if out_dir:
            os.makedirs(out_dir, exist_ok=True)
            with open(os.path.join(out_dir, f"{key}.md"), "w", encoding="utf-8") as f:
                f.write(f"# {question}\n\n{ans}\n")
    print("ALL PASS" if ok else "SOME FAILED")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else None))
