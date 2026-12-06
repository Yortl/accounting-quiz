import json
from pathlib import Path

Q = json.loads((Path(__file__).parent / "data" / "questions.json").read_text())

assert len(Q) == 1000
assert [q["id"] for q in Q] == list(range(1, 1001))
assert len({q["q"] for q in Q}) == 1000

for q in Q:
    assert q["type"] in ("single", "multi", "judge"), q["id"]
    assert q["q"].strip(), q["id"]
    assert q["exp"].strip() and len(q["exp"]) >= 20, q["id"]
    if q["type"] == "judge":
        assert q["ans"] in ("对", "错"), q
        assert not q["opts"], q
    else:
        assert [o["k"] for o in q["opts"]] == list("ABCD"), q["id"]
        assert q["ans"] and set(q["ans"]) <= set("ABCD"), q["id"]
        if q["type"] == "single":
            assert len(q["ans"]) == 1, q["id"]
        else:
            assert len(q["ans"]) >= 2, q["id"]
            assert q["ans"] == "".join(sorted(q["ans"])), q["id"]

# spot-check computation questions against the answer key
byid = {q["id"]: q for q in Q}
checks = {
    801: "C",  # 目标销售额 (1500/0.75 + 4000) / 0.3 = 20000
    806: "B",  # 直接材料价格差异 1600 × (0.5-0.45) = 80 不利
    807: "A",  # 因素分析替代 Y: (200+55)×10 - 2500 = 50
    808: "B",  # 变动成本加成 22 × 1.8 = 39.6
    817: "C",  # EVA 44.75 - 890×4% = 9.15
    834: "B",  # 预付年金 600×(4.8534+1) ≈ 3510
    835: "C",  # 原始投资 2500 + 500 = 3000
    843: "C",  # 直接材料价格差异 2000×(20-18) = 4000
    844: "D",  # 变动制造费用效率差异 (1500/5)×1.5 = 450
}
for qid, ans in checks.items():
    assert byid[qid]["ans"] == ans, (qid, byid[qid]["ans"])
print("questions.json OK:", len(Q), "questions")
