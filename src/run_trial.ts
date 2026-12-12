import {
  resolve_deadline,
  type StimBank,
  type TaskSettings,
  type TrialBuilder,
  type TrialSnapshot
} from "psyflow-web";

import { CHOICE_GAMBLE, CHOICE_SAFE, type Offer } from "./utils";

interface DecisionOutcome {
  responseKey: string;
  chosenOption: string;
  timedOut: boolean;
  rtS: number | null;
  choseGamble: boolean | null;
}

function normalizeKey(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

function asNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function getTriggerCode(triggerMap: Record<string, unknown>, key: string, fallback: number): number {
  const value = Number(triggerMap[key]);
  return Number.isFinite(value) ? value : fallback;
}

function readDecisionOutcome(snapshot: TrialSnapshot, safeKey: string, gambleKey: string): DecisionOutcome {
  const responseKey = normalizeKey(snapshot.units.decision?.response);
  const timedOut = responseKey !== safeKey && responseKey !== gambleKey;
  if (timedOut) {
    return {
      responseKey: "",
      chosenOption: "",
      timedOut: true,
      rtS: null,
      choseGamble: null
    };
  }
  const choseGamble = responseKey === gambleKey;
  return {
    responseKey,
    chosenOption: choseGamble ? CHOICE_GAMBLE : CHOICE_SAFE,
    timedOut: false,
    rtS: asNumber(snapshot.units.decision?.rt),
    choseGamble
  };
}

function toRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, unknown>;
}

export function run_trial(
  trial: TrialBuilder,
  offer: Offer,
  context: {
    settings: TaskSettings;
    stimBank: StimBank;
    block_id: string;
    block_idx: number;
  }
): TrialBuilder {
  const { settings, stimBank, block_id, block_idx } = context;
  const conditionName = offer.condition;
  const trialId = trial.trial_id;
  const blockTrialNumber = trial.trial_index + 1;

  const triggerMap = (settings.triggers ?? {}) as Record<string, unknown>;
  const choiceSafeTrigger = getTriggerCode(triggerMap, "choice_safe", 31);
  const choiceGambleTrigger = getTriggerCode(triggerMap, "choice_gamble", 32);
  const choiceTimeoutTrigger = getTriggerCode(triggerMap, "choice_timeout", 33);

  const safeKey = String(settings.safe_key ?? "f").trim().toLowerCase();
  const gambleKey = String(settings.gamble_key ?? "j").trim().toLowerCase();
  const responseKeys = [safeKey, gambleKey];
  const choiceLabels = toRecord(settings.choice_labels);
  const safeLabel = String(choiceLabels[CHOICE_SAFE] ?? CHOICE_SAFE);
  const gambleLabel = String(choiceLabels[CHOICE_GAMBLE] ?? CHOICE_GAMBLE);
  const feedbackTemplate = String(settings.feedback_choice_template);

  const fixationDuration = settings.fixation_duration as number[];
  const decisionDeadline = Number(settings.decision_deadline);
  const feedbackDuration = Number(settings.feedback_duration);
  const itiDuration = settings.iti_duration as number[];

  trial
    .unit("fixation")
    .addStim(stimBank.get("fixation"))
    .setContext({
      trial_id: trialId,
      phase: "fixation",
      deadline_s: resolve_deadline(fixationDuration),
      valid_keys: [],
      block_id,
      condition_id: conditionName,
      task_factors: {
        stage: "fixation",
        offer_id: offer.offer_id,
        block_idx,
        trial_id: trialId
      },
      stim_id: "fixation"
    })
    .show({ onset_trigger: Number(triggerMap.fixation_onset), duration: fixationDuration })
    .to_dict();

  trial
    .unit("decision")
    .addStim(
      stimBank.get_and_format("frame_label", {
        frame_label: offer.frame_label
      })
    )
    .addStim(
      stimBank.get_and_format("scenario_text", {
        scenario_text: offer.scenario_text
      })
    )
    .addStim(
      stimBank.get_and_format("safe_option_text", {
        safe_option_text: offer.safe_text
      })
    )
    .addStim(
      stimBank.get_and_format("gamble_option_text", {
        gamble_option_text: offer.gamble_text
      })
    )
    .addStim(
      stimBank.get_and_format("key_hint", {
        safe_key: safeKey.toUpperCase(),
        gamble_key: gambleKey.toUpperCase()
      })
    )
    .setContext({
      trial_id: trialId,
      phase: "decision",
      deadline_s: resolve_deadline(decisionDeadline),
      valid_keys: responseKeys,
      block_id,
      condition_id: conditionName,
      task_factors: {
        stage: "decision",
        offer_id: offer.offer_id,
        safe_key: safeKey,
        gamble_key: gambleKey,
        block_idx,
        trial_id: trialId,
        block_trial_index: blockTrialNumber
      },
      stim_id: "frame_label+scenario_text+safe_option_text+gamble_option_text+key_hint"
    })
    .captureResponse({
      keys: responseKeys,
      onset_trigger: Number(triggerMap.decision_onset), duration: decisionDeadline,
      response_trigger: {
        [safeKey]: choiceSafeTrigger,
        [gambleKey]: choiceGambleTrigger
      },
      timeout_trigger: choiceTimeoutTrigger
    })
    .to_dict();

  trial
    .unit("feedback")
    .addStim((snapshot: TrialSnapshot) => {
      const outcome = readDecisionOutcome(snapshot, safeKey, gambleKey);
      if (outcome.timedOut) {
        return stimBank.get("feedback_timeout");
      }
      const choiceLabel = outcome.choseGamble ? gambleLabel : safeLabel;
      const chosenText = feedbackTemplate.replace("{choice_label}", choiceLabel);
      return stimBank.get_and_format("feedback_choice", {
        chosen_text: chosenText
      });
    })
    .setContext({
      trial_id: trialId,
      phase: "feedback",
      deadline_s: resolve_deadline(feedbackDuration),
      valid_keys: [],
      block_id,
      condition_id: conditionName,
      task_factors: {
        stage: "feedback",
        offer_id: offer.offer_id,
        block_idx,
        trial_id: trialId,
        block_trial_index: blockTrialNumber
      },
      stim_id: "feedback"
    })
    .show({ onset_trigger: Number(triggerMap.feedback_onset), duration: feedbackDuration })
    .to_dict();

  trial
    .unit("iti")
    .addStim(stimBank.get("fixation"))
    .setContext({
      trial_id: trialId,
      phase: "iti",
      deadline_s: resolve_deadline(itiDuration),
      valid_keys: [],
      block_id,
      condition_id: conditionName,
      task_factors: {
        stage: "iti",
        block_idx,
        trial_id: trialId,
        block_trial_index: blockTrialNumber
      },
      stim_id: "fixation"
    })
    .show({ onset_trigger: Number(triggerMap.iti_onset), duration: itiDuration })
    .to_dict();

  trial.finalize((snapshot, _runtime, helpers) => {
    const outcome = readDecisionOutcome(snapshot, safeKey, gambleKey);
    helpers.setTrialState("condition", conditionName);
    helpers.setTrialState("condition_id", conditionName);
    helpers.setTrialState("offer_id", offer.offer_id);
    helpers.setTrialState("terminal_ev_safe", offer.terminal_ev_safe);
    helpers.setTrialState("terminal_ev_gamble", offer.terminal_ev_gamble);
    helpers.setTrialState("response_key", outcome.responseKey);
    helpers.setTrialState("chosen_option", outcome.chosenOption);
    helpers.setTrialState("timed_out", outcome.timedOut);
    helpers.setTrialState("rt_s", outcome.rtS);
    helpers.setTrialState("chose_gamble", outcome.choseGamble);
    helpers.setTrialState("safe_key", safeKey);
    helpers.setTrialState("gamble_key", gambleKey);
    helpers.setTrialState("frame_label", offer.frame_label);
    helpers.setTrialState("scenario_text", offer.scenario_text);
    helpers.setTrialState("safe_option_text", offer.safe_text);
    helpers.setTrialState("gamble_option_text", offer.gamble_text);
    helpers.setTrialState("ev_safe", offer.ev_safe);
    helpers.setTrialState("ev_gamble", offer.ev_gamble);
    helpers.setTrialState("endowment", offer.endowment);
    helpers.setTrialState("sure_amount", offer.sure_amount);
    helpers.setTrialState("gamble_gain", offer.gamble_gain);
    helpers.setTrialState("gamble_loss", offer.gamble_loss);
    helpers.setTrialState("gamble_gain_prob", offer.gamble_gain_prob);
  });

  return trial;
}
