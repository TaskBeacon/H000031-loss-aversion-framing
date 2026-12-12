import {BlockUnit, TaskSettings, parsePsyflowConfig, type ReducedTrialRow} from "psyflow-web";
import config from "../config/config.yaml?raw";
import {buildOffers, generateOffers, summarizeOverall, summarizeConditionRates} from "../src/utils";

it("matches the native plan, with eight repetitions of each offer", () => {
  const settings = TaskSettings.from_dict(parsePsyflowConfig(config).task_config);
  const offers = buildOffers(settings);
  const ids = [0,1,2].flatMap(index => new BlockUnit({
    block_id:String(index), block_idx:index, settings
  }).generate_conditions({func:generateOffers,args:[index,settings.offer_banks]}).conditions);
  expect(ids.slice(0,5)).toEqual(["mixed_70_50","loss_100_20","loss_100_20","loss_100_40","mixed_60_45"]);
  expect(ids.length).toBe(96);
  for (const id of offers.keys()) expect(ids.filter(v => v === id)).toHaveLength(8);
  expect(offers.get("loss_120_48")).toMatchObject({ev_safe:-48, terminal_ev_safe:72, terminal_ev_gamble:72});
  expect(offers.get("mixed_40_30")?.ev_gamble).toBe(5);
});

it("excludes omissions, distinguishing zero from missing", () => {
  const rows = [{condition:"gain_frame",timed_out:true,rt_s:null,chose_gamble:null},
    {condition:"loss_frame",timed_out:false,rt_s:0.3,chose_gamble:false}] as unknown as ReducedTrialRow[];
  expect(summarizeOverall(rows)).toMatchObject({mean_rt_ms:"300", timeout_count:1, gamble_rate:"0.0%"});
  expect(summarizeConditionRates(rows)).toEqual({gain_rate:"—",loss_rate:"0.0%",mixed_rate:"—"});
});
