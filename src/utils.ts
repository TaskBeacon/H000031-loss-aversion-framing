import { PythonRandom, type ReducedTrialRow, type TaskSettings } from "psyflow-web";

export const COND_GAIN = "gain_frame";
export const COND_LOSS = "loss_frame";
export const COND_MIXED = "mixed_frame";

export const CHOICE_SAFE = "safe";
export const CHOICE_GAMBLE = "gamble";

export interface Offer {
  condition: string;
  offer_id: string;
  frame_label: string;
  scenario_text: string;
  safe_text: string;
  gamble_text: string;
  terminal_ev_safe: number;
  terminal_ev_gamble: number;
  ev_safe: number;
  ev_gamble: number;
  endowment: number;
  sure_amount: number;
  gamble_gain: number;
  gamble_loss: number;
  gamble_gain_prob: number;
}

type Row = {offer_id: string} & Record<string, number>;
type Banks = Record<string, Row[]>;
const frames = [COND_GAIN, COND_LOSS, COND_MIXED];

export function buildOffers(settings: TaskSettings): Map<string, Offer> {
  const banks = settings.offer_banks as Banks;
  const text = settings.offer_text as Record<string, string>;
  const labels = settings.choice_labels as Record<string, string>;
  const offers = new Map<string, Offer>();
  if (settings.safe_key === settings.gamble_key || settings.condition_weights != null)
    throw new Error("Paired offers require distinct keys and unweighted scheduling");
  for (const condition of frames) {
    if (banks[condition].length !== 4) throw new Error("Expected four offers per frame");
    for (const row of banks[condition]) {
      const id = row.offer_id;
      if (!id || offers.has(id)) throw new Error("Invalid or duplicate offer ID");
      const budget = row.endowment ?? 0;
      const gain = condition === COND_GAIN;
      const loss = condition === COND_LOSS;
      const sure = gain ? row.sure_keep : loss ? -row.sure_loss : row.sure_amount;
      const high = gain ? row.gamble_keep : loss ? 0 : row.gamble_gain;
      const low = gain ? 0 : row.gamble_loss;
      const prob = gain ? row.gamble_prob : loss ? 1-row.gamble_loss_prob : row.gamble_gain_prob;
      if (![budget, sure, high, low].every(Number.isInteger) || !(-low < sure && sure < high))
        throw new Error("Invalid monetary amounts");
      const pct = Math.round(prob * 100);
      if (!(prob > 0 && prob < 1) || Math.abs(prob * 100 - pct) > 1e-8)
        throw new Error("Expected an interior whole-percent probability");
      const line = (action:string, n:number) => text[action].replace("{amount}", String(n));
      const safe = line(gain ? "keep" : loss || sure < 0 ? "lose" : "gain", Math.abs(sure));
      const best = line(gain ? "keep" : loss ? "lose" : "gain", high);
      const worst = line(gain ? "keep" : "lose", low);
      const ev = (pct*high - (100-pct)*low)/100;
      const offset = loss ? budget : 0;
      offers.set(id, {
        condition, offer_id:id, frame_label:text.heading,
        scenario_text:budget ? text.budget.replace("{budget}", String(budget)) : text.mixed,
        safe_text:labels.safe+"\n"+safe,
        gamble_text:labels.gamble+"\n"+pct+"% "+best+"\n"+(100-pct)+"% "+worst,
        ev_safe:sure, ev_gamble:ev, terminal_ev_safe:offset+sure, terminal_ev_gamble:offset+ev,
        endowment:budget, sure_amount:sure, gamble_gain:high, gamble_loss:low, gamble_gain_prob:pct/100
      });
    }
  }
  banks[COND_GAIN].forEach((row, i) => {
    const g = offers.get(row.offer_id)!;
    const l = offers.get(banks[COND_LOSS][i].offer_id)!;
    if (g.endowment !== l.endowment || g.gamble_gain !== g.endowment || l.gamble_loss !== l.endowment
      || g.gamble_gain_prob !== l.gamble_gain_prob || g.terminal_ev_safe !== l.terminal_ev_safe
      || g.ev_safe !== g.ev_gamble) throw new Error("Gain/loss outcomes must match");
  });
  return offers;
}

export function generateOffers(n:number, labels:string[], index:number, banks:Banks, seed:number): string[] {
  if (labels.join(",") !== frames.join(",")) throw new Error("Unexpected frame labels");
  const start = n * index;
  const paired = Math.round(start / 3);
  const count = Math.round((start + n) / 3) - paired;
  const plan:string[] = [];
  for (const family of frames) {
    const mixed = family === COND_MIXED;
    const offset = mixed ? start - 2*paired : paired;
    const length = mixed ? n - 2*count : count;
    for (let j = offset; j < offset + length; j++) plan.push(banks[family][j % 4].offer_id);
  }
  return new PythonRandom(seed).shuffle(plan);
}

function asBool(value: unknown): boolean {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return value !== 0;
  }
  const token = String(value ?? "")
    .trim()
    .toLowerCase();
  return token === "1" || token === "true" || token === "yes" || token === "y";
}

function asNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function mean(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function formatPercent(value01: number): string {
  return `${(value01 * 100).toFixed(1)}%`;
}

function summarizeRows(rows: ReducedTrialRow[]): {
  gamble_rate: string;
  mean_rt_ms: string;
  timeout_count: number;
  total_trials: number;
} {
  if (rows.length === 0) {
    return {
      gamble_rate: "—",
      mean_rt_ms: "—",
      timeout_count: 0,
      total_trials: 0
    };
  }

  const timeoutCount = rows.filter((row) => asBool(row.timed_out)).length;
  const responded = rows.filter((row) => !asBool(row.timed_out));
  const gambleCount = responded.filter((row) => asBool(row.chose_gamble)).length;
  const gambleRate = responded.length > 0 ? formatPercent(gambleCount / responded.length) : "—";
  const rtValues = responded
    .map((row) => asNumber(row.rt_s))
    .filter((value): value is number => value != null);
  const meanRtMs = rtValues.length ? Math.round(mean(rtValues) * 1000).toString() : "—";

  return {
    gamble_rate: gambleRate,
    mean_rt_ms: meanRtMs,
    timeout_count: timeoutCount,
    total_trials: rows.length
  };
}

export function summarizeBlock(rows: ReducedTrialRow[], blockId: string): {
  gamble_rate: string;
  mean_rt_ms: string;
  timeout_count: number;
  total_trials: number;
} {
  const blockRows = rows.filter((row) => String(row.block_id ?? "") === blockId);
  return summarizeRows(blockRows);
}

export function summarizeOverall(rows: ReducedTrialRow[]): {
  gamble_rate: string;
  mean_rt_ms: string;
  timeout_count: number;
  total_trials: number;
} {
  return summarizeRows(rows);
}

function conditionRate(rows: ReducedTrialRow[], condition: string): string {
  const condRows = rows.filter(
    (row) => String(row.condition ?? "") === condition && !asBool(row.timed_out)
  );
  if (condRows.length === 0) {
    return "—";
  }
  const gambleCount = condRows.filter((row) => asBool(row.chose_gamble)).length;
  return formatPercent(gambleCount / condRows.length);
}

export function summarizeConditionRates(rows: ReducedTrialRow[]): {
  gain_rate: string;
  loss_rate: string;
  mixed_rate: string;
} {
  return {
    gain_rate: conditionRate(rows, COND_GAIN),
    loss_rate: conditionRate(rows, COND_LOSS),
    mixed_rate: conditionRate(rows, COND_MIXED)
  };
}
