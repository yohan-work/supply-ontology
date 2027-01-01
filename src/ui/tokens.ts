import type { IconName } from "@blueprintjs/icons";
import type { Intent } from "@blueprintjs/core";
import type { ImpactKind, OntNode } from "../ontology/types.ts";

/** Meaning tokens. Each state has a label and an icon so color is never the only signal. */
export const IMPACT: Record<ImpactKind, { label: string; intent: Intent; icon: IconName; cls: string }> = {
  COST: { label: "비용", intent: "warning", icon: "dollar", cls: "k-cost" },
  LICENSE: { label: "라이선스", intent: "danger", icon: "endorsed", cls: "k-license" },
  SCREENING_HIT: { label: "목록 일치", intent: "danger", icon: "blocked-person", cls: "k-screening" },
  DATA_GAP: { label: "데이터 공백", intent: "none", icon: "help", cls: "k-gap" },
};
export const TYPE: Record<OntNode["type"], { label: string; icon: IconName }> = {
  RegulationChange: { label: "규정 변경", icon: "git-commit" }, TariffMeasure: { label: "관세 조치", icon: "percentage" }, ControlMeasure: { label: "통제 조치", icon: "lock" },
  ListedParty: { label: "등재 대상", icon: "blocked-person" }, HSCode: { label: "HTS 코드", icon: "barcode" }, ECCN: { label: "ECCN", icon: "barcode" },
  Part: { label: "부품", icon: "cog" }, Product: { label: "제품", icon: "cube" }, Order: { label: "주문", icon: "shopping-cart" }, Company: { label: "회사", icon: "office" }, Country: { label: "국가", icon: "globe" },
};
export const REASONS: Record<string, { label: string; cause: string }> = {
  WRONG_CLASSIFICATION: { label: "분류 오류", cause: "데이터" }, WRONG_OWNERSHIP: { label: "지분 정보 오류", cause: "데이터" }, RULE_NOT_APPLICABLE: { label: "규칙 적용 불가", cause: "규칙" },
  FALSE_MATCH: { label: "잘못된 이름 일치", cause: "규칙" }, DATA_STALE: { label: "오래된 데이터", cause: "데이터" }, AMOUNT_WRONG: { label: "금액 오류", cause: "파이프라인" }, OTHER: { label: "기타", cause: "미분류" },
};
export const DECISION = { OPEN: { label: "검토 전", intent: "none" }, APPROVED: { label: "승인", intent: "success" }, EDITED: { label: "수정", intent: "primary" }, REJECTED: { label: "반려", intent: "danger" } } as const;
export const usd = (n: number) => `USD ${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
