# H000031 Loss Aversion / Framing Task

HTML/browser preview aligned to local `T000031-loss-aversion-framing`.
The web task mirrors the Python block schedule, config-defined offer banks, timing, and feedback wording while staying browser-native.

## Layout

- `main.ts`: task orchestration, instruction screens, block countdowns, block breaks, and trial execution
- `config/config.yaml`: declarative preview config with `task.offer_banks`, timings, and participant text
- `src/run_trial.ts`: trial flow (`fixation -> decision -> feedback -> iti`)
- `src/utils.ts`: deterministic offer sampling plus block / overall summary helpers
- `.github/workflows/notify-psyflow-web.yml`: refresh dispatch for the shared `psyflow-web` runner on pushes to `main`

## Notes

The revised task uses a neutral heading and hypothetical, independent offers. Each of four gain offers has a corresponding loss wording with identical terminal outcomes. The revised loss_120_48 replaces loss_120_36 to match gain_120_72. The sure terminal amount is 72 and the lottery retains 120 with probability 0.60. Do not pool old and revised 120-unit rows as one item.

The default 96 trials are split into three blocks of 32. Gain, loss and mixed counts are 11/11/10, 10/10/12 and 11/11/10. Each family cycles through its four items across block boundaries, then each block is shuffled with the PsyFlow block seed. This yields eight repetitions per offer. Short profiles use six trials per family.

The choice denominator excludes omissions. A missing estimate displays an em dash. ev_safe and ev_gamble follow the wording of the offer. The terminal_ev_safe and terminal_ev_gamble columns add back the budget for loss wording. Use subject_id, run_mode and schedule_seed when joining files. No payout is drawn. Mixed gambles vary in expected value, so a raw choice rate alone cannot estimate a loss-aversion coefficient.

- No task-local state manager is used on the web side.
- Offer content is sampled from `task.offer_banks` and summary metrics are derived from reduced rows.
- The browser preview keeps the same semantics as the Python task, with preview-profile timing/count differences only where configured.

## Run

From the adjacent psyflow-web runner directory:

```powershell
npm install
npm run dev
```

Open:

```text
http://127.0.0.1:4173/?task=H000031-loss-aversion-framing
```
