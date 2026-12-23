# Realtime Database rules for `pm/tests`

Do not deploy this from the pump-test repo. Paste it into the Project Management repo and deploy from there, the same way Energy Check rules are deployed.

## Where it slots in

File: `iht-project-management/database.rules.json`

Node: `rules.pm`, as a sibling of `energyCheck` (and of `projects`, `items`, and the other `pm/` children).

`pm/projects` is unchanged. This app only reads that path. It writes only under `pm/tests`. Test-only projects that are not in Project Management are written to `pm/tests/projects`.

```json
"tests": {
  ".read": "auth != null && root.child('pm/users/' + auth.uid + '/roles/0').exists()",
  "projects": {
    "$id": {
      ".write": "auth != null && root.child('pm/users/' + auth.uid + '/roles/0').exists()",
      ".validate": "newData.child('name').isString() && newData.child('name').val().length > 0"
    }
  },
  "pumpSets": {
    "$id": {
      ".write": "auth != null && root.child('pm/users/' + auth.uid + '/roles/0').exists()",
      ".validate": "newData.child('projectId').isString() && newData.child('pumpNo').isString()"
    }
  },
  "records": {
    "$id": {
      ".write": "auth != null && root.child('pm/users/' + auth.uid + '/roles/0').exists()",
      ".validate": "newData.child('projectId').isString() && newData.child('type').val().matches(/^(perf|align|vib|earth)$/)"
    }
  }
}
```

After the paste, `rules.pm` looks like:

```json
"pm": {
  "projects": { ".read": "auth != null", ".write": "auth != null" },
  "energyCheck": { "...": "unchanged" },
  "tests": { "...": "the block above" }
}
```

No `.indexOn` is required. The app listens to the whole `projects`, `pumpSets` and `records` nodes under `pm/tests`, the same way Energy Check listens to its nodes.

`pm/tests/projects` has no live rule yet. Until the block above is pasted and deployed from the Project Management repo, a write of a test-only project is denied. Reads of `pm/tests` already cover this path. Do not deploy from this repo.

## How this matches the current `pm/` rules

- A signed-out user cannot read or write. That is the rule on every `pm/` child.
- Energy Check's read rule is stricter than `pm/projects`: `roles/0` must exist, so an account an admin has not approved cannot read. `pm/tests` uses that same check.
- Write is any approved role, not only admin / EO coordinator / the creator. Technicians fill the form and the office reviews the same record. Energy Check can limit a visit to its conductor because one person owns that visit. A pump test is shared. `roles/0` exists for every approved user; the role value itself is not restricted.
- `.validate` only checks the link to a project and, for a test, the form type. On a test-only project it only requires a non-empty name. It does not run on delete.

Deploy from the Project Management repo:

```bash
./tooling/node_modules/.bin/firebase deploy --only database --project iht-project-schedule
```

## Fields added under the same nodes

These are extra children. The live `.validate` rules only require `projectId` and `pumpNo` on a pump set, and `projectId` plus `type` of `perf|align|vib|earth` on a record. They do not need to change, and a delete still skips `.validate`.

On `pumpSets/$id` and `records/$id`, `media/$fileId` is:

```
path, type, caption, size, takenAt, uploadedBy
```

`path` is the Storage object, `pm/tests/{projectId}/{recordId}/{file}`. `type` is the content type (`image/jpeg`, a `video/*` type, or `application/pdf` for a curve). `kind` is also stored (`photo`, `video`, `nameplate-pump`, `nameplate-motor`, `curve`) so the phone can tell nameplate scans from site photos. The file bytes are not in the database.

On `pumpSets/$id`, `curve` holds the checked reading: `source`, `storagePath`, `points` (`flow`, `head`, `eff`, `powerKw`), and the rated values (`ratedFlow`, `ratedHead`, `speedRpm`, `minFlow`, `maxFlow`, `notes`). `curveSource` is the file chosen for the next read.

On a performance `records/$id`, `ratedFlow` and `flowPercents` are the recommendation settings. Each `points/$n` may also have `targetFlow`, `expectedHead`, `expectedEff` and `targetPercent`. Measured `flowAvg` is unchanged.

## Storage

Photos, videos and curve files go to Cloud Storage. The block to add, and the exact place to paste it, is in `storage.rules.pm-tests.md`. Signatures stay PNG data URLs on the test record.
