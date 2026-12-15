# Storage rules for `pm/tests`

Do not deploy this from the pump-test repo. Paste the block below into the Project Management repo and deploy from there.

## Where it slots in

File: `iht-project-management/storage.rules`

Place the new `match` **after** the Energy Check block (`match /pm/energyCheck/{visitId}/{file}`) and **before** the deny-all block (`match /{allPaths=**}`).

The live file ends like this:

```
    match /pm/energyCheck/{visitId}/{file} {
      allow read: if request.auth != null;
      allow create, update: if request.auth != null
                   && request.resource.size < 25 * 1024 * 1024
                   && request.resource.contentType.matches('image/.*');
      allow delete: if request.auth != null;
    }

    // Everything outside pm/ is denied to this app.
    match /{allPaths=**} {
      allow read, write: if false;
    }
```

Insert the Pump Tests block between those two matches, so the deny-all stays last. A later `match /{allPaths=**}` does not override an earlier, more specific match, but the new path has to exist as its own match or the deny-all is what a phone hits.

```
    // Pump Tests: photos, short videos, and pump-curve files.
    // One path segment for the file, e.g. {id}.jpg or curve-{id}.pdf.
    match /pm/tests/{projectId}/{recordId}/{file} {
      allow read: if request.auth != null;

      // Images match the project-file limit. Videos are the short clips
      // from the phone. PDFs are pump curves only, and smaller.
      allow create, update: if request.auth != null
                   && (
                     (request.resource.contentType.matches('image/.*')
                      && request.resource.size < 25 * 1024 * 1024)
                     || (request.resource.contentType.matches('video/.*')
                      && request.resource.size < 100 * 1024 * 1024)
                     || (request.resource.contentType.matches('application/pdf')
                      && request.resource.size < 20 * 1024 * 1024)
                   );

      // request.resource is null on delete, so this needs its own clause.
      allow delete: if request.auth != null;
    }
```

Deploy from the Project Management repo, together with any database change:

```bash
./tooling/node_modules/.bin/firebase deploy --only storage --project iht-project-schedule
```

Do not deploy from this repo. The phone queues files until these rules are live; until then uploads fail and the files stay on the phone.
