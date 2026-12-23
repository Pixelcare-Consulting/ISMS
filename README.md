# FINDEN ISMS

Single Next.js 16 SaaS app: **ISO-aligned security management** (policies, RBAC) plus **BRS inventory operations** (planning, orders, logistics, sales, SAP integration).

**Current version:** `0.122.11`

## Stack

Next.js App Router · ShadCN · Tailwind · React Hook Form · Zod · Zustand · Better Auth · Prisma 7 · PostgreSQL (Docker / self-hosted) · Pino · Resend · Local filesystem storage · TipTap · React PDF · Vercel AI SDK

## What's shipped

| Area | Features |
|------|----------|
| **Auth** | Email/password (Better Auth), tenant-scoped sessions, demo seed users; public `/register` off unless `ALLOW_PUBLIC_REGISTER=true` |
| **Help** | Workflow guides, FAQs, page tutorials; **ISMS Assist** (ask in plain language over Help content; sources shown) |
| **Pixelcare AI** | Internal assistant at `/internal/ai` (chat-first home with guided suggestion chips + chat workspace + in-page Ask AI). Automations at `/internal/ai/automations`: daily briefing, replenishment review, and pending-work reminders. Replenishment creates an auto replenish order only after you confirm; it starts as Pending TL and is not sent to SAP. Schedules run on the server only when the scheduler is running. Off until a company admin turns the assistant on in Company settings. Optional `PIXELCARE_AI_USER_IDS` lockdown; tools still enforce AOR/tenant/module permissions. Uses Qwen (Model Studio); separate from OpenAI ISMS Assist. Prompts are sent to that provider — see [`docs/AI_ASSISTANT_SECURITY.md`](docs/AI_ASSISTANT_SECURITY.md) |
| **Provider** | Platform console at `/provider/*` for platform operators only (provider role on the `isPlatform` Pixelcare tenant): customer summaries, create org + first Tenant Admin, org branding edit, full user/admin management, soft-disable/restore, global permissions |
| **Dashboard** | Nav group: **Overview** (announcements only — defaults to New/unread, falls back to All when caught up; unread count badge in the menu), **Operations** (Today’s briefing + ops KPI cards / inventory / planning / order pipeline; role-gated), **Sales** (Today’s briefing + sales overview; role-gated), **P-Count Dashboard**, **Site Traffic**, **Market Survey** → Competitors. Sidebar also shows role-scoped red count badges for Monthly SIR for-approval, order review queues, returns approvals, and logistics actions (plus Stock units STK). Header: What’s new beside the sidebar drawer; notifications bell on the right (paginated inbox). Announcement CRUD stays under Announcements. |
| **Announcements** | Tenant posts with rich body (formatting, links, images, tables); list + CRUD (`/announcements`); publishing a live announcement also sends a tenant-wide in-app notification (header bell → Overview); Overview feed defaults to New (unread) and falls back to All when everything is read; mark-as-read, likes, comments (latest 3 + show all; edit own / managers delete any), reader avatar stack (max 5), and All / New / Earlier + title search filters |
| **Competitors** | Market observations with master Competitor + Competitor brand/model lookups, AOR-bound branch, optional promotion; KPIs + CRUD (`/competitors`) |
| **Settings** | Company, users, departments, roles, permissions catalog (`roles.manage`; assign via Roles), branches, warehouses, dealers, service centers, AORs (branches / warehouses / service centers assign, edit, and sync), master data (incl. Series / Categories, Competitors / Competitor brands), status codes (per-module tabs + badge colors); collapsible Module guides on complex settings/ops pages |
| **Planning** | Period switcher + clickable cards; in-page Add/Edit/Remove branch revenue targets; official Forecast template download + import (bulk; period as MMM-YY e.g. Dec-25); allocation; Supply Planning runs (`/settings/planning`, `/settings/planning/runs`) |
| **Planogram** | Clickable cards filter branches with a planogram or none yet; branch list shows allowed SKUs as tags; Open a branch shows a wait message with the branch name; per-branch SKU assignment; current or latest model price and date; editable Max Qty; multi-select Add models (per-SKU Max Qty) and allow-list popup; Allowed models uses the same table; official Excel template download + import (branch SAP + SKU); Add model requires Allowed models first |
| **Policies** | Full document control (ISO track) |
| **Inventory** | **Stock units** (`/inventory`) — grouped **By branch** / **By model** / **All serials** (stock, display units, and defective). Change stock and display immediately; a defect waits for that branch’s team leader and a defective unit stays defective. Display units are not sellable. Series QTY/VALUE, the sidebar stock count, and order on-hand stay stock only. AOR-scoped lists, DR#/date/aging; **SAP Serial No.** flat serial list (`/inventory/serial-numbers`; legacy by-model via `?view=by-model`), **warehouse stock** SN list (`/inventory/warehouse-stock`; also Settings → Warehouses → Stock), **physical stock count / P-Count** (`/inventory/stock-count`) — scan serials, surplus/missing variances, Post differences corrects local stock and does not send a SAP Inventory Posting; **Monthly SIR** (`/inventory/monthly-sir`) — TL/PS free P-COUNT upload slots (Manila calendar; free slot used when you Start Upload; extras via Request to upload), approve when needed, Excel P-COUNT upload, and variance workbook |
| **Orders** | Nav group: Manual / Special / Auto replenish (`/orders/manual` etc.); per-type Module guide; each type has **Orders \| Order History** only. **Order analytics** on an order opens stock, sales, sell-through, and days of cover (not the order sheet). Auto replenish Suggest follows the released plan; manual and special keep the shelf gap. The order sheet shows No. beside SKU/Model, with the model code on its own line and the name wrapping underneath, the Max Qty under Suggest, and total lines and total quantity under the table. The sheet fits without scrolling sideways. Approval history is a timeline. Special **Additional item** searches active models in a window and does not change the shelf plan; manual **Additional item** opens a separate special order. Orders tab is a role work queue (PS / TL / SP / Logistics see their step; admins see the live pipeline). A Product Specialist sees only the orders they created. Supply Planning sees Review until the order has moved on; View details is available after that, including on Order History. Product specialists keep View details. The queue omits approved / rejected / cancelled (those stay in Order History); pipeline counts sit under Orders as KPI cards for the queue; per-branch create workspace (multi-line); Create shows a placeholder SKU grid while models load; Create submit shows a please-wait overlay; Auto replenish has no Create — use Suggested orders / Replenishment; drafts use **Submit for review** before TL; per-type `orders.manual`, `orders.special`, `orders.auto_replenish` with view/create/approve; Manual → Pending SP (TL optional edit) → SP; Special TL→SP; Auto TL→SP; SO#, processed orders, delivery-due auto-reschedule |
| **Logistics** | Deliveries (accept/reject), transfers, pull-outs with SN movement. Logistics enters the waybill, courier, and schedule date on a delivery or transfer, then can print it. Transfers stay within one dealer. Only the Team Leader assigned by AOR to the releasing branch can approve or reject a request, and they get a bell notification when it is raised. Super Admin can step in. A branch with no assigned Team Leader has no other approver. Pull-outs are ISMS only and post nothing to SAP: the warehouse receives units into a location, and SAP keeps showing them at the branch until someone moves them there. A unit that did not arrive is rejected with a reason and goes back to the branch as STK or DEF, so a lost unit shows as missing on the stock count. A delivery row opens the delivery, the same way a transfer or pull-out does. Opening a delivery, transfer, pull-out, or saved order uses the same page and table as creating an order, with that document's progress on the page. Gated by `logistics.view` / `create` / `manage` |
| **Sales** | Encode at `/sales/new` (CTA from `/sales`); transaction date starts blank and can be today, a future date, or up to 30 days in the past; PS auto-branch; TL `sales.create` + branch picker; package detail modal (qty → N sets), reserved (RSV) sales; list shows Sold / Official Sold / TO FOLLOW, and keeps Returned or Replaced (Service Returned or Service Replaced for a service request) after a return or replacement; requesting one holds that unit as Reserved until it is finished or rejected (the approval step stays on Returns); KPIs stay Sold / Official Sold / TO FOLLOW; line Edit only for TO-FOLLOW; Accounting `sales.update` edits transaction headers; Process Return per serial line from Sale details (document type, STK/DEF, problems, Return or Replacement) |
| **Returns / Replacement** | `/returns` with Branch \| Service \| Approvals tabs gated by `returns.branch.view` / `returns.service.view` / evaluate·approve·complete (umbrella `returns.view` sees all); ATR workflow via `returns.*` (legacy `sales.return.*` / `service_centers.return.*` still work); Branch table includes report columns + ATR/ODRF download; **Service Return / Replacement** Document Types appear under Service Returns (with SC-sale returns); Dealer Initiated Return / Replacement goes straight to Team Leader; other sales-return types are approved when requested; service center returns are still evaluated by Customer Service; approved Return restores STK/DEF for the selected serial only; approved Replacement Same Invoice shows original TRN (read-only) and updates that sale line, or New Invoice creates a new sale |
| **Service** | Service center ops (AOR-scoped): inventory + manual stock-in, sales encode + request return, orders, deliveries (backload → STK), pull-outs under `/service-centers/*` |
| **Reports** | Processed orders, daily stock, transfers, sales CSV (`/reports/sales`), **Inventory Report** Excel (`/reports/inventory` — Summary + Detail tabs; dealer/branch classification + serial/DR#/aging; date filter; AOR-scoped), **P-Count** (`/reports/pcount`), **Official Sales** dealer-template staging — Action Key process (`ADD` / `WHSE_ADD` / `DEL` → Official Sold; already-OFS ADD is idempotent; DEL restores STK at Branch Sold; stock adjustments appear in Serial Number Logs; process summarizes failed serials), progress popup, View details, and ? quick guide (`/reports/official-sales`) |
| **SAP** | Outbound job queue + swappable outbound port (mock ITR/SO/OWTR by default; Service Layer adapter opt-in); **Service Layer** settings (encrypted credentials) + shared Redis-backed B1 session (L1 in-memory fallback) with status UI (Connect/Logout) and refresh-on-401 |
| **RBAC** | ISO + BRS roles (PS, TL, SP/SPA, Logistics, AE, Accounting); shared action vocabulary + module allowlists; Roles simple checklist + module×action matrix; Super Admins see built-in system roles and can adjust grants (rename/delete stay locked); Returns / Replacement uses `returns.view` (all tabs), `returns.branch.view` / `returns.service.view` (tabs), plus `request` / `evaluate` / `approve` / `complete` (Approvals tab uses evaluate/approve/complete — no separate approvals.view); legacy `sales.return.*` / SC return aliases still work; sale header Edit uses `sales.update`; Logistics uses `logistics.view` / `create` / `manage`; Service uses `service_centers.*` ops perms; ISMS Assist uses `ai.assist` |

### App routes

| Route | Access |
|-------|--------|
| `/` | Marketing landing |
| `/login` | Auth |
| `/register` | Auth — closed unless `ALLOW_PUBLIC_REGISTER=true` |
| `/provider` | Platform operator (Pixelcare provider) — overview KPIs |
| `/provider/tenants` | Platform operator — customer list (status filters) / create / detail (org branding + users) / disable / restore |
| `/provider/permissions` | Platform operator — global permissions catalog |
| `/help` | Authenticated — Help & Support; Assist when `ai.assist` |
| `/internal/ai` | Pixelcare AI — signed-in session after a company admin turns the assistant on (optional `PIXELCARE_AI_USER_IDS` lockdown; hidden from normal nav). A sales order number already in your message is looked up as written |
| `/internal/ai/automations` | Pixelcare AI automations — same access as `/internal/ai`. Daily briefing, replenishment review (confirm before an auto replenish order; starts Pending TL; not sent to SAP), and pending-work reminders. Schedules run only when the server scheduler is up |
| `/dashboard` | Authenticated tenant app — Overview announcement feed only (platform operators redirect to `/provider`) |
| `/dashboard/operations` | Inventory / orders / logistics / planning access — ops cards + Today’s briefing (no announcements) |
| `/dashboard/sales` | `sales.*` / returns access — Sales overview + Today’s briefing (no announcements) |
| `/dashboard/pcount` | `inventory.view` or `reports.view` — P-Count Dashboard (dealer/branch month progress) |
| `/dashboard/site-traffic` | `users.manage` or `audit_logs.view` — Site Traffic KPIs and activity tabs |
| `/announcements` | `announcements.view` / `announcements.manage` |
| `/competitors` | `competitors.view` / `competitors.manage` |
| `/inventory` | `inventory.view` (Stock units: grouped by branch/model or all serials; series summary, DR#/date/aging; Sold etc. in Sales) |
| `/inventory/serial-numbers` | `inventory.view` — SAP Serial No. flat list (one row per serial); `?view=by-model` for legacy model+QTY UI; Sync from SAP needs `sap.manage` |
| `/inventory/warehouse-stock` | `inventory.view` or `warehouses.manage` (read-only warehouse SNs; AOR-scoped; `?warehouse=` / `?location=` / `?q=`) |
| `/inventory/stock-count` | `inventory.view` (nav alias: P-Count) |
| `/inventory/monthly-sir` | `inventory.view` — Upload P-COUNT when TL/PS Manila free slots remain (slot used on Start), else Request to upload; download/upload P-COUNT workbook, generate variance; approve/disapprove needs `inventory.manage` |
| `/orders` | Redirects to first accessible order type (or dashboard) |
| `/orders/manual` | `orders.manual.view` / `create` / `approve` (or legacy `orders.*`); tabs `?tab=orders` \| `analytics` \| `history` |
| `/orders/special` | `orders.special.view` / `create` / `approve` (or legacy `orders.*`); tabs `?tab=orders` \| `analytics` \| `history` |
| `/orders/auto-replenish` | `orders.auto_replenish.view` / `create` / `approve` (or legacy `orders.*`); tabs `?tab=orders` \| `history` (no Analytics) |
| `/settings/planning/runs` | `forecast.view` / `forecast.manage` — Supply Planning runs (legacy `/planning` and `/planning/suggested-orders` redirect here) |
| `/logistics/deliveries`, `/transfers`, `/pickups` | `logistics.view` / `create` / `manage` (legacy `orders.*` aliases for list) |
| `/operations` | `inventory.view` (combined ops view) |
| `/sales` | `sales.view` / `sales.create` / `sales.update` (New transaction needs `sales.create`; header Edit needs `sales.update`; `?tab=returns` redirects to `/returns?tab=branch`) |
| `/sales/new` | `sales.create` (multi-detail encode) |
| `/returns` | `returns.view` (all tabs) / `returns.branch.view` / `returns.service.view` / `request` / `evaluate` / `approve` / `complete` (Approvals tab needs evaluate, approve, or complete — or umbrella view; legacy `sales.return.*` / `service_centers.return.*`); tabs `?tab=branch` \| `service` \| `approvals` |
| `/service-centers/inventory` | `service_centers.inventory.view` (+ manual stock-in via manage/logistics) |
| `/service-centers/sales`, `/service-centers/sales/new` | `service_centers.sales.*` (request return still available; finish under `/returns`) |
| `/service-centers/orders` | `service_centers.orders.view` / `create` / `approve` |
| `/service-centers/deliveries`, `/pullouts` | `service_centers.logistics.view` / `create` / `manage` |
| `/reports/processed-orders`, `/daily-stock`, `/transfers`, `/sales`, `/inventory`, `/pcount`, `/official-sales` | `reports.view` (+ module-specific; Inventory Report also accepts `inventory.view`) |
| `/policies`, `/policies/[id]`, `/policies/new` | Policy permissions |
| `/settings/company` | Tenant Admin / Super Admin |
| `/settings/users`, `/roles` | `users.manage` / `roles.manage` |
| `/settings/departments` | `departments.manage` |
| `/audit-logs/system`, `/audit-logs/serial-numbers` | `audit_logs.view` |
| `/audit-logs/inventory-approvals` | `inventory_approvals.view` (read-only trace of every unit approval, Super Admin and Tenant Admin by default. One row per serial per approval step, starting Pending and updated in the same transaction as each decision through `inventoryApprovalLedger`. Covers defect reports, transfers, pull-outs, sales returns, delivery returns, unit transfers, and service center pull-outs and returns) |
| `/settings/branches` | `branches.manage` (Branches Import: form-aligned sheet + prefills; creates missing sap_codes; accepts PSG ISMS; optional legacy Allowed Models; schedule UX shows company locked days + frequency suggestions) |
| `/settings/branch-quotas` | `branch_quotas.view` (read-only) or `branch_quotas.manage` (add, edit, delete, import. Branch Quotas Import: template of current quotas, preview create/update, apply upsert by branch + brand + month) |
| `/logistics/pickups` | `pullouts.view` opens the module, sidebar link, count and attachments. Create needs `logistics.create`, `logistics.manage` or `orders.create`. Approve needs `orders.approve` or `logistics.manage`. Save list, Send and Receive need `logistics.manage` |
| `/settings/ordering` | `ordering_settings.manage` (company locked weekdays + optional daily time lock in Manila, scoped to selected order modules; frequency code catalog incl. Daily / Three times a month) |
| `/settings/warehouses` | `warehouses.manage` (Warehouses setup + Stock tab → `/inventory/warehouse-stock`) |
| `/settings/dealers` | `dealers.manage` |
| `/settings/service-centers` | `service_centers.manage` |
| `/settings/aors` | `aors.manage` |
| `/settings/planning`, `/settings/planning/runs`, `/settings/planogram`, `/settings/planogram/[branchId]` | `forecast.manage` / `planogram.*` (Planning: Forecast template — period, branch_sap_code, revenue_target; Supply Planning runs under Settings → Planning; Planogram: Download template + upload — branch SAP + SKU; SKUs/branches must already exist; Add model needs Allowed models; Open a branch stays under Planogram) |
| `/settings/master-data/*` | `master_data.manage` (Models: Import template + upload; creates new SKUs / updates existing; our template only. Price lists: Import template + upload; SKUs/package types must already exist; matching periods update amount) |
| `/settings/sap-integration` | `sap.manage` (queue) |
| `/settings/sap-integration/service-layer` | `sap.manage` (B1 Service Layer config) |
| `/settings/permissions` | `roles.manage` — tenant catalog browse + links to Roles / matrix; platform operators → `/provider/permissions` (catalog CRUD) |
| `/settings/profile` | All authenticated users |

## Documentation

| Doc | Purpose |
|-----|---------|
| [`docs/CLIENT_WORKFLOW.md`](docs/CLIENT_WORKFLOW.md) | Client-facing How ISMS works (Mermaid master + role swimlanes) |
| [`docs/END_USER_STOCK_AND_RETURNS_GUIDE.md`](docs/END_USER_STOCK_AND_RETURNS_GUIDE.md) | Branch staff guide — Stock units, sell STK, defective returns via Process Return (DEF); [`STOCK_UNITS_AND_DEFECTIVE_RETURNS_WORKFLOW.md`](docs/STOCK_UNITS_AND_DEFECTIVE_RETURNS_WORKFLOW.md) points here |
| [`docs/FINDEN_ISMS_End_User_Process_Flow.docx`](docs/FINDEN_ISMS_End_User_Process_Flow.docx) | Shareable end-user Process Flow (Word) — plain-language narrative + sales/returns steps |
| [`docs/FINDEN_ISMS_End_User_Process_Flow.xlsx`](docs/FINDEN_ISMS_End_User_Process_Flow.xlsx) | Shareable end-user Process Flow (Excel) — multi-sheet matrices & menu map |
| [`docs/FINDEN_ISMS_SAP_B1_Automation_Proposal.docx`](docs/FINDEN_ISMS_SAP_B1_Automation_Proposal.docx) | Stakeholder proposal — SAP B1 automation phases, keep vs retire guidance |
| [`docs/FINDEN_ISMS_SAP_B1_Module_Matrix.xlsx`](docs/FINDEN_ISMS_SAP_B1_Module_Matrix.xlsx) | Full portal module inventory — SAP status, post-integration outlook, workshop decision column |
| [`docs/DEVELOPMENT_README.md`](docs/DEVELOPMENT_README.md) | Spec index, Process Flow v1.0 traceability, BRS ↔ app mapping |
| [`docs/PROCESS_FLOW_COVERAGE.md`](docs/PROCESS_FLOW_COVERAGE.md) | Process Flow steps 1–45 coverage matrix (Implemented / Partial / Missing) |
| [`docs/sap-integration.md`](docs/sap-integration.md) | SAP queue, Service Layer config, implemented vs stub |
| [`docs/official-sales-gap-spec.md`](docs/official-sales-gap-spec.md) | Official Sales flowchart (WHSE_ADD / ADD / DEL) + remaining UPD / warehouse gaps |
| [`docs/uat-feedback-sales-2026-07-28-triage.md`](docs/uat-feedback-sales-2026-07-28-triage.md) | UAT PS/TL/Inventory feedback ticket triage |
| [`docs/sales-nav-revalidation.md`](docs/sales-nav-revalidation.md) | PS/TL `/sales` nav + `sales.create` revalidation |
| [`database/seed-users.md`](database/seed-users.md) | Demo accounts and seed profiles |
| [`database/postgres.example.md`](database/postgres.example.md) | Docker Postgres, env, migrate, storage |
| [`DEPLOYMENT.md`](DEPLOYMENT.md) | Self-hosted deployment with Docker Compose — develop (internal) & staging (client QA) |
| [`docs/release-notes.md`](docs/release-notes.md) | Release workflow |
| [`src/content/releases.ts`](src/content/releases.ts) | In-app What's New |

Process Flow reference: [`docs/PROCESS FLOW - ISMS (v1.0).pdf`](docs/PROCESS%20FLOW%20-%20ISMS%20(v1.0).pdf)

## Folder map

```text
src/
├── app/
│   ├── (marketing)/     # Public landing
│   ├── (auth)/          # Login, register
│   ├── (app)/           # Tenant app (dashboard, inventory, orders, logistics, settings, reports)
│   ├── (internal)/      # Private Pixelcare AI shell (no ISMS sidebar)
│   ├── (provider)/      # Platform Provider console (customer tenants, permissions)
│   └── api/             # Auth, exports, policy attachments, internal AI
├── components/          # Shared UI (ShadCN, data-table)
├── config/              # app-navigation, app-modules
├── content/             # releases.ts, page-tutorials, module-guides
├── features/            # Domain modules (actions, repositories, services)
├── lib/                 # auth, database, crypto, notifications, storage
└── proxy.ts             # Route protection
```

## Setup

1. Start Postgres: `docker compose up -d`
2. Copy env: `cp .env.example .env.local` — set `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET` / `BETTER_AUTH_SECRET`
3. Install: `pnpm install`
4. Database:
   - `pnpm run db:generate`
   - `pnpm run db:migrate`
   - `pnpm run db:seed` (or `pnpm run db:seed:full` for BRS planogram demo data)
   - `pnpm run db:seed:branches` to upsert PH regions/provinces + PSG ISMS branches (~1k coded rows from `docs/07.29.26 - PSG ok.xlsx`) for all tenants — safe to re-run; may take a bit
   - `pnpm run db:seed:psg` after branches to upsert PSG MODEL catalog (~1.5k SKUs, all tenants) + Outgoing serial stock (demo tenant, STK) — safe to re-run
   - Run [`database/extensions.sql`](database/extensions.sql) against local Postgres (`psql` or `docker compose exec`)
5. (Optional) Policy / audit files land under `STORAGE_ROOT` (default `.data/uploads`)
6. (Optional) Workflow email: Resend
7. Dev: `pnpm run dev`

### Pixelcare AI (optional)

1. Copy Qwen / Pixelcare AI placeholders from [`.env.example`](.env.example) into `.env.local`
2. In Company settings, turn the assistant on for this company. Pixelcare AI and ISMS Assist stay off until then, even when API keys are set
3. Leave `PIXELCARE_AI_USER_IDS` empty for everyone. Only set it (comma-separated user ids/emails) if you need a temporary lockdown. Optional `ai.internal` still bypasses a non-empty allowlist.
4. Set `QWEN_API_KEY`, `QWEN_BASE_URL` (Model Studio compatible-mode URL), and optional `QWEN_MODEL` (default `qwen-plus`). Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` when several servers share request ceilings. One server still answers without them. ISMS Assist also needs `OPENAI_API_KEY` (optional `AI_MODEL`)
5. Apply the `ai_conversations` / `ai_messages` migration (`pnpm run db:migrate` or `pnpm run db:deploy`), then open `/internal/ai`
6. Optional: `PIXELCARE_AI_SAMPLE_MODE=true` for labeled sample fixtures only (never mix with live decisions)
7. Restart `pnpm run dev` after changing `.env.local` so Next.js reloads env
8. Automations: open `/internal/ai/automations`. Scheduled runs happen on the server only when the scheduler is running (see [`DEPLOYMENT.md`](DEPLOYMENT.md))

See [`database/postgres.example.md`](database/postgres.example.md) for connection details and cutover notes.

### Demo login

After seeding, use [`database/seed-users.md`](database/seed-users.md) (password: `DemoPass123`).

| User | Role | Typical use |
|------|------|-------------|
| `provider@pixelcareconsulting.com` | Super Admin on Pixelcare (`isPlatform`) | Provider console `/provider` |
| `ps@demo.local` | Product Specialist | Manual order step 1, competitors |
| `tl@demo.local` | Team Leader | Order endorse, transfers |
| `sp@demo.local` | Supply Planning | Final order approval |
| `admin@demo.local` | Tenant Admin | Full settings |
| `superadmin@demo.local` | Super Admin (demo tenant only) | Tenant dashboard / policies — not Provider console |

Public `/register` is closed by default. Set `ALLOW_PUBLIC_REGISTER=true` in `.env.local` for local self-serve tenants.

## Scripts

| Script | Description |
|--------|-------------|
| `pnpm run dev` | Development server |
| `pnpm run build` | Production build |
| `pnpm run lint` | ESLint |
| `pnpm run typecheck` | `tsc --noEmit` |
| `pnpm run test` | Unit tests (Jest) — `test:watch`, `test:coverage` |
| `pnpm run test:e2e` | End-to-end tests (Playwright) — `test:e2e:ui`, `test:e2e:report` |
| `pnpm run db:generate` | Prisma client |
| `pnpm run db:migrate` | Dev migrations |
| `pnpm run db:deploy` | Deploy migrations |
| `pnpm run db:grant:monthly-sir` | Once on the client server after deploy: grant Monthly SIR where branch Inventory is already allowed. Do not run `pnpm run db:seed` or `pnpm run db:seed:full` there. See [`database/seed-users.md`](database/seed-users.md) |
| `pnpm run db:seed` | Core seed (permissions, demo tenant, roles) + PH regions/provinces |
| `pnpm run db:seed:full` | Full BRS demo + PH geo + PSG branches (~1k; may take a bit) |
| `pnpm run db:seed:brs` | BRS data only |
| `pnpm run db:seed:branches` | PH regions/provinces + PSG ISMS branches for all tenants |
| `pnpm run db:seed:psg` | PSG MODEL catalog (all tenants) + Outgoing serial stock (demo); run after `db:seed:branches` |
| `pnpm run db:seed:warehouse-inventory` | Demo warehouse serials (SN-WHSE-001…003 on PASIG-MAIN/A1) for Official Sales WHSE_ADD; requires BRS seed first |
| `pnpm run db:seed:notifications` | Sample in-app notifications for the header bell (demo tenant); also included in `db:seed` / `db:seed:full` |
| `pnpm run db:studio` | Prisma Studio |
| `pnpm run docs:modules-matrix` | Regenerate `docs/ISMS_App_Modules_vs_Workflow.xlsx` |
| `pnpm run docs:end-user-process-flow` | Regenerate end-user Process Flow Word + Excel under `docs/` |
| `pnpm run docs:sap-b1-proposal` | Regenerate SAP B1 automation proposal Word + module matrix Excel under `docs/` |

## Testing

All tests live under `tests/`, never inside `src/`:

```
tests/
  jest.setup.ts              jest-dom matchers (runs before every unit test file)
  unit/                      Jest — mirrors src/ one-to-one
    lib/shared/env.test.ts   ↔ src/lib/shared/env.ts
    app/(app)/_components/page-header.test.tsx   (jsdom + Testing Library example)
  e2e/                       Playwright — Page Object Model + fixtures
    fixtures/test.ts         test.extend() — injects page objects into every spec
    fixtures/users.ts        seeded accounts (see database/seed-users.md)
    pages/*.page.ts          LoginPage, DashboardPage, …  (locators + actions only)
    auth.setup.ts            signs in once, saves tests/e2e/.auth/user.json (storageState)
    specs/*.spec.ts          specs import { test, expect } from "../fixtures/test"
```

**Unit — Jest** (`jest.config.mjs`, via `next/jest`). Import the code under test
through the `@/` alias. Default environment is Node; component tests opt into
the DOM with `/** @jest-environment jsdom */`.

**E2E — Playwright** (`playwright.config.ts`).

Locally it targets `E2E_BASE_URL` (default `http://localhost:3000`; starts
`pnpm dev` if nothing is listening) and needs a seeded database
(`pnpm run db:seed`). To run against the real image instead, bring up the
sandbox stack: `deploy/stack.sh sandbox up -d --build`. `pnpm exec playwright install chromium` once.
Sign-in is rate-limited per IP + email, so each spec that logs in uses a
different seeded user; specs that only need to be signed in reuse the stored
session instead of logging in again.

In CI (`.github/workflows/ci.yml`) the same suite runs against the Docker image
built from the commit, inside the `sandbox` Compose stack.

## Optional env

| Variable | Purpose |
|----------|---------|
| `AUTH_SECRET` / `BETTER_AUTH_SECRET` | Sessions + AES-256-GCM encryption for SAP Service Layer credentials |
| `BETTER_AUTH_URL` / `AUTH_URL` | App origin for Better Auth |
| `STORAGE_ROOT` | Local uploads directory (default `.data/uploads`) |
| `RESEND_API_KEY` | Workflow email |
| `EMAIL_FROM` | Verified sender for Resend |
| `ALLOW_PUBLIC_REGISTER` | Set to `true` to enable `/register` self-serve tenants (local/demo only) |
| `PRISMA_LOG_QUERIES=1` | SQL query logging in dev |
| `LOG_LEVEL` | Pino level (`debug` in dev, `info` in prod) |
| `OPENAI_API_KEY` | Optional. Enables ISMS Assist (Help copilot + Dashboard briefing). UI stays usable without it |
| `AI_MODEL` | Optional. OpenAI model id (default `gpt-4o-mini`) |

## Publishing a release

1. Bump `version` in `package.json`
2. Prepend entry in `src/content/releases.ts`
3. Deploy — login footer and What's New update automatically

Details: [`docs/release-notes.md`](docs/release-notes.md).

## SAP order documents (30-unit split)

The client's pre-printed DR holds 30 serial numbers and prints once per SAP document, so an approved branch or service center order posts as several ITRs (Consignment) or SOs (Outright) of at most 30 units each.

- **One ISMS order, one delivery.** Only the SAP documents are split. Every document carries the same `U_ISMS_PO_No` (the ISMS order number), which Copy To passes on to each IT / DR.
- **Columns:** `sapDocEntries` / `sapDocNums` (`sap_doc_entries` / `sap_doc_nums`) list every document on `BranchOrder` and `ServiceCenterOrder`. `sapDocEntry` / `sapDocNum` stay as the first one. Orders posted before the split have empty lists, so read them through `orderSapDocEntries` / `orderSapDocNumberText` (`src/features/orders/constants/order-sap-doc-type.ts`). Screens show several numbers as `101, 102, 103`.
- **Posting:** `src/features/sap/services/sap-order-documents.ts`. Lines fill each document in order; a line that does not fit is split and its rest opens the next document. A retry reuses what an earlier attempt created (matched by item and quantity) and creates only what is missing. All or nothing: if SAP refuses one, the ones already created are closed.
- **Cancel after approval:** closes every document. If SAP users copied any of them, the cancel is refused and none is closed.
- **Check SAP:** a branch IT / DR counts when its lines are based on any of the order's documents, and a delivery rejected in full is reopened only for a split order. A service center order is complete when every SO is closed and every DR is in. SC still makes one ISMS delivery per DR.
- **SAP-made Sales Orders** (imported, `source = SAP`) are never split.
- **SAP integration details** (`/settings/sap-integration`): lists all DocEntries, the ITs / DRs found for the order with their unit counts and errors, and the latest 10 audit entries.
- **Not tested on live SAP yet:** the lookup by order number, the "was it copied" check and the SO / DR paging need a run against the real Service Layer.

## Planogram Max Qty (read before touching this field)

Max Qty is the per-branch, per-SKU limit that was called Shelf max. The client replaced the stored number with a calculated one, so it now has its own column and the old column is kept but unused.

| Prisma field (`BranchPlanogram`) | DB column | Meaning |
| --- | --- | --- |
| `maxQty` | `calculated_max_qty` | The live value. Every feature reads this. Defaults to 0. |
| `legacyMaxQty` | `max_qty` | The old Shelf max, left as it was for traceability. Do not read or write it from the app. Null on rows created after the change. |

- **Trap:** in raw SQL, `max_qty` is the old value, not the live one. Use `calculated_max_qty`.
- **Why a new column:** the migration only adds to the table, so no existing value is overwritten, and the old numbers stop appearing without a data reset.
- **Calculation:** `(Target forecast qty + current DU) ÷ frequency`, rounded up, recalculated for the branches in each forecast upload. See `src/features/planogram/lib/target-forecast-qty.ts`.
- **Not part of Planogram:** Max Qty belongs to Forecast and Planning. The planogram template, import, Add model, table and help no longer use it, and a `shelf_max` column in an older file is ignored. The value is still stored on the planogram row because orders read it there.
- **Kept for reference, not called by any screen:** `updatePlanogramMaxQtyAction`, `planogramService.updateMaxQty`, and `describeMaxQtyCalc`.
- **MIL days:** Add model and planogram import still save the default 30 in `branch_mil_settings`. No screen shows or edits it, but the dashboard MIL breaches and order DII read it.
- **Before the first upload:** the value is 0, including on rows added by Add model or planogram import. 0 is a real limit, so Manual and Auto replenish orders cannot include that SKU, and existing drafts fail on edit or submit. On a new environment, deploy and upload the forecast together.
- **Old names kept on purpose:** the `shelfMax` keys in saved AI proposals and report datasets. Only the on-screen label changed.
- **To go back to the old value:** map `maxQty` back to `max_qty` in `prisma/schema.prisma` and restore `NOT NULL` with a migration. Rows created since the change have no old value and need one first.

## SAP integration (current)

- **Queue:** `/settings/sap-integration` — outbound jobs, mock processor (order → `sapDocRef` → delivery)
- **Service Layer:** `/settings/sap-integration/service-layer` — URL, company DB, username, password (encrypted at rest; audit fingerprints only)
- **Session client:** in-process B1SESSION cache with TTL + single re-login on 401; Service Layer settings show Connected/Idle status, masked session id, countdown, and Connect/Logout (Test connection still probes without keeping a session)
- **Live SAP transport:** not yet connected — queue still uses the mock processor; see [`docs/sap-integration.md`](docs/sap-integration.md)

## Route groups vs Master Plan

| Master Plan | This app |
|-------------|----------|
| `web` | `(marketing)` |
| `admin` | `(app)` |
| `provider` | `(provider)` |
| `api` | `app/api/` |
