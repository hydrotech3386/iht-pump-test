# Realtime Database rules for `pm/tests`

Do not deploy this from the pump-test repo. Paste it into the Project Management repo and deploy from there, the same way Energy Check rules are deployed.

## Where it slots in

File: `iht-project-management/database.rules.json`

Node: `rules.pm`, as a sibling of `energyCheck` (and of `projects`, `items`, and the other `pm/` children).

`pm/projects` is unchanged. This app only reads that path. It writes only under `pm/tests`.

```json
"tests": {
  ".read": "auth != null && root.child('pm/users/' + auth.uid + '/roles/0').exists()",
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

No `.indexOn` is required. The app listens to the whole `pumpSets` and `records` nodes, the same way Energy Check listens to its nodes.

## How this matches the current `pm/` rules

- A signed-out user cannot read or write. That is the rule on every `pm/` child.
- Energy Check's read rule is stricter than `pm/projects`: `roles/0` must exist, so an account an admin has not approved cannot read. `pm/tests` uses that same check.
- Write is any approved role, not only admin / EO coordinator / the creator. Technicians fill the form and the office reviews the same record. Energy Check can limit a visit to its conductor because one person owns that visit. A pump test is shared. `roles/0` exists for every approved user; the role value itself is not restricted.
- `.validate` only checks the link to a project and, for a test, the form type. It does not run on delete.

Deploy from the Project Management repo:

```bash
./tooling/node_modules/.bin/firebase deploy --only database --project iht-project-schedule
```

## Storage

Signatures are PNG data URLs on the test record, not files in Cloud Storage. No storage rules change. Do not add a `pm/tests` block to `storage.rules` unless a later version starts uploading files.
