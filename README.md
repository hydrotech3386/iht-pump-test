# IHT Pump Tests

Phone forms for the LAP (Lembaga Air Perak) and EO water-tank tests used by Ipoh Hydrotech Engineering. A technician picks a Project Management project of type LAP or EO, or adds a test-only project that is not in Project Management, fills the test at site, and the office downloads a PDF.

The page is a single `index.html`, plus `js/`, `vendor/` and icons. It is meant to be served later at `https://hydrotech3386.github.io/iht-pump-test/`. GitHub Pages is not turned on by this repo.

Sign in with the same account as Project Management (`iht-project-schedule`). Projects are read from `pm/projects`. The list shows only those whose `projectType` is `LAP` or `EO`. A record for a project that is no longer LAP or EO still opens from its link. Tests, pump sets, and test-only projects are written under `pm/tests/`. Test-only projects live at `pm/tests/projects` and stay on the phone even when the Project Management list refreshes. The `pm/tests/projects` write rule is not deployed yet. Until the rules below are deployed from the Project Management repo, the phone keeps the work and the cloud sync reports a problem.

## What is on a project

Pump sets are entered once: pump make, model, capacity and head; motor make, model, kW, max amps, power factor and efficiency; inverter Hz and efficiency; suction and discharge diameter in mm. Performance, alignment and vibration reuse the pump set.

**Scan nameplate** on the pump and on the motor sends 1 to 3 photos to the existing `readNameplate` Cloud Function (`asia-southeast1`). The reading sits next to the photo until **Apply**. Power factor is still typed. With no signal the photo stays on the pump set and **Read again** tries later.

**Pump curve** is a project document or a PDF/photo uploaded on the pump set. **Read curve** calls `readPumpCurve` (same region, not deployed yet) and saves the curve. The pump set then shows five recommended test flows. The chart and every curve point stay behind **Show curve points**. The performance form shows the same five flows; the percentages and efficiency stay behind **Adjust**.

**Mark on original curve** is a one-time calibration of that file. Tap two flow-axis marks and two head-axis marks, type each printed value, and the five target points (duty in red) are drawn on the manufacturer curve on the pump set page. Each pump's performance test then shows that pump's measured points on the same original curve. The page and the mapping stay on the pump set. A performance PDF adds **Test points on manufacturer curve** when the file and the calibration are both on the phone.

Every pump set and every test has a **Media** section: a photo, a short video, or a file from the gallery, with an optional caption. Each test also has a small camera on the points that belong to that form: each performance test point, each vibration position on each pump, the parallel and angular alignment tables, and each earthing row. Those files use the same phone queue and the same Storage path, `pm/tests/{projectId}/{recordId}/{file}`. Files wait on the phone and upload when there is signal. Each test PDF adds a Photos page. A PDF with point photos also adds **Test point photos**, grouped by that point, table or row. Videos are listed by name, not embedded. Copying a pump setup or starting another test does not carry point photos.

- **Performance.** Five points. Pressures are metres. Live results follow the Excel formulas. Velocity head and water power both use g = 9.81. The spreadsheet uses 9.8 for velocity head only.
- **Alignment.** Points A B C D, Top and Side, in mm. The sheet leaves the two readings unlabelled; this app labels them Top and Side. Tolerance 0.25 mm. A date is included; the spreadsheet has dates only in the signature blocks. A live results table shows the same readings and the largest offset in each table. Tap a Top or Side cell to edit it; the form below updates, and the largest offset recomputes. The PDF includes that table.
- **Vibration, bearing temperature and noise.** Two or three pumps, six parts each, X Y Z in mm/s. Bearing temperature is marked at 70 °C and above. Base plate and motor body have no temperature. One noise reading per pump. No other pass/fail limits. A live results table shows X, Y, Z, the highest of those three, and bearing temperature, with noise once per pump. Tap X, Y, Z, Temp (where the position has a temperature) or the noise line to edit; Max stays computed. The PDF includes that table.
- **Earthing.** A variable list of location, position and ohm (or N/A). An MSB or DB location may read 5 ohm or less; every other point may read 10 ohm or less. N/A or a blank reading has no verdict. **Add site plan** is at the top of the form. **From project files** copies a PDF or image already stored for that project in Project Management: the phone downloads it, uses PDF page 1, and saves it as a drawing. A test-only project has no Project Management files, so that button stays hidden. A live results table lists each point and the limit. A reading above the limit is marked Over limit. Tap Location, Position or Ohm in that table to edit; Ohm accepts a number or N/A. The PDF includes that table. **Add site plan** stores a photo or the first page of a PDF. Each point has a 📷 for photos and a 📍 button to mark E1, E2… on a drawing. The site plan viewer and pin placement can zoom and pan. **Use this view as crop** keeps a zoomed area of that drawing; the PDF page then shows only that crop. Pins outside the crop are warned on screen and still listed on the PDF. The PDF adds the results table, then point photos, then one page per drawing with those pins.

Each form has Contractor, QP (M&E consultant on the earthing form) and LAP signature blocks: name, company, date, and a finger signature.

## Offline

The phone's working copy is IndexedDB. Project Management projects are cached in `projects`. Test-only projects are cached in `testProjects`, so a refresh of `pm/projects` does not delete them. Edits save there first and sync to Realtime Database when the phone is back online. A phone that has signed in before opens on the cached copy with no signal. The first sign-in needs signal.

## Signatures

Signatures are small PNG data URLs on the test record. A finger drawing on the pad is a few kilobytes, so it syncs with the rest of the form and still works offline. Site photos, videos and pump-curve files are larger, so those go to Storage the way Energy Check photos do, through a queue on the phone.

## Rules

`database.rules.pm-tests.md` has the `pm/tests` snippet and the exact place to paste it in `iht-project-management/database.rules.json`. The live validate rules already allow the new media and curve fields. `storage.rules.pm-tests.md` is the Storage block to paste before the deny-all. Deploy both from the Project Management repo. Do not deploy them from here.

## Tests

```bash
npm install
npm test
```

`tests/calc.test.cjs` checks the performance formulas on a synthetic worked example, including the g = 9.81 velocity head. `tests/mapping.test.cjs` checks the manufacturer-curve calibration maths. `tests/ui.spec.cjs` runs the phone UI in a headless browser with Firebase replaced by a local stub. `tests/other-point-media.spec.cjs` checks per-point photos and live results on vibration, alignment and earthing. `tests/live-edit.spec.cjs` edits a live results cell on those three forms, reloads, and checks the PDF. `tests/earth-limit.spec.cjs` checks that an MSB at 6 ohm is over the 5 ohm limit and a pump house at 6 ohm is not. `tests/earth-plan.spec.cjs` adds two site-plan drawings, pins earth points, reloads the offline copy, deletes a row, and checks the PDF pages. `tests/earth-plan-zoom.spec.cjs` zooms a site plan, saves a crop, and checks the cropped PDF page. `tests/earth-plan-import.spec.cjs` imports a synthetic Project Management PDF as a site plan, pins a point, and checks the PDF page. `tests/project-filter.spec.cjs` checks that only LAP and EO projects are listed, that a test-only project can be added offline, and that tests on a project are listed newest first. Sample projects in that stub are fictional.
