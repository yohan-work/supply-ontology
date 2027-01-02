import type { IconName } from "@blueprintjs/icons";
import type { Intent } from "@blueprintjs/core";
import type { ImpactKind, OntNode } from "../ontology/types.ts";

/** Meaning tokens. Each state has a label and an icon so color is never the only signal. */
export const IMPACT: Record<ImpactKind, { label: string; intent: Intent; icon: IconName; cls: string }> = {
  COST: { label: "비용", intent: "warning", icon: "dollar", cls: "k-cost" },
  LICENSE: { label: "라이선스", intent: "danger", icon: "endorsed", cls: "k-license" },
  SCREENING_HIT: { label: "목록 일치", intent: "danger", icon: "blocked-person", cls: "k-screening" },
  DELAY: { label: "납기 지연", intent: "warning", icon: "time", cls: "k-delay" },
  DATA_GAP: { label: "데이터 공백", intent: "none", icon: "help", cls: "k-gap" },
};
export const TYPE: Record<OntNode["type"], { label: string; icon: IconName }> = {
  RegulationChange: { label: "변경", icon: "git-commit" }, TariffMeasure: { label: "관세 조치", icon: "percentage" }, ControlMeasure: { label: "통제 조치", icon: "lock" },
  ListedParty: { label: "등재 대상", icon: "blocked-person" }, HSCode: { label: "HTS 코드", icon: "barcode" }, ECCN: { label: "ECCN", icon: "barcode" },
  Part: { label: "부품", icon: "cog" }, Product: { label: "제품", icon: "cube" }, Order: { label: "주문", icon: "shopping-cart" }, Company: { label: "회사", icon: "office" }, Country: { label: "국가", icon: "globe" },
  ControlReason: { label: "통제 사유", icon: "shield" }, ScreeningList: { label: "목록·프로그램", icon: "th-list" }, LegalDocument: { label: "연방관보", icon: "document" }, CfrPart: { label: "CFR 규정", icon: "book" },
};
export const REASONS: Record<string, { label: string; cause: string }> = {
  WRONG_CLASSIFICATION: { label: "분류 오류", cause: "데이터" }, WRONG_OWNERSHIP: { label: "지분 정보 오류", cause: "데이터" }, RULE_NOT_APPLICABLE: { label: "규칙 적용 불가", cause: "규칙" },
  FALSE_MATCH: { label: "잘못된 이름 일치", cause: "규칙" }, DATA_STALE: { label: "오래된 데이터", cause: "데이터" }, AMOUNT_WRONG: { label: "금액 오류", cause: "파이프라인" }, OTHER: { label: "기타", cause: "미분류" },
};
export const DECISION = { OPEN: { label: "검토 전", intent: "none" }, APPROVED: { label: "승인", intent: "success" }, EDITED: { label: "수정", intent: "primary" }, REJECTED: { label: "반려", intent: "danger" } } as const;
export const usd = (n: number) => `USD ${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

/** Link names read from each end, so the explorer can follow a relation in both directions. */
export const LINK: Record<string, { out: string; in: string }> = {
  CUTS_SUPPLY: { out: "공급이 준 품목", in: "공급 변경" }, CREATES: { out: "만든 조치", in: "근거 규정" }, TARGETS: { out: "대상 코드", in: "걸린 조치" }, CLASSIFIED_AS: { out: "분류 코드", in: "이 코드의 품목" }, HAS_ECCN: { out: "수출통제 분류", in: "이 분류의 부품" },
  CONTAINS: { out: "구성 부품", in: "들어가는 곳" }, SUPPLIED_BY: { out: "공급처", in: "공급 품목" }, OF_PRODUCT: { out: "주문 품목", in: "주문" }, BUYER: { out: "구매자", in: "구매 주문" }, SELLER: { out: "판매자", in: "판매 주문" },
  END_USER: { out: "최종 사용자", in: "최종 사용 주문" }, SHIPS_TO: { out: "도착국", in: "이 나라로 가는 주문" }, LOCATED_IN: { out: "소재국", in: "소재 회사·등재 대상" }, OWNED_BY: { out: "지분 소유자", in: "지분 보유 회사" },
  PART_OF: { out: "상위 분류", in: "하위 분류" }, CONTROLLED_FOR: { out: "통제 사유", in: "해당 ECCN" }, REQUIRES_LICENSE_TO: { out: "허가 필요 국가", in: "허가가 필요한 사유" }, LISTED_ON: { out: "오른 목록", in: "등재 대상" },
  LINKED_TO: { out: "연계 대상(OFAC)", in: "이 대상과 연계" }, CITED_IN: { out: "근거 관보", in: "인용한 등재 대상" }, AMENDS: { out: "개정한 규정", in: "개정 관보" }, PUBLISHED_IN: { out: "관보 원문", in: "검토한 변경" },
};
