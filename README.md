# StepTrace

StepTrace checks a derivation in the browser, highlights the first broken transition, and offers one guiding question. It supports typed or LaTeX steps, photo upload, webcam capture, and five practice examples. The teacher and admin workspaces live at `/teacher` and `/teacher?view=admin`. Choose **Use demo data** to open the seeded report.

## Run locally

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

The production build caches the app shell after an initial online visit. Drafts and the preferred hint model live in local storage. The Models drawer loads either hint model on demand. Photo upload or capture loads GLM-OCR. Model downloads can be large. The browser's model cache can supply them for later offline runs. Verification, manual review, and curated hints work without model downloads.

The verifier covers equation rearrangements, expression equivalence, derivatives and substitution, Bayes calculations, and common real-domain restrictions. It stops at an unsupported transition when it cannot justify a step, so multi-solution set notation and proof formats are outside its supported syntax. After a correction, run the debugger again to check the remaining transitions. Corrections to an early line may require later edits.

## Firebase

Copy `.env.example` to `.env.local` and enter Firebase Web app values before building. Enable Email/Password auth and create Firestore. Deploy `firestore.rules` to your Firebase project and authorize the deployment domains in Firebase Auth where required. Configure application claims from a trusted Firebase Admin SDK environment with these shapes.

| Role | Required custom claims |
| --- | --- |
| Student | `{ role: "student", orgId: "school", classId: "class-a" }` |
| Teacher | `{ role: "teacher", orgId: "school", classIds: ["class-a"] }` |
| Admin | `{ role: "admin", orgId: "school" }` |

Students sign in through **School account**. Each signed-in enrolled student attempt queues only metadata under that account. Attempt IDs support idempotent create on reconnect. Teachers and admins query only their rules-authorized scope and aggregate in the browser. Live reports identify students by Firebase UID. Demo reports use fictional names and never write to Firebase. With Firebase values unset, the local workspace and opt-in demo reports are available.

Run `npm run test:rules` with Java 21 installed. For manual integration testing, run `npx firebase emulators:start --project demo-steptrace`, set the emulator flag and Firebase Web variables, and create claimed accounts through the Auth emulator Admin SDK. No inference server or image-storage service is used.
