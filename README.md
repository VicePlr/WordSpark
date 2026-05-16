# WordSpark

WordSpark is a language-study web app for creating vocabulary sets, reviewing terms, and practicing with quizzes.

## Current Structure

- `index.html` is the main app page.
- `login.html` is the login-focused entry page.
- `src/styles/styles.css` contains the app styles.
- `src/app/app.js` contains the primary app behavior.
- `src/app/standalone.js` contains fallback standalone/auth behavior used by both HTML pages.
- `scripts/supabase_setup.sql` contains the Supabase setup SQL.
- `.tmp/` is reserved for temporary downloads and generated working files.

## Who it's for

This app is for language learners who want a lightweight study tool for building term lists, organizing sets, and practicing recall without a complex workflow.

## Constraints

- The app must be accessible.
- The app must be responsive across mobile and desktop screens.
- Avoid external npm packages unless there is a clear requirement.
- Prefer existing project patterns and simple implementation choices.
- Do not add payments or background jobs.
- Do not introduce auth, database, OCR, deployment, or other scope-changing services without confirmation.
- Keep the current static HTML/CSS/JavaScript stack unless a separate migration task is approved.

## Definition of Done

- A learner can create or import a vocabulary set.
- A learner can add, edit, and review terms in a set.
- A learner can start a quiz from a set with at least two terms.
- The core study flow works on mobile and desktop.
- The interface remains keyboard-accessible and readable with clear labels.
- Changes are verified in the browser before release.
