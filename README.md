# IHT Pump Tests

Phone forms for the LAP (Lembaga Air Perak) water-tank tests used by Ipoh Hydrotech Engineering. A technician picks a Project Management project, fills the test at site, and the office downloads a PDF.

The page is a single `index.html`, plus `js/`, `vendor/` and icons. It is meant to be served later at `https://hydrotech3386.github.io/iht-pump-test/`. GitHub Pages is not turned on by this repo.

Sign in with the same account as Project Management (`iht-project-schedule`). Projects are read from `pm/projects`. Tests and pump sets are written under `pm/tests/`. That path does not exist in the database rules yet. Until the rules below are deployed from the Project Management repo, the phone keeps the work and the cloud sync reports a problem.

## What is on a project

Pump sets are entered once: pump make, model, capacity and head; motor make, model, kW, max amps, power factor and efficiency; inverter Hz and efficiency; suction and discharge diameter in mm. Performance, alignment and vibration reuse the pump set.

- **Performance.** Five points. Pressures are metres. Live results follow the Excel formulas. Velocity head and water power both use g = 9.81. The spreadsheet uses 9.8 for velocity head only.
- **Alignment.** Points A B C D, Top and Side, in mm. The sheet leaves the two readings unlabelled; this app labels them Top and Side. Tolerance 0.25 mm. A date is included; the spreadsheet has dates only in the signature blocks.
- **Vibration, bearing temperature and noise.** Two or three pumps, six parts each, X Y Z in mm/s. Bearing temperature is marked at 70 °C and above. Base plate and motor body have no temperature. One noise reading per pump. No other pass/fail limits.
- **Earthing.** A variable list of location, position and ohm (or N/A). No ohm limit.

Each form has Contractor, QP (M&E consultant on the earthing form) and LAP signature blocks: name, company, date, and a finger signature.

## Offline

The phone's working copy is IndexedDB. Edits save there first and sync to Realtime Database when the phone is back online. A phone that has signed in before opens on the cached copy with no signal. The first sign-in needs signal.

## Signatures

Signatures are small PNG data URLs on the test record, not Cloud Storage files. A finger drawing on the pad is a few kilobytes, so it syncs with the rest of the form and still works offline. Storage would be a second upload that can fail on its own. Energy Check uses Storage for site photos because those files are large. No storage rules are added.

## Rules

`database.rules.pm-tests.md` has the `pm/tests` snippet and the exact place to paste it in `iht-project-management/database.rules.json`. Deploy database rules from that repo. Do not deploy them from here.

## Tests

```bash
npm install
npm test
```

`tests/calc.test.cjs` checks the performance formulas on a synthetic worked example, including the g = 9.81 velocity head. `tests/ui.spec.cjs` runs the phone UI in a headless browser with Firebase replaced by a local stub. Sample projects in that stub are fictional.
