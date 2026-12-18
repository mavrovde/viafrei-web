/**
 * What a motorway page writes once its card reads answered (`resolveMotorwayPageStreamed`'s `late`), after its head, H1
 * and lead have left: the whole fragment without its root, first block, lead and Ampel (`motorwayHeadOf`, `liftAmpel`),
 * the Ampel, the raw fragment (the roads the "Weiter" row names) and an exit page's place cards.
 */
import type { MotorwayLate } from "./motorway-page.js";
import type { Lang } from "../site/pages.js";
import type { ObjectArea } from "./object-area.js";
import { motorwayHeadOf } from "./motorway-head.js";
import { liftAmpel } from "./motorway-ampel.js";

export type MotorwayLateView = {
  readonly html: string;
  readonly ampel: string | null;
  readonly fragment: string;
  readonly area: ObjectArea | undefined;
};

export function motorwayLateOf(road: string, lang: Lang, late: MotorwayLate): MotorwayLateView {
  const lifted = liftAmpel(motorwayHeadOf(road, late.html, lang).html);
  return { html: lifted.html, ampel: lifted.ampel, fragment: late.html, area: late.area };
}
