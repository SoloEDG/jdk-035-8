import type { Command, GuardPerception, LockerSide, RunEvent } from "@/shared/world";
import type { Objective } from "./objective";

interface Report {
  turn: number;
  before: Objective;
  after: Objective;
  observations: readonly GuardPerception[];
  identified: readonly string[];
  command: Command;
  hiddenBefore: boolean;
  hiddenAfter: boolean;
  crossingStarted: boolean;
  crossingGuardId: string | null;
}

export const initialEvent: RunEvent = { turn: 0, tone: "neutral", text: "已进入静默档案馆" };

const sideName: Record<LockerSide, string> = { north: "北门", south: "南门" };

export function describeTurn({
  turn, before, after, observations, identified, command, hiddenBefore, hiddenAfter, crossingStarted, crossingGuardId
}: Report): RunEvent[] {
  const entries: RunEvent[] = [];
  if (before.securedAt === null && after.securedAt !== null) entries.push({ turn, tone: "objective", text: "已取得档案核心" });
  if (after.phase === "caught") entries.push({ turn, tone: "alert", text: "玩家已被截获" });
  if (after.phase === "escaped") entries.push({ turn, tone: "objective", text: "档案核心已撤离" });

  if (command.type === "toggleDoor") {
    entries.push({ turn, tone: "neutral", text: `扳动${sideName[command.side]}` });
  }
  if (command.type === "hide" && hiddenAfter) {
    entries.push({ turn, tone: "neutral", text: `钻入藏身柜，预定从${sideName[command.exit]}离开` });
  }
  if (command.type === "leave" && hiddenBefore && !hiddenAfter) {
    entries.push({ turn, tone: "neutral", text: `从${sideName[command.side]}离开藏身柜` });
  }
  if (crossingStarted && crossingGuardId) {
    entries.push({ turn, tone: "alert", text: `守卫 ${crossingGuardId} 进入藏身柜穿行` });
  }

  for (const observation of observations) {
    if (!identified.includes(observation.id)) continue;
    const detail = observation.sawPlayer ? "观察到移动" : "听见脚步";
    entries.push({ turn, tone: "alert", text: `守卫 ${observation.id} ${detail}，转入调查` });
  }
  return entries;
}
