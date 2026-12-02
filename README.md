# Team Variance CRM

A small CRM built for the LeadZam full stack assignment. It demonstrates organisation-scoped data, reusable permission templates, and lead access that is checked on the server.

## Run locally

Requirements: Node.js 22.13 or newer. No npm packages or network access are needed; the server uses Node's built-in HTTP, crypto, and SQLite modules.

1. Open a terminal in this project folder.
2. Run `npm start` (or `node server.mjs`).
3. Open [http://localhost:3000](http://localhost:3000).

The SQLite database is created in `data/leadzam.sqlite` at first run and seeded with demo users and leads. Delete that database file to reset the demo state. Set `PORT` or `DB_PATH` if needed; see `.env.example` (Node does not load `.env` automatically, so set these in your shell).

## Demo accounts

All accounts use a local-only password. Choose a profile on the login page or enter one of these:

| Organisation | Email | Password | What to explore |
| --- | --- | --- | --- |
| Northstar Realty | `owner@northstar.demo` | `demo-owner` | Create/edit templates, assign access, view all leads |
| Northstar Realty | `junior@northstar.demo` | `demo-junior` | Assigned leads; cannot create, export, assign, or delete |
| Northstar Realty | `senior@northstar.demo` | `demo-senior` | Create and edit assigned leads |
| Northstar Realty | `manager@northstar.demo` | `demo-manager` | All leads and full lead actions |
| Lumen Studio | `owner@lumen.demo` | `demo-lumen` | Separate organisation and independent data |
| Lumen Studio | `team@lumen.demo` | `demo-team` | Lumen-only assigned queue |

These credentials and the fixed demo password salt exist only to make a disposable local assignment easy to explore. They are not suitable for a deployed service.

## Feature map

- **Organisations:** Northstar Realty and Lumen Studio are seeded as separate tenants. Every user is tied to one organisation; lead, template, and team queries include that organisation ID.
- **Templates:** owners can create and edit templates, select each lead operation, choose assigned-only or all-organisation visibility, and assign templates to non-owner teammates. User permissions are looked up again on each request, so template changes take effect immediately.
- **Leads:** search, create, edit, delete, assign to a teammate, and export visible leads as CSV. The interface only displays actions a user can use; backend checks remain authoritative.
- **Record scope:** assigned-only users can list, search, edit, and delete only their assigned leads. Export uses the same visibility scope.
- **Sessions:** a random opaque token is stored as a SHA-256 hash, sent in an HttpOnly, SameSite=Strict cookie, and expires after 12 hours. Password verification uses Node's scrypt and constant-time hash comparison.

## Permission model and implementation decisions

The model separates **what a user may do** (view, create, edit, delete, export, assign) from **which records are in scope** (assigned to the user or any lead in their organisation). This mirrors the useful separation between object permissions and record sharing in CRM systems. Salesforce describes object permissions and sharing as separate layers, and uses permission sets to grant capabilities while sharing settings determine individual record access ([Salesforce: Manage User Access](https://help.salesforce.com/s/articleView?id=xcloud.security_user_access_overview.htm&language=en_US&type=5)).

Authorization is checked on every API operation and defaults to deny when a permission is absent. This follows OWASP guidance to deny by default and validate permissions on every request ([OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)). Tenant scoping is applied in the database query itself instead of relying on a client-provided organisation ID. The logged-in account determines its tenant; a caller cannot request a different tenant or grant itself a template.

For a focused assignment-sized implementation, the app uses dependency-free browser JavaScript and Node's built-in SQLite. The preferred React/TypeScript/PostgreSQL stack would be a sensible next step for a production team, but would add setup and services not required to demonstrate the authorization rules here. `schema.sql` documents the storage model, and `server.mjs` contains the runnable SQLite schema and seed data so there is one source of truth for the demo.

## Security boundaries

This is a local demonstration, not a production-ready CRM. Before deployment, replace demo credentials with a real onboarding/password flow and per-user salt, add password resets, set the cookie's `Secure` flag behind HTTPS, add login rate limiting and audit logging, and use a production database with backups. Sessions use random opaque tokens stored as hashes in SQLite; retain the database file to retain sessions across restarts. The owner account is seeded as a trusted demo administrator and cannot edit its own access. The browser never decides whether an API operation is permitted.

## Walkthrough checklist

1. Sign in as the Northstar owner; create a template, edit its permissions, and assign it to a teammate.
2. Sign in as that teammate and show how the template change alters the next API-backed screen/action.
3. Compare a junior assigned-only queue with the manager's all-leads view.
4. Try CSV export, lead creation, and deletion with accounts that do and do not have those permissions.
5. Sign in to Lumen Studio and show that its leads and users remain separate from Northstar.

The assignment's resume, public GitHub repository, and voice walkthrough URL are submission steps outside this local project; no public repository or video account was created by this implementation.
