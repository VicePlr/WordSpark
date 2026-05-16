# Decisions

## Stack

- Current implementation: static HTML, CSS, and JavaScript.
- Runtime dependencies: Supabase browser client is loaded from a CDN in the HTML pages.
- Local dependency present: Playwright exists in `node_modules`, but there is no `package.json` in the project root yet.
- Component library: none.

## Tradeoffs

- Keeping the existing static stack avoids a framework migration during an organization-only task.
- The HTML entry points stay at the root so they remain easy to open directly, while CSS and JavaScript live under `src/` for clearer ownership.
- No component library is selected because the current app does not require one.
- A future Next.js and Tailwind migration would be a separate scope-changing task and should not be mixed with organization work.

## Constraints Affecting Implementation

- No payments.
- No background jobs.
- No new database work unless explicitly approved.
- No new auth work unless explicitly approved.
- Avoid external npm packages unless required by a specific task.
- Preserve existing behavior while organizing files and documentation.
- Any future runtime file moves must update HTML references and be verified in the browser.
