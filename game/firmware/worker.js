/* 在 Worker 裡執行玩家編譯好的程式，並用它跑完一個情境。
 * 玩家程式拿不到任何匯入函式，只能計算；卡住時由主執行緒終止這個 Worker。 */
import * as engine from '../engine/buck-stepper.js';
import {FIRST_SHIFT, runScenario} from '../engine/scenario.js';

const SCENARIOS = {[FIRST_SHIFT.id]: FIRST_SHIFT};

self.onmessage = async event => {
  const {wasm, scenarioId, config, keepEvery} = event.data;
  try {
    const module = await WebAssembly.compile(wasm);
    if (WebAssembly.Module.imports(module).length) throw new Error('程式要求了 psu.h 以外的功能');
    const instance = await WebAssembly.instantiate(module, {});
    const controlStep = instance.exports.control_step;
    if (typeof controlStep !== 'function') throw new Error('找不到 control_step');
    const scenario = SCENARIOS[scenarioId];
    if (!scenario) throw new Error('未知的情境：' + scenarioId);
    let limited = 0, invalid = 0;
    postMessage({type: 'started'});
    const started = performance.now();
    const result = runScenario(scenario, engine, (targetV, measuredV, record) => {
      // 上一拍的 Duty 是否被限制，記在紀錄裡；每 1000 拍回報一次，主執行緒才知道沒有卡住。
      if (record.dutyInvalid) invalid++; else if (record.dutyLimited) limited++;
      if (record.k % 1000 === 999) postMessage({type: 'progress', cycle: record.k + 1});
      return controlStep(targetV, measuredV);
    }, config);
    const last = result.records[result.records.length - 1], every = Math.max(1, keepEvery || 100);
    postMessage({type: 'done', ms: performance.now() - started, cycles: result.records.length,
      minV: result.minV, maxV: result.maxV, pass: result.pass, tripped: result.tripped,
      finalV: last.vOut, finalMeasuredV: last.measuredV, dutyLimitedCycles: limited, dutyInvalidCycles: invalid,
      samples: result.records.filter((r, i) => i % every === 0).map(r => ({tMs: r.tUs / 1000, vOut: r.vOut, vin: r.vin, duty: r.duty}))});
  } catch (error) {
    postMessage({type: 'crashed', message: String(error && error.message || error)});
  }
};
