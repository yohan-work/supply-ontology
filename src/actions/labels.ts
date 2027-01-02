import type { Actor, ActionType, OUTCOMES, Role, Status, TEAMS } from "./model.ts";

export const ACTION_LABEL: Record<ActionType, { label: string; icon: "pause" | "help" | "play"; about: string; team: (typeof TEAMS)[number] }> = {
  HOLD_SHIPMENT: { label: "출하 보류", icon: "pause", about: "확인이 끝날 때까지 주문을 멈춰요.", team: "물류" },
  REQUEST_CONFIRMATION: { label: "확인 요청", icon: "help", about: "담당 팀에 사실 확인을 맡겨요.", team: "수출통제" },
  RELEASE_HOLD: { label: "보류 해제", icon: "play", about: "모든 발견이 해소된 주문을 다시 진행해요.", team: "물류" },
};
export const STATUS_LABEL: Record<Status, { label: string; intent: "none" | "primary" | "success" | "warning" | "danger" }> = {
  PROPOSED: { label: "승인 대기", intent: "warning" }, APPROVED: { label: "전송 중", intent: "primary" }, FAILED: { label: "전송 실패", intent: "danger" }, DISPATCHED: { label: "진행 중", intent: "primary" },
  DONE: { label: "완료", intent: "success" }, REJECTED: { label: "반려", intent: "none" }, CANCELLED: { label: "취소", intent: "none" },
};
export const OUTCOME_LABEL: Record<(typeof OUTCOMES)[number], string> = { CLEARED: "문제 없음", ISSUE_CONFIRMED: "문제 확인", NO_REPLY: "응답 없음" };
export const ROLE_LABEL: Record<Role, string> = { ANALYST: "담당자", APPROVER: "승인자" };
export const ACTOR_LABEL: Record<Actor, string> = { ...ROLE_LABEL, AGENT: "AI 초안", SYSTEM: "시스템" };
export const EVENT_LABEL = { PROPOSED: "제안", APPROVED: "승인", REJECTED: "반려", CANCELLED: "취소", DISPATCHED: "전송", DISPATCH_FAILED: "전송 실패", COMPLETED: "완료" } as const;
