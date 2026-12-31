/**
 * Release history for in-app "What's New" and update logs.
 *
 * Maintenance (each release):
 * 1. Bump `version` in package.json AND README "Current version" to match the newest entry
 * 2. Prepend a new entry below (newest first) with matching version, date, title, highlights,
 *    and typed changes (feature | improvement | fix)
 * 3. Set `releasedAt` (ISO datetime, Asia/Manila +08:00) on the latest entry for ship clock time
 * 4. Deploy — login footer and What's new dialog update automatically
 *
 * Semver / when to bump (do NOT dump unrelated work into one mega note):
 * - patch (x.y.Z): fixes, polish, small UX tweaks (confirm dialogs, NEW badge placement,
 *   sticky header removal, timestamp display, copy/layout polish)
 * - minor (x.Y.0): new core modules or capabilities (e.g. Service center ops, sales status
 *   staying with the sale line, Official Sales accounting columns & bulk delete, Order Policy
 *   daily lock). Each distinct core module/capability gets its OWN version — never mash
 *   unrelated core features into one entry
 * - major (X.0.0): breaking product changes (rare)
 *
 * Same-day consolidation:
 * - ONLY consolidate when changes share the same patch theme (related polish/fixes)
 * - NEVER consolidate a new core module/capability into an existing patch or into another
 *   unrelated core feature — bump a new minor (or major) instead
 *
 * Writing style (always — end users, not developers):
 * - Describe what people can do or what feels better
 * - No file names, SQL, FK, schema fields, migration names, reseed steps, or RBAC jargon dumps
 * - Avoid technical jargon (hydration, pool timeout, GROUP BY, slugs, etc.)
 * - Keep highlights short; order changes as feature → improvement → fix
 * - What's New shows a line once: a highlight already said in changes is hidden,
 *   and a change already said in a remaining highlight is hidden
 *
 * Audience / What's New visibility:
 * - Omit `audience` (or set `"end_user"`) for notes that appear in the in-app What's New dialog
 * - Set `audience: "internal"` for Pixelcare AI / internal-only notes (kept in this file for the
 *   team; filtered out of What's New). From v0.65.0 onward, AI-focused entries use `"internal"`.
 * - Keep updating AI notes here as usual; they stay in source and stay hidden from end users.
 */

export type ReleaseChangeType = "feature" | "fix" | "improvement";

/** Who can see this note in the product What's New UI. Default: end_user. */
export type ReleaseAudience = "end_user" | "internal";

export interface ReleaseChange {
  type: ReleaseChangeType;
  description: string;
}

export interface ReleaseNote {
  version: string;
  /** Calendar date (YYYY-MM-DD). Used for sorting/display when `releasedAt` is absent. */
  date: string;
  /**
   * Optional ISO datetime of the ship/push moment (e.g. 2026-08-04T18:03:00+08:00).
   * What's New shows clock time when set; older entries without it fall back to date-only.
   */
  releasedAt?: string;
  title: string;
  highlights: string[];
  changes?: ReleaseChange[];
  /**
   * `"internal"` = keep in this file for the team, hide from What's New.
   * Omit or `"end_user"` = show in What's New (default).
   */
  audience?: ReleaseAudience;
}

export const RELEASES: ReleaseNote[] = [
  {
    version: "0.126.0",
    date: "2026-12-31",
    releasedAt: "2026-12-31T11:10:00+08:00",
    title: "Orders cannot go above warehouse stock",
    highlights: [
      "Manual, Special and service center orders cannot ask for more than the warehouse has available.",
      "Scrolling no longer changes the value of a number field.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Create and Edit Order: a Manual or Special order is not accepted when a quantity is higher than the source warehouse's available stock. The message names the models to lower or remove. A pending order keeps the quantities it already asked for, and only increases are checked. If SAP stock cannot be checked, you can still order.",
      },
      {
        type: "feature",
        description:
          "Supply Planning review: the approved quantity cannot be higher than Whse qty. When a request is higher, the approved quantity is lowered to what the warehouse has. Pick a warehouse with more stock and it goes back up.",
      },
      {
        type: "improvement",
        description:
          "Supply Planning review: Whse qty is now also red when it is less than the requested quantity.",
      },
      {
        type: "improvement",
        description:
          "Service center orders: warehouse stock is checked again on approval. If there is no longer enough, reject the order or approve it once stock is in.",
      },
      {
        type: "fix",
        description:
          "Number fields everywhere: scrolling the mouse wheel over a selected field now scrolls the page and keeps the value you typed.",
      },
    ],
  },
  {
    version: "0.125.0",
    date: "2026-12-29",
    releasedAt: "2026-12-29T16:45:00+08:00",
    title: "Warehouse stock check on orders, and more order details sent to SAP",
    highlights: [
      "Manual and Special orders lock the quantity of models with no warehouse stock.",
      "Supply Planning sees the warehouse quantity while approving.",
      "Supply Planning can send a customer ref. no. and special instructions to SAP.",
      "PO# can be entered when creating or editing an order.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Create and Edit Order: on Manual and Special orders, the quantity is locked on models the source warehouse has no stock of. A pending order keeps the quantities it already asked for. If SAP stock cannot be checked, nothing is locked and you can still order.",
      },
      {
        type: "feature",
        description:
          "Supply Planning review: Whse qty shows the units available in the picked source warehouse for Manual and Special orders, and updates when you pick another one. At 0, the approved quantity is locked. Stock is checked again when you approve.",
      },
      {
        type: "feature",
        description:
          "Supply Planning review: add a Customer ref. no. for the order and Special instructions for each model. Both are optional and go to SAP on approval. The customer ref. no. is sent on Sales Orders only, because transfer requests do not have that field.",
      },
      {
        type: "feature",
        description:
          "Create and Edit Order: a PO# column lets you enter the purchase order number for each model. Supply Planning can still change it.",
      },
      {
        type: "feature",
        description:
          "Supply Planning review: switch the model list between Model and Series, the same as on the order sheet.",
      },
      {
        type: "improvement",
        description:
          "Series view: each series heading now shows its total stock and total sales, next to the model count and quantity.",
      },
      {
        type: "improvement",
        description:
          "Processed Orders report: a PO NUMBER column comes after APPROVED QTY.",
      },
      {
        type: "improvement",
        description:
          "Orders: Delivery due date is now called Delivery date, with a note on how SAP uses it.",
      },
      {
        type: "fix",
        description:
          "SP remarks now reach SAP, in the Remarks of each row on Sales Orders and transfer requests. SAP keeps the first 30 characters.",
      },
      {
        type: "fix",
        description:
          "Orders: a delivery date moved to the branch's next delivery day is no longer saved one day early.",
      },
      {
        type: "fix",
        description:
          "Supply Planning review: Target DII shows beside Computed DII again.",
      },
    ],
  },
  {
    version: "0.124.0",
    date: "2026-12-29",
    releasedAt: "2026-12-29T15:47:00+08:00",
    title: "Receiving needs the DR number and DR date",
    highlights: [
      "Units can be received only when the delivery has a DR number and DR date.",
      "Sync DR details gets the missing DR number and date from SAP.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Receive units: when a branch delivery has no DR number or DR date, click Sync DR details to get them from SAP. If SAP does not have them yet, ask the warehouse to complete them there, then sync again.",
      },
      {
        type: "improvement",
        description:
          "Receiving is blocked until the DR number and DR date are both there, so ageing and the DR reports are correct. This covers branch deliveries, service center deliveries and transfers. You can still reject units.",
      },
      {
        type: "improvement",
        description:
          "The automatic SAP check now also fills in missing DR dates, and keeps looking for the DR details of deliveries waiting to be received, however old they are.",
      },
    ],
  },
  {
    version: "0.123.2",
    date: "2026-12-24",
    releasedAt: "2026-12-24T12:55:00+08:00",
    title: "P-Count: reserved units stay RSV, and sold or pulled-out units are left out",
    highlights: [
      "Reserved (RSV) units are no longer variances in a P-Count.",
      "Sold and pulled-out units are no longer part of the P-Count session.",
      "Recounting a status mismatch lets you change the P-Count status.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "P-Count variance report: Recount on a status mismatch now asks for the P-Count status, the same as for a missing unit. It starts on the status that was counted, so you can keep it or pick another. The unit's inventory status does not change.",
      },
      {
        type: "improvement",
        description:
          "P-Count variance report: REMARKS shows Waiting Resolution for reserved (RSV) units instead of missing or status mismatch.",
      },
      {
        type: "fix",
        description:
          "P-Count session: a reserved unit now shows RSV, the same way an in-transit unit shows DIT. It is not a variance when it was not counted, or when the file lists it with another status such as DEF. The status filter has an RSV choice.",
      },
      {
        type: "fix",
        description:
          "P-Count session: units that are sold (SLD, OFS), for pull-out (FPO) or pulled out (PO) are no longer listed, so they are not reported as missing. A unit sold or pulled out while the count is open leaves the count when it is completed. If the upload file lists one of these units with a different status, it still shows as a status mismatch.",
      },
      {
        type: "improvement",
        description:
          "P-Count: administrators can run a cleanup that removes the old RSV, SLD, OFS, FPO and PO variances from counts that are completed but not closed. Variances that were already rejected or closed stay as they are.",
      },
    ],
  },
  {
    version: "0.123.1",
    date: "2026-12-24",
    releasedAt: "2026-12-24T10:20:00+08:00",
    title: "Official Sales takes in-transit units, and fixes for the ATR hotline and P-Count upload buttons",
    highlights: [
      "Official Sales can report a sale for a unit that is still in transit (DIT).",
      "The ATR prints the telephone number when no hotline is listed.",
      "Each Upload P-COUNT button now shows only with its own checkbox.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Official Sales import: an ADD for an in-transit (DIT) unit now goes through. The unit is accepted into the branch and marked sold, and its history shows \"Accepted by Official Sales import\". A unit that is on a transfer, a reject request or a sent pull-out is still blocked.",
      },
      {
        type: "fix",
        description:
          "ATR: when the company header in Company Settings lists no hotline, the customer service line now prints the telephone number instead of leaving the number out. The fax number is never used.",
      },
      {
        type: "fix",
        description:
          "Monthly SIR: Upload P-COUNT (Scheduled) and (Not Scheduled) each need their own checkbox. Manage inventory or access to all branches no longer adds a button the role does not have.",
      },
      {
        type: "fix",
        description:
          "Sign-in: the welcome message no longer appears when a sign-in attempt sends you back to the sign-in page.",
      },
    ],
  },
  {
    version: "0.123.0",
    date: "2026-12-23",
    releasedAt: "2026-12-23T18:00:00+08:00",
    title: "Source warehouse for Supply Planning, Series view, and weekly Market Survey reminders",
    highlights: [
      "Supply Planning can pick the source warehouse when approving an order.",
      "The order sheet has a Series view next to the Model view.",
      "PS get a reminder when no Market Survey was logged for the week.",
      "The Sales dashboard can show the previous month.",
      "Supply Planning can approve and place orders during the company lock time.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Orders: switch the order sheet between Model and Series. Series view puts the models of each series together under a heading with its model count and quantity. You still enter quantities per model.",
      },
      {
        type: "feature",
        description:
          "Orders: Supply Planning's review has a Source warehouse list. It starts on the branch's warehouse from master data, marked with a Default badge, and SP can pick another warehouse before approving. The order ships from that warehouse. It takes the place of the Target DII line under Delivery frequency; Target DII stays beside Computed DII.",
      },
      {
        type: "feature",
        description:
          "Market Survey: from Friday 9:00 AM, a PS who has not logged a Market Survey since Monday gets a notice in the bell at the top of the page. It opens Market Survey and goes away when the new week starts.",
      },
      {
        type: "feature",
        description:
          "Sales dashboard: switch between Current month and Previous month, so last month's sales, amount and top branches and models stay in reach after Day 1.",
      },
      {
        type: "improvement",
        description:
          "Pages, including Branch Inventory, load faster for admins and Supply Planning, most of all when many people are signed in.",
      },
      {
        type: "fix",
        description:
          "Supply Planning review: each row of the model list now lines up across the columns, Suggested qty fits on one line, and Brand and Source warehouse are labelled like the other order details.",
      },
      {
        type: "fix",
        description:
          "Ordering Policy: locked days and the daily lock time no longer stop Supply Planning. SP can edit, approve and place Special orders at any time. The locks still apply to everyone else, and branch ordering days still apply.",
      },
    ],
  },
  {
    version: "0.122.11",
    date: "2026-12-23",
    releasedAt: "2026-12-23T12:00:00+08:00",
    title: "Sold and pulled-out units are no longer missing in P-Count",
    highlights: [
      "Sold and pulled-out units no longer show as missing on the P-Count variance sheet or the final template.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "P-Count: units the system shows as sold (OFS, SLD), pulled out (PO) or for pull-out (FPO) are left out of the variance sheet and the final download template when they were not counted, so they are no longer reported as missing.",
      },
    ],
  },
  {
    version: "0.122.10",
    date: "2026-12-22",
    releasedAt: "2026-12-22T17:55:00+08:00",
    title: "Investigation notes on the P-Count variance sheet",
    highlights: [
      "The P-Count variance sheet shows investigation notes in REMARKS.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "P-Count variance sheet: REMARKS adds the investigation notes after the variance type, for example: missing; notes: checked with the branch. Rejection notes show there too.",
      },
      {
        type: "fix",
        description:
          "P-Count: recounting a unit no longer erases its investigation notes. They stay in its Remarks, on the page and on the variance sheet.",
      },
    ],
  },
  {
    version: "0.122.9",
    date: "2026-12-22",
    releasedAt: "2026-12-22T17:16:00+08:00",
    title: "P-Count recounts keep their status and remarks",
    highlights: [
      "A recounted unit keeps its P-Count status and remarks instead of turning Missing.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "P-Count: recounted units have a Recounted badge, and Remarks also show what they were before the recount. On the variance sheet they stay listed even when they now match, for example: was IN FILE NOT IN DU, system STK to DU.",
      },
      {
        type: "fix",
        description:
          "P-Count: completing a count after a recount no longer marks the unit Missing when it has a P-Count status. It is compared again with its current system status, so a unit counted as DU and since updated to DU now matches. If the two still differ, it stays a status mismatch.",
      },
    ],
  },
  {
    version: "0.122.8",
    date: "2026-12-22",
    releasedAt: "2026-12-22T16:45:00+08:00",
    title: "Inventory report counted status, and recounts on the variance sheet",
    highlights: [
      "The inventory report Excel shows the counted status (STK, DU, DEF) for each P-Count, and who did it.",
      "The P-Count variance sheet marks recounted serials.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Inventory report Excel: P.COUNT BY comes after P.COUNT/SIR DATE, and TL P.COUNT BY comes after TL P.COUNT/SIR DATE. For a unit the count did not find, it names the person who uploaded the count.",
      },
      {
        type: "feature",
        description:
          "P-Count variance sheet: the ACTION column shows RECOUNTED in red for a serial that was recounted. If its difference was also rejected, it shows RECOUNTED, REJECT. Earlier recounts still on record are marked too, and the mark stays on old counts.",
      },
      {
        type: "improvement",
        description:
          "Inventory report Excel: P.COUNT/SIR RESULT and TL P.COUNT/SIR RESULT show the counted status, such as STK, DU or DEF, instead of remarks like IN FILE NOT IN DU. The result is blank when the unit was missing from the count or its difference is not resolved yet. The count date still shows.",
      },
    ],
  },
  {
    version: "0.122.7",
    date: "2026-12-22",
    releasedAt: "2026-12-22T12:00:00+08:00",
    title: "Processed Orders, returns, user accounts, and P-Count inventory status",
    highlights: [
      "Processed Orders shows where each order is now, and SPA Remarks include the notes typed on each line.",
      "Process Return lets you pick the Inventory Type (Class A, B or C) that prints on the ODRF.",
      "Team Leaders can raise a qty-0 planogram row on Edit Order, and defect pictures upload again.",
      "A P-Count and its variances no longer change any unit's inventory status. Units the count did not find stay STK and can still be sold, returned or replaced.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Processed Orders, in the preview and the CSV, adds a STATUS column. Once the order is approved and its delivery is open, it shows the delivery's status as named on the Deliveries page (for example Pending acceptance or Partially accepted). Before that, it shows the order's own status.",
      },
      {
        type: "feature",
        description:
          "Process Return: the Service Return box has an optional Inventory Type (Class A, Class B or Class C). The ODRF prints the class you pick. With none picked, it prints CLASS A for stock units and DEFECTIVE for defective units, as before. The ATR is unchanged.",
      },
      {
        type: "feature",
        description:
          "Settings > Roles: Users has two new checkboxes, \"Reset session\" and \"Enable / disable account\". Each one shows its button on Settings > Users (Reset session also on Site Traffic), and Manage users no longer covers them. Roles that could already manage users have both ticked, so nothing changes for them.",
      },
      {
        type: "improvement",
        description:
          "Processed Orders: SPA Remarks now start with the SP note typed on that line in the approval worksheet, followed by the final approval comment.",
      },
      {
        type: "fix",
        description:
          "Edit Order: planogram rows already at Max Qty (suggested 0) take a quantity again instead of being locked. A Team Leader editing at Pending SP, or anyone who can create Special orders, can go past Max Qty, and the order then becomes Special. Staying within Max Qty keeps it Manual.",
      },
      {
        type: "fix",
        description:
          "Report a defect: pictures attach again. Large pictures are made smaller before upload and are sent one at a time. If one fails, the message names that picture and the others still attach.",
      },
      {
        type: "fix",
        description:
          "Processed Orders and Transfers reports: dates and times now show in Philippine time. Before, an order approved early in the morning could show the previous day.",
      },
      {
        type: "fix",
        description:
          "Service centers: a location that still holds units can no longer be deleted. The message says how many units are there, so they can be moved or pulled out first. Before, deleting it removed those units from the service center's stock.",
      },
      {
        type: "fix",
        description:
          "Post differences on a P-Count session no longer turns missing units into MIS (Missing, P-Count), no longer puts MIS units back to STK, and no longer adds or changes units found only in the count. It now just settles the differences and keeps them in the variance report for follow-up.",
      },
      {
        type: "fix",
        description:
          "Units an earlier P-Count had turned into MIS are put back to STK, so they can be sold, returned or replaced again.",
      },
      {
        type: "improvement",
        description:
          "Help, tutorials and the P-Count page now say that posting differences does not change inventory status.",
      },
    ],
  },
  {
    version: "0.122.6",
    date: "2026-12-21",
    releasedAt: "2026-12-21T09:30:00+08:00",
    title: "P-Count buttons follow the Monthly SIR checkboxes",
    highlights: [
      "Counting and Post differences no longer show \"Permission denied\" to people whose role already has the matching Monthly SIR checkbox.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "P-Count session: \"Scan serials\" now lets someone start counting, scan and complete the count. \"Approve\" lets them investigate, reject, post differences and close the session. Before, these buttons also needed Branch inventory \"Manage\". They work for branches in the person's area of responsibility, and \"Manage\" still covers them.",
      },
      {
        type: "fix",
        description:
          "Recount on a P-Count session now needs only its own \"Recount\" checkbox.",
      },
      {
        type: "fix",
        description:
          "P-Count dashboard: Post differences now shows for people with Monthly SIR \"Approve\".",
      },
      {
        type: "fix",
        description:
          "Monthly SIR: someone with both Upload P-COUNT (Scheduled) and (Not Scheduled) can now start a count on any day. Before, the scheduled days stopped them even though Not Scheduled has no calendar.",
      },
      {
        type: "improvement",
        description:
          "Monthly SIR: when Upload P-COUNT (Scheduled) is closed today, the reason and the open days now show under the button.",
      },
      {
        type: "improvement",
        description:
          "P-Count session: Post differences and Close session are now green like Complete counting, so the next step is easy to spot.",
      },
      {
        type: "improvement",
        description:
          "Branch planogram: when a SKU cannot be removed because of open pending orders, the message now names each order with its type and status.",
      },
      {
        type: "improvement",
        description:
          "P-Count: in-transit (DIT) units that are not in the upload file are now tagged DIT instead of Variance, and they are left out of the variance reports. A DIT unit that is in the file with another status, such as STK, DU or DEF, still shows as a status mismatch.",
      },
    ],
  },
  {
    version: "0.122.5",
    date: "2026-12-18",
    releasedAt: "2026-12-18T16:45:00+08:00",
    title: "List search, delivery receipt on Processed Orders, and a default service center location",
    highlights: [
      "Deliveries, Orders, Order History, and Returns search the whole list, not only the page on screen.",
      "Processed Orders shows the delivery receipt and how many of each model arrived.",
      "Monthly SIR shows who created each request, and a service center can pick the location new ODRFs use as the delivery address.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Processed Orders, in the preview and the CSV, adds DR Number and DR Qty right after the SAP document. DR Number is the receipt on that order's delivery. DR Qty is how many units of that model arrived. Both stay empty until a receipt number is saved. An order split into several ITRs shows the same receipt and the same model count on each slice.",
      },
      {
        type: "feature",
        description:
          "Service center locations have Set as default. A new ODRF prints the service center and that location as the complete delivery address. With no default, it prints the service center name only. Forms already saved keep the address they were printed with.",
      },
      {
        type: "feature",
        description:
          "Monthly SIR adds a Created by column between Period and Status.",
      },
      {
        type: "improvement",
        description:
          "The search box on Deliveries, on Orders and Order History (Manual, Special, and Auto replenish), and on Returns / Replacement (the branch list and the branch rows under Approvals) now looks through every page. It starts again at page 1 after a short pause.",
      },
    ],
  },
  {
    version: "0.122.4",
    date: "2026-12-17",
    releasedAt: "2026-12-17T11:13:00+08:00",
    title: "Order edit history, delivery remarks, dealer filter on Sales & Returns, and ATR/ODRF fixes",
    highlights: [
      "An order's approval history now shows each edit made while it waited for approval: who edited it, when, and whether the edit turned it from Manual into Special.",
      "The serial number timeline shows who did each step, such as the sale, the return request or the delivery acceptance.",
      "Deliveries have a Remarks box you can edit and save at any stage, and the Sales & Returns report can be filtered by dealer.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Deliveries: branch and Service Center delivery details have a Remarks box with a Save button, at any stage. Only roles with the new \"Edit remarks\" checkbox (\"Edit delivery remarks\" for Service Center deliveries) can change it; everyone else sees the remarks as read only. Each save shows as \"Remarks updated\" in the delivery history.",
      },
      {
        type: "feature",
        description:
          "Sales & Returns report: a Dealer filter sits beside Branch. Picking a dealer limits the branch list, the preview and the CSV to that dealer's branches in your area.",
      },
      {
        type: "feature",
        description:
          "Orders: edits saved while an order is pending appear in the approval history as \"Edited\", or \"Edited · Manual → Special\" when the edit changed the order type, with the name of the person and the time.",
      },
      {
        type: "feature",
        description:
          "Serial number details: each timeline event adds \"by\" and the name of the person who did it, where the record keeps one.",
      },
      {
        type: "fix",
        description:
          "Create and Edit Order: an order with an Additional item on the sheet stays Special, with no Max Qty limit, even when that item's quantity is 0. Removing the item ends it.",
      },
      {
        type: "fix",
        description:
          "Process Return: the receiving location list shows warehouse and location names instead of their codes.",
      },
      {
        type: "fix",
        description:
          "ATR/ODRF: \"Attn\" now shows the email of the Team Leader assigned to the branch (several, separated by commas, when more than one covers it). It falls back to the requester when the branch has no Team Leader.",
      },
      {
        type: "fix",
        description:
          "ATR/ODRF: the company logo on the letterhead now prints. Logos uploaded before this update need to be uploaded again in Company Settings.",
      },
      {
        type: "fix",
        description:
          "ATR: the RETURN or REPLACEMENT blank now sits right after \"for:\" instead of at the far edge of the paragraph.",
      },
    ],
  },
  {
    version: "0.122.3",
    date: "2026-12-16",
    releasedAt: "2026-12-16T17:57:00+08:00",
    title: "Reports access, Processed Orders per document, and P-Count creator columns",
    highlights: [
      "The Reports menu now follows the Reports \"View\" checkbox in Roles & Permissions. Seeing Inventory, Sales, Orders or Pull-outs no longer opens Reports by itself.",
      "Processed Orders shows one ITR or SO per row, and the P-Count download adds when each count was made, who made it and their role.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Processed Orders: an order that went to SAP as more than one ITR or SO now lists each line under its own document instead of \"SO 101, 102\". A line split across two documents shows as two rows, each with the units on that document.",
      },
      {
        type: "improvement",
        description:
          "P-Count report: the Excel Details sheet adds P-Count date/time, Created by and Role (columns L, M and N). The Summary sheet and the on-screen list add P-Count date/time and Role.",
      },
      {
        type: "fix",
        description:
          "People without Reports \"View\" no longer see the Reports menu or open report pages and downloads, even when they can see Inventory, Sales, Orders, Transfers or Pull-outs. Those modules stay as they were. Warehouse stock under Reports needs Reports \"View\" as well. Official Sales keeps its own checkbox.",
      },
    ],
  },
  {
    version: "0.122.2",
    date: "2026-12-16",
    releasedAt: "2026-12-16T15:40:00+08:00",
    title: "Order Policy locks no longer stop approvals",
    highlights: [
      "Locked ordering days and the daily time lock now only stop new orders from being created or submitted. Supply Planning and the other approvers can still approve orders during a lock.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "During a locked day or the daily time lock, the approve button no longer shows the \"cannot be approved\" message. Orders already placed keep moving through approval.",
      },
      {
        type: "improvement",
        description:
          "Settings → Ordering now says that the locks apply to creating and submitting orders, and that approvals still go through.",
      },
    ],
  },
  {
    version: "0.122.1",
    date: "2026-12-16",
    releasedAt: "2026-12-16T15:10:00+08:00",
    title: "Order one brand while another brand's order is still open",
    highlights: [
      "A branch with an open order for one brand can now create an order for another brand. For example, an open Sonique order no longer stops a new Devant order.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "The \"This branch already has an open order\" check now looks only at the brand the open order is for. A Devant item that ended up on a Sonique order no longer blocks new Devant orders.",
      },
    ],
  },
  {
    version: "0.122.0",
    date: "2026-12-16",
    releasedAt: "2026-12-16T12:00:00+08:00",
    title: "Separate Scheduled and Not Scheduled P-COUNT uploads",
    highlights: [
      "Monthly SIR now has two upload buttons: Upload P-COUNT (Scheduled) for promodisers and Upload P-COUNT (Not Scheduled) for Team Leaders. The inventory report keeps each count in its own columns.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Upload P-COUNT (Scheduled) is the promodiser upload. It opens only on the scheduled upload days: the 14th to the 16th, the last 3 days of the month, and the 1st.",
      },
      {
        type: "feature",
        description:
          "Upload P-COUNT (Not Scheduled) is the Team Leader upload. It has no calendar days. Each person sees only the buttons their role allows.",
      },
      {
        type: "improvement",
        description:
          "In Settings → Roles, the Monthly SIR checkboxes are now called Upload P-COUNT (Scheduled) — promodiser and Upload P-COUNT (Not Scheduled) — Team Leader. Roles keep the same ticks, so no one needs to be set up again.",
      },
      {
        type: "fix",
        description:
          "The inventory report now fills TL P.COUNT/SIR RESULT and TL P.COUNT/SIR DATE with the latest Team Leader count. P.COUNT/SIR RESULT and DATE keep the latest promodiser count, so a later promodiser count no longer hides the Team Leader result.",
      },
    ],
  },
  {
    version: "0.121.2",
    date: "2026-12-15",
    releasedAt: "2026-12-15T16:30:00+08:00",
    title: "P-Count marks units it did not find as Missing",
    highlights: [
      "Posting a Missing difference no longer deletes the unit from the branch. It stays there with the new MIS (Missing) status, and its serial history shows which count flagged it.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "When a P-Count does not find an STK unit and its Missing difference is posted, the unit now stays at the branch with the status MIS (Missing (P-Count)) instead of being removed. It cannot be sold while it is MIS, and it is listed again in the next count.",
      },
      {
        type: "fix",
        description:
          "If a later count finds a MIS unit with the P-COUNT status STK, posting that count's differences puts the unit back to STK.",
      },
      {
        type: "fix",
        description:
          "Each unit marked MIS or put back to STK gets a serial history entry naming the count and the branch, and an audit entry with the serial number and its old and new status.",
      },
      {
        type: "fix",
        description:
          "Closing a count now adds a P-Count entry to the serial history of units the count did not find, not only the ones it scanned.",
      },
    ],
  },
  {
    version: "0.121.1",
    date: "2026-12-15",
    releasedAt: "2026-12-15T16:15:00+08:00",
    title: "Special orders for new branches, planogram marks and SKU on returns",
    highlights: [
      "A branch with nothing on its planogram yet can still place a Special order through Additional item.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Create order now lists every brand for a branch with an empty planogram, so Additional item shows that brand's active models. A new branch no longer needs one SKU on its planogram first.",
      },
      {
        type: "fix",
        description:
          "Submitted orders and Order History now mark models that are not on the branch planogram with a Not on Planogram badge, as Create order already does.",
      },
      {
        type: "improvement",
        description:
          "The Branch Return Report download has new columns for the returned unit's SKU and the replacement unit's SKU.",
      },
    ],
  },
  {
    version: "0.121.0",
    date: "2026-12-15",
    releasedAt: "2026-12-15T16:00:00+08:00",
    title: "Remove planogram SKUs in bulk",
    highlights: [
      "Remove several SKUs from a branch planogram at once, or delete SKUs across branches with the planogram upload.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "On a branch planogram, tick the SKUs you want gone and choose Remove selected. SKUs with open pending orders stay and are listed.",
      },
      {
        type: "feature",
        description:
          "The planogram template has a new action column: ADD puts the SKU on that branch, DELETE takes it off. A blank action still means ADD.",
      },
      {
        type: "improvement",
        description:
          "To remove one SKU from every branch, filter the template to that SKU, set its rows to DELETE and upload. The preview shows how many rows will be deleted before you apply.",
      },
    ],
  },
  {
    version: "0.120.1",
    date: "2026-12-15",
    releasedAt: "2026-12-15T15:45:00+08:00",
    title: "Filtered price list template, defect pictures and new ATR/ODRF numbers",
    highlights: [
      "Download the price list template for just the SKUs, brands, package types or period you need.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Download template on Price lists now lets you pick SKUs, brands, package types and a period. Leave a filter blank to include everything.",
      },
      {
        type: "improvement",
        description:
          "Reporting a unit as defective from a status change now needs at least one picture as well as the reason.",
      },
      {
        type: "improvement",
        description:
          "ATR and ODRF control numbers now read ATR#YYMMDD-XXXX and ODRF#YYMMDD-XXXX: the issue date and that day's running count.",
      },
      {
        type: "improvement",
        description:
          "Sales Orders sent to SAP from approved outright and service center orders now show the branch name on every line, as transfer requests already do.",
      },
      {
        type: "improvement",
        description:
          "Returns / Replacement and Service center returns now show the TL name and the customer on each request.",
      },
      {
        type: "improvement",
        description:
          "Sale details now show the date the sale was created. On replacements they also show the Original DOP and the First DOP with its invoice number, carried through earlier replacements. First DOP is recorded on replacements made from today on.",
      },
      {
        type: "improvement",
        description:
          "Processing a return, Classification is now Warranty Status, with In-Warranty, Out Warranty, Void Warranty, Goodwill and Others. Nature of transaction adds Trade In.",
      },
      {
        type: "fix",
        description:
          "Service Returns now print an ODRF, as Service Replacements already did.",
      },
    ],
  },
  {
    version: "0.120.0",
    date: "2026-12-15",
    releasedAt: "2026-12-15T15:45:00+08:00",
    title: "Two letterheads per company, chosen per printout",
    highlights: [
      "Each company can keep two letterheads and choose which one each printout uses.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Company Settings has Header 1 and Header 2. Header 2 has its own contact lines and can have its own logo.",
      },
      {
        type: "feature",
        description:
          "Pick Header 1 or Header 2 for each printout: pull-out slips, transfer slips, deliveries, Service Center deliveries, the ATR and the ODRF. Printouts without a choice keep Header 1.",
      },
      {
        type: "improvement",
        description:
          "Each letterhead has its own company name, shown on the printout when it has no logo.",
      },
    ],
  },
  {
    version: "0.119.0",
    date: "2026-12-14",
    releasedAt: "2026-12-14T16:30:00+08:00",
    title: "Large orders post as several SAP documents",
    highlights: [
      "An approved order of more than 30 units now creates several ITRs or Sales Orders in SAP, so each one fits the pre-printed DR.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Each SAP document holds at most 30 units. The order and its delivery stay as one in ISMS.",
      },
      {
        type: "improvement",
        description:
          "Orders, deliveries, reports and the SAP integration details list every ITR or SO number, separated by commas.",
      },
      {
        type: "improvement",
        description:
          "The SAP integration details also show the ITs or DRs found for the order, with their units, and the latest audit entries.",
      },
      {
        type: "improvement",
        description:
          "Cancelling an approved order closes all of its SAP documents. If any of them was already copied in SAP, the cancel is refused and nothing is closed.",
      },
      {
        type: "fix",
        description:
          "Check SAP follows every document of a split order, and a delivery rejected in full is reopened when more units are still coming on another document.",
      },
      {
        type: "fix",
        description:
          "Deliveries, pull-outs, their counts and the pull-out detail now show only the branches and warehouses in your area of responsibility.",
      },
      {
        type: "improvement",
        description:
          "When you receive a Service Center delivery, you choose the receiving location.",
      },
      {
        type: "fix",
        description:
          "Add and delete are refused on sale lines that were already returned or replaced through service.",
      },
      {
        type: "improvement",
        description:
          "When you replace stock, the model is fixed to the replacement model entered in the request, for both branch and Service Center returns.",
      },
      {
        type: "improvement",
        description:
          "Return and replacement request notes now show the serial number they are for.",
      },
      {
        type: "fix",
        description:
          "A Team Leader who changes quantities of planogram models on a Manual order at Pending SP no longer turns it into a Special order. It becomes Special only when a model off the planogram or an additional item is added, and Max Qty still applies to the planogram models.",
      },
    ],
  },
  {
    version: "0.118.1",
    date: "2026-12-14",
    title: "Replacement units can be returned again, and a new ATR/ODRF form",
    highlights: [
      "A unit given as a replacement on the same invoice now shows as Sold and can be returned or replaced again.",
      "The ATR/ODRF prints in the new Authorization to Return and Order & Delivery Request Form layouts.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Every return or replacement request prints the Authorization to Return letter. A replacement also prints the Order & Delivery Request Form, with the Demand Planning/Logistics and Accounting copies on one page.",
      },
      {
        type: "improvement",
        description:
          "The forms carry a shared control number, the original purchase details, the replacement model, and a valid-until date 15 days after the request.",
      },
      {
        type: "fix",
        description:
          "After a same-invoice replacement, the new unit on the sale line shows Sold or Official Sold instead of Replaced, and Request return is available for it again.",
      },
      {
        type: "fix",
        description:
          "Request return now looks only at the unit on that line, so other items in the same sale can still be returned after one line was replaced.",
      },
    ],
  },
  {
    version: "0.118.0",
    date: "2026-12-14",
    title: "Downloadable P-Count report for all counts in a period",
    highlights: [
      "Download one Excel file with every closed P-Count for a period, across all your branches.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "The P-Count report has a Download Excel button. Narrow it by branch, dealer, and closed dates, or leave them blank for everything.",
      },
      {
        type: "feature",
        description:
          "The file has a Summary sheet with one row per count and grand totals, plus a Details sheet listing every unit the same way as the Variance and Discrepancy report.",
      },
      {
        type: "improvement",
        description: "The P-Count report list can now be filtered by dealer.",
      },
      {
        type: "improvement",
        description:
          "My sales moved from Reports to Sales & Returns, under Sales Transactions. Old links still open it.",
      },
      {
        type: "improvement",
        description:
          "My sales has its own checkbox in Roles, under Sales & Returns. Everyone who could open it before still can, and admins can now turn it on or off per role.",
      },
      {
        type: "improvement",
        description:
          "The Variance and Discrepancy report has a Status upon count column showing the status from the count file, such as STK, DU, or DEF.",
      },
      {
        type: "fix",
        description:
          "On Monthly SIR with All branches, the top right now always shows just Upload P-COUNT and View reports, whichever page of requests you are on. Pick a branch or open a request to see its count file buttons.",
      },
    ],
  },
  {
    version: "0.117.0",
    date: "2026-12-14",
    title: "Market Survey: several brands in one entry, with quantity",
    highlights: [
      "Log several brands for the same competitor and branch in one Market Survey entry.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Add observations now lets you pick the competitor and branch once, then add as many brands as you saw, each with its own model, category, quantity, price, and promotion.",
      },
      {
        type: "feature",
        description:
          "Every observation now asks for a quantity, a whole number of 1 or more.",
      },
      {
        type: "improvement",
        description:
          "The observations table and the downloaded report show the quantity, and the report still lists one observation per row.",
      },
      {
        type: "improvement",
        description:
          "In the observation window, the title and the Cancel and Create buttons stay in place while you scroll through the brands.",
      },
      {
        type: "improvement",
        description:
          "Each brand can be hidden to a one-line summary and shown again, or all at once. Adding a brand tucks away the ones already filled in.",
      },
    ],
  },
  {
    version: "0.116.0",
    date: "2026-12-14",
    releasedAt: "2026-12-14T13:30:00+08:00",
    title: "Full-page Edit Order and Team Leader names on Orders",
    highlights: [
      "Editing a manual or special order now opens a full page that looks and works like Create Order.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "The Edit Order page shows the same models table as Create Order, with stock, Max Qty, suggestion, line notes, and Additional item. Branch, payment, and brand stay as saved.",
      },
      {
        type: "feature",
        description:
          "The Orders list has a TL name column showing each branch's Team Leader. When you filter by a Team Leader, only that name shows.",
      },
      {
        type: "improvement",
        description:
          "The title bar with Back and Submit or Save stays at the top while you scroll Create Order and Edit Order.",
      },
      {
        type: "improvement",
        description:
          "The Manual and Auto replenish status cards now match the Inventory cards, with a colored status, the count, and the amount on one row.",
      },
      {
        type: "improvement",
        description:
          "On the Orders list, View details stays pinned on the right, the Source column is gone, and the search and filter bar wraps neatly on smaller screens.",
      },
      {
        type: "improvement",
        description:
          "A new Monthly SIR request cannot be made while a P-Count for that branch and month is still open. The page tells you which counts to close first.",
      },
      {
        type: "improvement",
        description:
          "My sales is now in the Reports menu and shows the Official Delete status.",
      },
      {
        type: "fix",
        description:
          "A manual order that a Team Leader edits into a special order stays on the Orders list and in the Product Specialist's order history.",
      },
      {
        type: "fix",
        description:
          "Editing an order only offers models from that order's brand.",
      },
      {
        type: "fix",
        description:
          "On Edit Order, a model added back through Additional item makes the order special and is no longer blocked by Max Qty.",
      },
      {
        type: "fix",
        description:
          "The TL name filter now lists every Team Leader assigned to your branches.",
      },
    ],
  },
  {
    version: "0.115.2",
    date: "2026-12-13",
    releasedAt: "2026-12-13T11:30:00+08:00",
    title: "Order review brand and phone filters",
    highlights: [],
    changes: [
      {
        type: "fix",
        description:
          "Supply Planning approvers now see only the order's brand, and SKUs from other brands cannot be added.",
      },
      {
        type: "fix",
        description:
          "Target DII shows once on the Supply Planning review, in the side panel.",
      },
      {
        type: "fix",
        description:
          "On a phone, the Overview filters start closed so the announcements show first.",
      },
    ],
  },
  {
    version: "0.115.1",
    date: "2026-12-13",
    releasedAt: "2026-12-13T11:20:00+08:00",
    title: "Pull-out rejection remarks and report status",
    highlights: [],
    changes: [
      {
        type: "improvement",
        description:
          "Rejecting a unit on a pull-out now needs a remark.",
      },
      {
        type: "improvement",
        description:
          "The pull-out report has a serial status column, and the pull-out status column is now named PULLOUT STATUS.",
      },
    ],
  },
  {
    version: "0.115.0",
    date: "2026-12-13",
    releasedAt: "2026-12-13T11:10:00+08:00",
    title: "Returns and replacements on different lines of one sale",
    highlights: [],
    changes: [
      {
        type: "feature",
        description:
          "A sale with several items can now have a return or replacement request open on each line at the same time.",
      },
    ],
  },
  {
    version: "0.114.0",
    date: "2026-12-11",
    releasedAt: "2026-12-11T16:24:00+08:00",
    title: "Defect reports in one list",
    highlights: [],
    changes: [
      {
        type: "feature",
        description:
          "Team leaders can approve or reject pending defect reports from one list, including the picture.",
      },
      {
        type: "improvement",
        description:
          "The list shows how many reports are pending, how many include a picture, and how many do not. Choose a card to see only those reports, or search by serial, branch, model, or the defect.",
      },
      {
        type: "improvement",
        description:
          "Approve or reject one report or several at once. Each choice asks you to confirm first, and a rejection needs a reason.",
      },
    ],
  },
  {
    version: "0.113.1",
    date: "2026-12-11",
    releasedAt: "2026-12-11T15:45:00+08:00",
    title: "Clearer Target DII on order review",
    highlights: [],
    changes: [
      {
        type: "improvement",
        description:
          "The order review no longer repeats Target DII, and the Target DII card no longer says Branch quota.",
      },
    ],
  },
  {
    version: "0.113.0",
    date: "2026-12-11",
    releasedAt: "2026-12-11T13:52:00+08:00",
    title: "PO number on each model",
    highlights: [],
    changes: [
      {
        type: "feature",
        description:
          "Supply Planning can enter a PO number on each model, and that number is sent on the SAP transfer or sales order.",
      },
    ],
  },
  {
    version: "0.112.0",
    date: "2026-12-11",
    releasedAt: "2026-12-11T13:00:00+08:00",
    title: "Extra monthly counts and variance",
    highlights: [],
    changes: [
      {
        type: "feature",
        description:
          "Each person’s first count at a branch this month starts immediately. Another count by that person at the same branch waits until Accounting approves the extra monthly count.",
      },
      {
        type: "improvement",
        description:
          "The variance file shows the system status and the counted status separately, leaves out units that matched, and uses short remarks: missing, surplus, or status mismatch. A rejected line is marked REJECT.",
      },
      {
        type: "improvement",
        description:
          "Recounting a missing serial asks for the counted status, so the P-Count column records it.",
      },
    ],
  },
  {
    version: "0.111.1",
    date: "2026-12-11",
    releasedAt: "2026-12-11T12:00:00+08:00",
    title: "Clearer stock count statuses",
    highlights: [],
    changes: [
      {
        type: "improvement",
        description:
          "Stock count statuses are easier to read, with a color for each stage.",
      },
      {
        type: "improvement",
        description: "Starting a count from the stock count list opens Monthly SIR.",
      },
    ],
  },
  {
    version: "0.111.0",
    date: "2026-12-11",
    releasedAt: "2026-12-11T11:45:00+08:00",
    title: "P-Count finishes in branch stock",
    highlights: [],
    changes: [
      {
        type: "fix",
        description:
          "Posting a P-Count corrects branch stock and finishes. It does not send anything to SAP. Monthly SIR no longer has a Pending SAP stage.",
      },
    ],
  },
  {
    version: "0.110.0",
    date: "2026-12-11",
    releasedAt: "2026-12-11T10:00:00+08:00",
    title: "Status card filters and replacement dates",
    highlights: [
      "Click a status card to see only the matching records.",
      "Replaced units on Sales show the date they were replaced.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Status cards filter the list on branch and service center inventory, Order History, service center orders, Monthly SIR, the P-Count dashboard and Competitors. Click the card again to show everything.",
      },
      {
        type: "feature",
        description:
          "Branch and service center sales show when a unit was replaced, on the list and in the sale details.",
      },
      {
        type: "improvement",
        description: "Service center inventory can be filtered by DR date.",
      },
      {
        type: "improvement",
        description:
          "The peso amounts on the Sales cards are based on each model's price.",
      },
      {
        type: "improvement",
        description:
          "Error notifications, such as a failed SAP check, are shown in red with a warning icon.",
      },
      {
        type: "improvement",
        description:
          "On Monthly SIR, the quick actions are now under the Upload P-COUNT button, so the request list has more room.",
      },
      {
        type: "fix",
        description: "Attachments show when you review an order for approval.",
      },
      {
        type: "fix",
        description:
          "The Order Remarks column on the processed orders report includes the remarks on each item.",
      },
      {
        type: "fix",
        description:
          "Inventory status cards no longer get squeezed when there is little room.",
      },
      {
        type: "fix",
        description:
          "A unit that was pulled out of a branch or service center can be delivered again, including to a service center.",
      },
      {
        type: "fix",
        description: "On transfers, the text under a rejected item is now labeled as the reason.",
      },
    ],
  },
  {
    version: "0.109.0",
    date: "2026-12-10",
    releasedAt: "2026-12-10T15:55:00+08:00",
    title: "Orders by delivery schedule",
    highlights: [
      "Generate Supply Planning and Auto replenish work for a single delivery schedule.",
      "Team Leader names on the orders list follow the branches that already have orders.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Supply Planning and Auto replenish can generate work for one delivery schedule, such as F4–Monday. Branches keep that schedule from their delivery setup.",
      },
      {
        type: "improvement",
        description:
          "After you choose a delivery schedule in Supply Planning, deliveries per month follow that schedule and cannot be typed over.",
      },
      {
        type: "fix",
        description:
          "The Team Leader filter on the orders list shows Team Leader names for branches that have orders, including when the Team Leader is assigned by dealer.",
      },
    ],
  },
  {
    version: "0.108.0",
    date: "2026-12-10",
    releasedAt: "2026-12-10T13:50:00+08:00",
    title: "Monthly SIR and Open P-Count",
    highlights: [
      "Monthly counting now has a control center and a dedicated counting workspace.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Monthly SIR is a control center with live counts, and Open P-Count is a counting workspace with scan at the top of the list.",
      },
      {
        type: "improvement",
        description:
          "Request details show the count session before you upload, with clearer actions. Upload-day rules appear as a notice, a soft freeze is a warning on the count, and Complete counting sits with the list tools in green.",
      },
      {
        type: "improvement",
        description:
          "Recounting a variance on a P-Count is its own Monthly SIR permission.",
      },
    ],
  },
  {
    version: "0.107.3",
    date: "2026-12-10",
    releasedAt: "2026-12-10T12:10:00+08:00",
    title: "Variance report filters",
    highlights: [
      "Variance & discrepancy can be limited to a date range and to one dealer or all dealers.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Variance & discrepancy can be limited to a date range and to one dealer or all dealers.",
      },
    ],
  },
  {
    version: "0.107.2",
    date: "2026-12-09",
    releasedAt: "2026-12-09T18:53:00+08:00",
    title: "Pull-out filter and report details",
    highlights: [
      "Pull-outs can be filtered by requested date.",
      "The pull-out report shows the RS number, SAP IT or Return number, SAP date and courier.",
      "Supply planning opens on the order's own brand.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Filter the pull-out list by requested date, for branch and service center pull-outs.",
      },
      {
        type: "improvement",
        description:
          "The pull-out report and its Excel file show the RS number, SAP IT or Return number, SAP date and courier.",
      },
      {
        type: "fix",
        description:
          "Supply planning opens on the order's brand, so quota is no longer combined across brands.",
      },
    ],
  },
  {
    version: "0.107.1",
    date: "2026-12-09",
    releasedAt: "2026-12-09T15:00:00+08:00",
    title: "Check SAP and redelivery fixes",
    highlights: [
      "Check SAP on a pull-out only reads from SAP and no longer changes anything there.",
      "A serial that was pulled out can be delivered again.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Check SAP on a pull-out only reads from SAP. It no longer writes pull-out details back to SAP.",
      },
      {
        type: "fix",
        description:
          "A serial that was pulled out and sent can be delivered again without the delivery stopping on the old branch stock.",
      },
    ],
  },
  {
    version: "0.107.0",
    date: "2026-12-09",
    releasedAt: "2026-12-09T11:30:00+08:00",
    title: "Report filters and downloads",
    highlights: [
      "Official Sales can be filtered by sale date and dealer, and downloaded.",
      "The variance and discrepancy report can be filtered by date and dealer.",
      "The pull-out report shows classification, packing condition and accessories.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Official Sales has a download button. The file follows the sale date and dealer you picked.",
      },
      {
        type: "improvement",
        description:
          "Pick a date range and a dealer on the variance and discrepancy report. The download follows your filters.",
      },
      {
        type: "improvement",
        description:
          "The pull-out report and its Excel file show the problem description, classification, unit packing condition and accessory completeness.",
      },
    ],
  },
  {
    version: "0.106.3",
    date: "2026-12-08",
    releasedAt: "2026-12-08T10:45:00+08:00",
    title: "Sales on a phone",
    highlights: [
      "On a phone, sales filters stay inside the screen and serial numbers stay readable.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "On a phone, the date and branch filters stay inside the sales list, and the serial number stays readable.",
      },
    ],
  },
  {
    version: "0.106.2",
    date: "2026-12-08",
    releasedAt: "2026-12-08T10:00:00+08:00",
    title: "Serial numbers on a phone",
    highlights: ["After you open a branch on a phone, the serial number stays readable."],
    changes: [
      {
        type: "fix",
        description:
          "On a phone, the serial number stays on one line after you open a branch.",
      },
    ],
  },
  {
    version: "0.106.1",
    date: "2026-12-07",
    releasedAt: "2026-12-07T18:45:00+08:00",
    title: "Sales report and shelf-plan markers",
    highlights: [
      "Sales & Returns now includes the sales from My sales, and you can pick a branch.",
      "The sales report shows the model code and the model name separately, and the sale amount is the model price.",
      "On create order, a model that is not on the planogram is marked on its row.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "My sales is part of Sales & Returns. Pick one branch, or leave it on all of your branches. The old My sales page opens Sales & Returns.",
      },
      {
        type: "improvement",
        description:
          "Sales & Returns lists the model code and the model name in their own columns. The sale amount is the model price. You also see who created the sale, the sale type, the payment type, and the date it was created. A sale still waiting for a serial shows TO-FOLLOW.",
      },
      {
        type: "improvement",
        description:
          "When you create an order, each model that is not on the planogram is marked Not on Planogram on that row.",
      },
    ],
  },
  {
    version: "0.106.0",
    date: "2026-12-07",
    releasedAt: "2026-12-07T17:10:00+08:00",
    title: "Return a defective unit to stock",
    highlights: [
      "A defective unit can go back into stock when you are allowed to.",
      "Inventory search and problem lists are easier to scan.",
      "Branch inventory is easier to open on a phone.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Someone allowed to change a unit to stock can put a defective unit back in stock and see the picture that was attached.",
      },
      {
        type: "improvement",
        description: "Searching a serial on Inventory shows the branch that has it.",
      },
      {
        type: "improvement",
        description: "Defect problem lists can be searched.",
      },
      {
        type: "fix",
        description:
          "On a phone, each branch has Open branch, and after you open it the serial number is on the screen.",
      },
    ],
  },
  {
    version: "0.105.0",
    date: "2026-12-07",
    releasedAt: "2026-12-07T16:50:00+08:00",
    title: "Check SAP runs on a schedule",
    highlights: [
      "ISMS now runs Check SAP for deliveries and pull-outs on its own, so new ITs, DRs, and Returns show up without anyone pressing the button.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Settings → SAP integration has a Scheduled checks section. By default, deliveries are checked every 10 minutes and pull-outs at 10:00 AM and 10:00 PM, Philippine time.",
      },
      {
        type: "feature",
        description:
          "Each check can run every few minutes or hours, or at the times of day you choose. You can also turn it off. The section shows when each check last ran and what it found.",
      },
      {
        type: "feature",
        description:
          "When a scheduled check brings something in or finds a problem, the people who handle that module get a notification.",
      },
      {
        type: "improvement",
        description:
          "A new Manage scheduled checks option in Roles decides who can change the schedule. Roles that already manage the SAP integration have it.",
      },
      {
        type: "improvement",
        description: "The Check SAP buttons still work any time.",
      },
    ],
  },
  {
    version: "0.104.1",
    date: "2026-12-07",
    releasedAt: "2026-12-07T16:48:00+08:00",
    title: "Order, pull-out, and sale rules, and tidier phone screens",
    highlights: [
      "Service center orders no longer pick a source warehouse for you.",
      "Printing the Return Slip has its own option in Roles.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "When you create a service center order, choose the source warehouse yourself. No warehouse is preselected, and the order cannot be created without one.",
      },
      {
        type: "improvement",
        description:
          "Print Return Slip on branch pull-outs is a separate option in Roles. Every role that could view pull-outs keeps it until an administrator turns it off.",
      },
      {
        type: "improvement",
        description:
          "A pull-out can no longer be cancelled once SAP has an IT or Return for it. The Cancel button is hidden from then on.",
      },
      {
        type: "improvement",
        description:
          "The sale amount must be filled in when you add transaction details. Enter 0 for a free item.",
      },
      {
        type: "improvement",
        description:
          "On phones, status cards and row details show in two columns across all modules, so more fits on the screen. Long serial numbers on Sales wrap instead of being cut off.",
      },
      {
        type: "fix",
        description:
          "The branch template lists each branch's dealer by name. On import, a dealer name shared by more than one dealer keeps the branch's current dealer. To move a branch to one of those dealers, enter the dealer's SAP code.",
      },
    ],
  },
  {
    version: "0.104.0",
    date: "2026-12-07",
    releasedAt: "2026-12-07T16:46:00+08:00",
    title: "Filter Sales, Deliveries, and reports by branch and date",
    highlights: [
      "Sales can be narrowed to a branch and a date range, with This month and Last month shortcuts.",
      "Deliveries can be filtered by the date Supply Planning approved the order.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "On Sales, filter by branch and by sale date. The status cards count only the matching sales, and the amount under each card covers the dates you picked.",
      },
      {
        type: "feature",
        description:
          "On Deliveries, filter by SP approval date and by status, and sort by the SP approved column.",
      },
      {
        type: "feature",
        description:
          "The Order summary and Daily stock reports have a branch selector. Leave it empty to include all your assigned branches.",
      },
      {
        type: "improvement",
        description:
          "The Sales and Deliveries filters sit in the table toolbar, next to search.",
      },
    ],
  },
  {
    version: "0.103.0",
    date: "2026-12-07",
    releasedAt: "2026-12-07T12:21:00+08:00",
    title: "Guides on Profile Settings",
    highlights: ["Profile Settings now includes guides."],
    changes: [
      {
        type: "feature",
        description: "Open a guide to watch a video or follow a link.",
      },
      {
        type: "feature",
        description:
          "Add a video or a link, change it, or remove it. An administrator decides who can change guides and who can only open them.",
      },
    ],
  },
  {
    version: "0.102.3",
    date: "2026-12-07",
    releasedAt: "2026-12-07T11:00:00+08:00",
    title: "P-Count from your spreadsheet",
    highlights: [
      "Start a P-Count from a spreadsheet you already have.",
      "The filled count and the variance file cover the whole branch, with remarks that name the real status.",
      "Downloads line up with the model code, and Processed Orders includes the SAP document number.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "You can upload a P-Count from Excel or CSV, not only the sheet downloaded from Monthly SIR.",
      },
      {
        type: "feature",
        description: "Processed Orders shows the SAP ITR or SO number.",
      },
      {
        type: "improvement",
        description:
          "The filled P-Count and the variance file list every unit at the branch together with the units on the uploaded file.",
      },
      {
        type: "improvement",
        description:
          "Remarks name the real status, such as IN FILE NOT IN DEF and IN FILE NOT IN DU.",
      },
      {
        type: "improvement",
        description: "The blank template shows the branch name.",
      },
      {
        type: "improvement",
        description:
          "Downloaded reports show the model code, not the long description.",
      },
      {
        type: "fix",
        description:
          "The system status on the sheet stays the status in ISMS. The P-Count column shows the status from the file.",
      },
    ],
  },
  {
    version: "0.102.2",
    date: "2026-12-07",
    releasedAt: "2026-12-07T10:00:00+08:00",
    title: "Market Survey stays on your branches",
    highlights: [
      "Log a category with each competitor price, saved in capital letters.",
      "Market Survey shows only the branches assigned to your account.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Each market observation has a category. It is stored in capital letters and appears in the list and the downloaded report.",
      },
      {
        type: "improvement",
        description:
          "Brand, model, and price are required. Type the model in capital letters. Promotion and notes stay optional.",
      },
      {
        type: "improvement",
        description:
          "Competitor brands are a brand list only. Observations already saved still show their model name.",
      },
      {
        type: "fix",
        description:
          "Market Survey, its totals, and the branch filter no longer open every branch when you can log observations. With no branches assigned, the list is empty. People who manage branches still see every branch.",
      },
    ],
  },
  {
    version: "0.102.1",
    date: "2026-12-06",
    releasedAt: "2026-12-06T15:55:00+08:00",
    title: "Sale dates and Team Leader order edits",
    highlights: [
      "A sale's transaction date is now required when you edit it or complete a replacement on a new invoice.",
      "A Manual order whose lines the Team Leader changes while it waits for Supply Planning is saved as a Special order.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Editing a sale's details and completing a Return / replace on a new invoice both need a transaction date before you can save.",
      },
      {
        type: "improvement",
        description:
          "When a Team Leader changes the models or quantities of a Manual order at Pending SP, it is saved as a Special order and Max Qty no longer applies. The edit form says so before you save. Saving without changing any line keeps it Manual.",
      },
      {
        type: "fix",
        description:
          "The new invoice date on a Return / replace is no longer limited to the last 30 days, so you can enter the invoice's actual date.",
      },
    ],
  },
  {
    version: "0.102.0",
    date: "2026-12-06",
    releasedAt: "2026-12-06T15:50:00+08:00",
    title: "Choose the source warehouse on service center orders",
    highlights: [
      "A service center order now ships from the warehouse you choose on the order form.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Settings → Ordering has a Source warehouses list for service center orders. Add the SAP warehouses an order can ship from and mark one as primary.",
      },
      {
        type: "improvement",
        description:
          "When you create a service center order, the primary warehouse is preselected and you can change it. The models listed are what SAP has available in the warehouse you chose.",
      },
    ],
  },
  {
    version: "0.101.2",
    date: "2026-12-04",
    releasedAt: "2026-12-04T16:30:00+08:00",
    title: "Order amounts, AOR-limited sales, and per-unit transfer status",
    highlights: [
      "Order status cards show the requested amount under each count.",
      "Sales and Returns / Replacement list only sales from branches in your area of responsibility.",
      "A transfer shows whether each serial was received, rejected, cancelled, or is still pending.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Each status card on Orders shows the total requested amount for those orders, and Total orders shows the amount for all of them.",
      },
      {
        type: "improvement",
        description:
          "Sale details show the model price total next to the sale amount. Lines without a model price are left out of it.",
      },
      {
        type: "improvement",
        description:
          "Branch Sales and the Branch Returns tab list, count, and open only sales whose branch sold is in your area of responsibility. Administrators and master data managers still see every branch.",
      },
      {
        type: "improvement",
        description:
          "On a transfer, a new Request status column shows each serial as Received, Rejected (with the receiving branch's reason), Cancelled, or Pending. The existing Status column is now called Unit status.",
      },
      {
        type: "fix",
        description:
          "A model added to an order through Additional item keeps the order Special, even when the model is on the planogram, and Max Qty is no longer checked for it. This still holds after the order is edited.",
      },
      {
        type: "fix",
        description:
          "The search box on the all-branches inventory list now says it searches by branch name or SAP code, which is what it matches.",
      },
    ],
  },
  {
    version: "0.101.1",
    date: "2026-12-04",
    releasedAt: "2026-12-04T09:15:00+08:00",
    title: "Clearer Service Replacement requests",
    highlights: [
      "A Service Replacement needs the model and the customer name or dealer branch before you can submit it.",
      "A cancelled return or replacement no longer offers its ATR/ODRF.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "On Process Return, Models and Customer Name / Dealer Branch are required for a Service Replacement, so the service center always knows which model to send and who it is for.",
      },
      {
        type: "improvement",
        description:
          "Supply Planning can download the ATR/ODRF of a Service Replacement special order from its details and from the approve or reject confirmation, to review it before deciding.",
      },
      {
        type: "fix",
        description:
          "Once a return or replacement request is cancelled, its ATR/ODRF link is hidden on Returns and SC Returns and Replacement, and the form can no longer be downloaded.",
      },
    ],
  },
  {
    version: "0.101.0",
    date: "2026-12-04",
    releasedAt: "2026-12-04T09:10:00+08:00",
    title: "Click a summary card to filter the list",
    highlights: [
      "The summary cards at the top of a page now filter the list below to that status.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Clicking a summary card shows only the records with that status, and clicking it again clears the filter. This works on Deliveries, Pickups, Transfers, Orders, Returns, Official Sales, Inventory, Serial Numbers, Stock Count, the serial number logs, service center deliveries and pull-outs, and Settings for AORs, branches, dealers, and warehouses.",
      },
      {
        type: "improvement",
        description:
          "The filter stays in the page address, so a filtered list can be refreshed, bookmarked, or shared.",
      },
    ],
  },
  {
    version: "0.100.0",
    date: "2026-12-04",
    releasedAt: "2026-12-04T09:05:00+08:00",
    title: "Pull-out details now show in SAP",
    highlights: [
      "Check SAP copies each unit's pull-out details onto its Inventory Transfer or Return line in SAP.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "When Check SAP finds the Inventory Transfer or Return made for a pull-out, each unit's line in SAP gets its problem description, reason, classification, packing condition, accessory completeness, and remarks from ISMS. SAP users can see why each unit came back without opening ISMS.",
      },
      {
        type: "improvement",
        description:
          "If a detail changes in ISMS, the next Check SAP updates the line in SAP. If SAP cannot be updated, the pull-out still checks normally and the next check tries again.",
      },
    ],
  },
  {
    version: "0.99.0",
    date: "2026-12-03",
    releasedAt: "2026-12-03T19:40:00+08:00",
    title: "The reports you asked for are ready to download",
    highlights: [
      "You can download processed orders, inventory, days of inventory, aging, your sales as a PDF, sales, service returns, branch returns, transfers, pull-outs, variance, daily stock, and consolidated discrepancy.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "New downloads cover days of inventory, aging, your own sales as a PDF, service returns, branch returns, variance, consolidated discrepancy, and a pull-out spreadsheet.",
      },
      {
        type: "improvement",
        description:
          "Processed orders, inventory, sales, transfers, and daily stock now use the columns you already work with. Daily stock shows models across the page. Older days show units sold, and on-hand only for today.",
      },
      {
        type: "fix",
        description:
          "Daily Stock opens an on-screen preview again, next to the spreadsheet download for one day or a date range.",
      },
    ],
  },
  {
    version: "0.98.2",
    date: "2026-12-02",
    releasedAt: "2026-12-02T11:00:00+08:00",
    title: "Approved orders keep their stock",
    highlights: [
      "Order History keeps the stock from Supply Planning’s approval, and View shows each model’s approved quantity and amount plus the inventory total after that approval.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "View on an approved order opens the full review sheet. Each model shows its approved quantity and approved amount, and the inventory total includes the stock at approval plus that approved order. Progress and the shorter record stay available from the same switch.",
      },
      {
        type: "fix",
        description:
          "After Supply Planning approves an order, its stock, prices, and suggestions stay as they were at that approval. Later changes to stock no longer change what that order shows.",
      },
    ],
  },
  {
    version: "0.98.1",
    date: "2026-11-25",
    releasedAt: "2026-11-25T17:30:00+08:00",
    title: "One brand on a new order",
    highlights: [
      "A new Manual or Special order opens on Devant, and the order is for that one brand.",
      "You cannot start a second order for the same branch and brand while one is still open.",
      "Mode of payment on a new order comes from the dealer.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "The model list on a new order opens on Devant. If that branch has no Devant models, it opens on the first brand. Quantities, totals, and extra items stay with the brand you selected.",
      },
      {
        type: "improvement",
        description:
          "If that branch and brand already have an order that is not yet approved, rejected, or cancelled, creating another one is blocked until that order is finished. This includes an auto replenish order.",
      },
      {
        type: "improvement",
        description:
          "Mode of payment is taken from the dealer and stays with that dealer. If the dealer has none, set it on the dealer before continuing.",
      },
    ],
  },
  {
    version: "0.98.0",
    date: "2026-11-25",
    releasedAt: "2026-11-25T17:00:00+08:00",
    title: "Replaced units can be returned again",
    highlights: [
      "After a Service Replacement, the new unit gets its own sale on the Service Center tab and can be returned or replaced again.",
      "SC Returns and Replacement has an ATR/ODRF column to download the form.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "When a service center finishes a Service Replacement, a new sale with the same transaction number and the new unit appears on Sales, Service Center tab. Request Return on it sends a Service Return or Service Replacement to the same service center, which finishes it in SC Returns and Replacement.",
      },
      {
        type: "improvement",
        description:
          "SC Returns and Replacement lists an ATR/ODRF column with a Download link for each request, like branch Returns.",
      },
      {
        type: "improvement",
        description:
          "The model and customer name entered in Process Return now carry to the service center: the request shows that customer, the ATR/ODRF prints it, and the replacement model is already selected when the service center replaces the unit or raises a special order.",
      },
    ],
  },
  {
    version: "0.97.1",
    date: "2026-11-25",
    releasedAt: "2026-11-25T12:32:00+08:00",
    title: "SAP special instructions on replacement units",
    highlights: [
      "Picking a Service Replacement unit shows the special instruction typed in SAP beside its serial number.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "On SC Returns and Replacement, the replacement serial list shows each unit as serial number, then the special instruction from its SAP delivery (for example SN123-For SI 0012). The instruction is read when Check SAP brings in the delivery. Units with no instruction show only the serial number.",
      },
    ],
  },
  {
    version: "0.97.0",
    date: "2026-11-24",
    releasedAt: "2026-11-24T22:18:00+08:00",
    title: "Each workflow step has its own checkbox",
    highlights: [
      "Access is set only by the checkboxes on Settings, Roles.",
      "Each approval step has its own checkbox, named after the step.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Roles has a checkbox for each workflow step, such as Supply Planning approval and Team Leader approval of an order, editing a pending order, approving a defect, and Monthly SIR uploads. Ticking a box gives that step to the role, whatever its name.",
      },
      {
        type: "feature",
        description:
          "Branch transfers has a View checkbox, so a role such as Accounting can open transfers without approving or receiving them.",
      },
      {
        type: "improvement",
        description:
          "Every button now follows only its own checkbox. Unticking a box removes the button, even when the role has other access in the same module.",
      },
      {
        type: "improvement",
        description:
          "Pull-out Approve follows only the pull-out Approve checkbox.",
      },
      {
        type: "improvement",
        description:
          "The service center orders Approve checkbox is gone from Roles. Service center orders are approved through the Supply Planning approval checkbox.",
      },
    ],
  },
  {
    version: "0.96.0",
    date: "2026-11-24",
    releasedAt: "2026-11-24T17:18:00+08:00",
    title: "Cancel approved orders and pull-outs",
    highlights: [
      "Supply Planning can cancel an approved order, and ISMS closes its ITR or SO in SAP.",
      "An approved pull-out can be cancelled, and ISMS stops its IT or Return in SAP.",
      "Search pull-outs by serial number.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Approved branch and service center orders have Cancel order. ISMS closes the ITR or SO in SAP first, then cancels the order. It is refused once SAP has an IT or DR made from the order.",
      },
      {
        type: "feature",
        description:
          "Approved pull-outs have Cancel, for branches and service centers. Before Send, the units go back to STK or DEF. After Send, a linked IT is cancelled in SAP and its units go back to STK or DEF, and a linked Return is closed in SAP while its units stay Pulled out. Nothing changes if a SAP document also holds other units or is not linked yet.",
      },
      {
        type: "improvement",
        description:
          "Pull-outs search finds a pull-out by serial number on every page, for branches and service centers.",
      },
      {
        type: "improvement",
        description:
          "Cancelling a service center order raised for a Service Replacement sends the request back to the service center.",
      },
    ],
  },
  {
    version: "0.95.25",
    date: "2026-11-24",
    releasedAt: "2026-11-24T17:50:00+08:00",
    title: "Clearer serial logs and required sale details",
    highlights: [
      "Serial number statuses show as badges.",
      "A new sale needs a transaction date and a contact number.",
    ],
    changes: [
      {
        type: "improvement",
        description: "Statuses on a serial number log, including Replaced, show as badges.",
      },
      {
        type: "improvement",
        description:
          "Creating a sale now requires the transaction date and the contact number.",
      },
      {
        type: "fix",
        description: "A replacement shows its branch when that branch is already known.",
      },
    ],
  },
  {
    version: "0.95.24",
    date: "2026-11-24",
    releasedAt: "2026-11-24T15:50:00+08:00",
    title: "Serial number logs keep the sale",
    highlights: [
      "Open View details on a serial number log.",
      "The sale stays on the log after Official Sales adds or deletes it.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Serial number logs have View details, so you can read the full event while the row stays compact.",
      },
      {
        type: "improvement",
        description:
          "Transaction details and the returned and replaced serials stay on the serial number log.",
      },
      {
        type: "fix",
        description:
          "The transaction date remains after Official Sales adds or deletes the sale.",
      },
    ],
  },
  {
    version: "0.95.23",
    date: "2026-11-24",
    releasedAt: "2026-11-24T13:54:46+08:00",
    title: "Hot fixes for sign-in, permissions, and more.",
    highlights: [
      "The sign-in page stays put after an idle sign-out., After sign-in you return to the page you were on.",
      "Unit details show this unit's history.",
      "Monthly SIR permissions include each P-COUNT action.",
      "Orders can be filtered by Team Leader."
    ],
    changes: [
      {
        type: "feature",
        description:
          "An approval names Supply Planning when Supply Planning approved it.",
      },
      {
        type: "feature",
        description:
          "You can allow download template, scan serials, upload, generate variance, open P-Count, and approve on their own.",
      },
      {
        type: "improvement",
        description:
          "Serial number logs search updates the list as you type. Pick a suggestion or press Enter to search right away. Event and date filters still apply when you choose Apply filters.",
      },
      {
        type: "fix",
        description: "A new announcement shows on Overview when you publish it.",
      },
      {
        type: "fix",
        description:
          "The Team Leader you choose stays when you page, sort, or refresh.",
      },
      {
        type: "fix",
        description:
          "A replaced sale no longer looks like one unit was replaced by itself.",
      },
      {
        type: "fix",
        description:
          "After you are signed out for being idle, the sign-in page shows “You were signed out. Please sign in again.” once, then the address becomes the normal sign-in page so it does not keep reloading.",
      },
      {
        type: "fix",
        description: "Minor bugs fixed.",
      },
    ],
  },
  {
    version: "0.95.15",
    date: "2026-11-23",
    releasedAt: "2026-11-23T10:38:00+08:00",
    title: "Manage accounts and open the main dashboards",
    highlights: [
      "Super Admin can work from the main dashboards and still be managed on Users.",
      "Idle time, turned-off accounts, and Site Traffic stay predictable.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Super Admin appears on Users and can be signed out, including when that account is your own.",
      },
      {
        type: "feature",
        description: "You can turn an account off and turn it back on.",
      },
      {
        type: "feature",
        description:
          "An account with no activity for 7 days is turned off on its own. Super Admin is not turned off this way.",
      },
      {
        type: "feature",
        description:
          "Super Admin can open Overview, P-Count Dashboard, and Market Survey. Operations and Sales stay closed.",
      },
      {
        type: "improvement",
        description:
          "Using the app keeps you signed in. You are signed out only after 5 minutes when idle.",
      },
      {
        type: "improvement",
        description:
          "You see a Session expired dialog and choose OK before signing in again.",
      },
      {
        type: "improvement",
        description:
          "Create user keeps the buttons on screen, and a password can be 6 characters.",
      },
      {
        type: "improvement",
        description:
          "Site Traffic shows totals in rings and the real page address.",
      },
      {
        type: "improvement",
        description:
          "A new role can use the same name as a built-in role. It only has the access you select.",
      },
      {
        type: "improvement",
        description:
          "Custom dashboards and Build custom dashboards can be included when you set a role's access.",
      },
      {
        type: "fix",
        description:
          "Refreshing the same page does not change the time shown on Site Traffic.",
      },
      {
        type: "fix",
        description:
          "Creating a user works again, and a duplicate email says the address is already in use.",
      },
      {
        type: "fix",
        description: "Custom Dashboards shows in the sidebar for Super Admin.",
      },
    ],
  },
  {
    version: "0.95.14",
    date: "2026-11-19",
    releasedAt: "2026-11-19T11:08:00+08:00",
    title: "Choose the replacement serial and see both serials",
    highlights: [
      "You choose the replacement serial number again on a Service Replacement.",
      "SC Returns and Replacements shows the returned and the replacement serial number.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "SC Returns and Replacements has a Replacement SN column next to Returned SN, and search finds a request by either serial. A finished replacement's details show both serials.",
      },
      {
        type: "feature",
        description:
          "Settings, Users has a Reset session button that signs a user out of every device, so someone who forgot to sign out can sign in again.",
      },
      {
        type: "improvement",
        description:
          "On a Service Replacement, choose the model (the sold model is selected first) and the serial number from the service center's STK. You can still raise a special order.",
      },
      {
        type: "improvement",
        description:
          "Returns / Replacement no longer has a Service Returns tab. Branch Returns now lists every branch sale return, Service Return and Service Replacement included. Service center Service Returns are finished under Service, SC Returns and Replacement.",
      },
    ],
  },
  {
    version: "0.95.13",
    date: "2026-11-19",
    releasedAt: "2026-11-19T11:00:00+08:00",
    title: "See the original unit when you replace it",
    highlights: [
      "When you replace a unit on the same invoice, you can see the original model and serial and the new ones.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "View details, Sales Transactions, and Returns show the unit you replaced and the one that replaced it. The original model and serial stay visible while you pick the replacement, and View details stays on screen as you scroll.",
      },
    ],
  },
  {
    version: "0.95.12",
    date: "2026-11-19",
    releasedAt: "2026-11-19T10:40:00+08:00",
    title: "New users can start without changing their password",
    highlights: [
      "New users are no longer asked to change their password before they can use the app.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "A new account signs in with the password it was given and opens the usual home screen.",
      },
      {
        type: "fix",
        description:
          "Signing in no longer sends a new user to change their password before the rest of the app is available.",
      },
    ],
  },
  {
    version: "0.95.11",
    date: "2026-11-19",
    releasedAt: "2026-11-19T09:00:00+08:00",
    title: "Simpler service returns and replacements at service centers",
    highlights: [
      "Service centers finish a Service Return or Replacement without an inspection step.",
      "A Service Replacement picks the replacement serial number for you.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Service center orders now have a View details button on each row, showing the lines, quantities, PO, project, SO and DR numbers.",
      },
      {
        type: "improvement",
        description:
          "On SC Returns and Replacements, a Service Return is submitted right after you choose the receiving location. The Inspect step is gone.",
      },
      {
        type: "improvement",
        description:
          "A Service Replacement picks an available serial number of the same model from the service center's stock and shows it for you to confirm. If none is in stock, you can raise a special order.",
      },
      {
        type: "improvement",
        description:
          "Finished service requests in SC Sales now read Service Returned or Service Replaced.",
      },
      {
        type: "fix",
        description:
          "The request return form in SC Sales no longer shows the Service Return section for any document type.",
      },
    ],
  },
  {
    version: "0.95.10",
    date: "2026-11-18",
    releasedAt: "2026-11-18T13:15:00+08:00",
    title: "Another open window no longer sends you back to the dashboard",
    highlights: [
      "Signing in, or saving a sale, no longer gets kicked back to the dashboard by another open window.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "You are still signed out after 15 minutes of inactivity, and the account still signs in on only one device.",
      },
      {
        type: "fix",
        description:
          "Signing in, or saving a sale, no longer gets kicked back to the dashboard by another open window.",
      },
      {
        type: "fix",
        description:
          "After you are signed out for inactivity or because the account signed in somewhere else, the sign-in page stays on screen instead of reloading over and over.",
      },
    ],
  },
  {
    version: "0.95.8",
    date: "2026-11-17",
    releasedAt: "2026-11-17T21:25:00+08:00",
    title: "One sign-in at a time and session timeout",
    highlights: [
      "An account can only be signed in on one device at a time, No longer supports multiple sign-ins.",
      "You are signed out after 15 minutes when idle.",
      "Recent activity on Site Traffic shows a steady time when the page opens.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "If this account is already signed in somewhere else, sign-in stops and explains that. You can sign out the other device and continue here.",
      },
      {
        type: "feature",
        description:
          "After 15 minutes with no clicks, keys, or scrolling, you are signed out and asked to sign in again.",
      },
      {
        type: "improvement",
        description:
          "Add user and Add role show a check beside each allowed permission, and the access preview keeps selected roles, combined access, and the note in separate places.",
      },
      {
        type: "improvement",
        description:
          "The access preview names the module with each permission, so the same action on two modules stays easy to tell apart.",
      },
      {
        type: "improvement",
        description:
          "On Roles, Hide when adding a user also hides built-in role cards. Turn the switch off to show them again.",
      },
      {
        type: "fix",
        description:
          "After Site Traffic opens, recent activity times keep moving on their own, from a few seconds ago through minutes and hours.",
      },
    ],
  },
  {
    version: "0.95.6",
    date: "2026-11-17",
    releasedAt: "2026-11-17T20:15:00+08:00",
    title: "Assign more than one role",
    highlights: [
      "A new user can have more than one role, and their access is the combination of those roles.",
      "On Roles, Hide when adding a user keeps built-in roles off the user form until it is turned off.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "When you add or edit a user, you can assign any number of roles. Access is everything those roles allow, listed once.",
      },
      {
        type: "feature",
        description:
          "On Roles, Hide when adding a user is on by default. Built-in role cards are hidden while it is on. They stay off Add user and Edit user until you turn the switch off. A built-in role someone already has stays checked so it is not removed by accident.",
      },
      {
        type: "improvement",
        description:
          "You can ask a new user to choose their own password the first time they sign in. They go to Profile and can continue after that password is saved.",
      },
    ],
  },
  {
    version: "0.95.5",
    date: "2026-11-17",
    releasedAt: "2026-11-17T19:30:00+08:00",
    title: "Review permissions on each role",
    highlights: [
      "Open Settings → Roles and review the permissions on each role.",
      "Pull-out and transfer actions sit on their own cards.",
      "Inventory, orders, sales, and deliveries pages stay the same. This is the permission list on Roles.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Monthly SIR is its own permission, separate from Branch inventory. Turn it on for roles that need Monthly SIR.",
      },
      {
        type: "improvement",
        description:
          "Branch and service center permissions are listed separately for inventory, deliveries, pull-outs, orders, and sales.",
      },
      {
        type: "improvement",
        description:
          "Older duplicate order and return permissions are hidden. Access already saved on a role still works.",
      },
      {
        type: "improvement",
        description:
          "Legacy duplicate Order and Return permissions have been hidden. When editing a role, ensure that the latest permission updates are used.",
      },
      {
        type: "improvement",
        description:
          "Branch pull-outs now has Create, Approve, and Manage on the role. Create starts a pull-out, Approve covers approve and reject, and Manage covers the list, Send, and Check SAP. Sending still ends the pull-out.",
      },
      {
        type: "improvement",
        description:
          "On Branch transfers, Create, Approve, and Receive control the Transfers page.",
      },
      {
        type: "improvement",
        description:
          "Service center pull-outs have their own Approve on the service center deliveries and pull-outs card.",
      },
      {
        type: "improvement",
        description: "Descriptions on module permissions are clearer.",
      },
      {
        type: "fix",
        description:
          "People who could already create, approve, send, or receive keep those buttons.",
      },
      {
        type: "fix",
        description:
          "New roles and permissions remain compatible with the existing setup. This ensures that legacy permissions continue to be supported, preventing conflicts.",
      },
    ],
  },
  {
    version: "0.95.4",
    date: "2026-11-17",
    releasedAt: "2026-11-17T17:55:00+08:00",
    title: "Service center pages in the main menus",
    highlights: [
      "Service center inventory, orders, sales, deliveries, and pull-outs now sit with the matching menus.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "The separate Service menu is gone. Service center inventory, deliveries, and pull-outs are under Inventory. Service center orders are under Orders, and service center sales are under Sales & Returns.",
      },
      {
        type: "fix",
        description:
          "Service center inventory, deliveries, and pull-outs open their own pages. They no longer repeat the branch lists.",
      },
    ],
  },
  {
    version: "0.95.3",
    date: "2026-11-17",
    releasedAt: "2026-11-17T16:45:00+08:00",
    title: "Market Survey reports and cleaner What's New",
    highlights: [
      "Market Survey can filter observations and download a report.",
      "What's New lists each update once.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "On Market Survey, choose the branch when you add or edit an observation. Filter the list by date, tick the rows you need, and download a report. If nothing is ticked, the report uses the From and To dates.",
      },
      {
        type: "improvement",
        description: "Observations are numbered, and you can step through them page by page.",
      },
      {
        type: "improvement",
        description: "A new observation is dated today, and that date stays as recorded.",
      },
      {
        type: "fix",
        description:
          "What's New lists each update once. A summary line is not repeated again under Feature, Improvement, or Fix.",
      },
    ],
  },
  {
    version: "0.95.2",
    date: "2026-11-17",
    releasedAt: "2026-11-17T16:05:00+08:00",
    title: "Aging stock, returns, and status names",
    highlights: [
      "A new sale warns when stock is over 30 days, and sales status uses the names from Settings.",
      "Returns and replacements name the next approver, and a branch leader can decide a pending defect from inventory.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "From the unit in Branch Inventory, a branch team leader can approve or reject a defect that is still waiting.",
      },
      {
        type: "improvement",
        description:
          "Add Line Items on a new sale shows Model Aging Validation when the chosen model has stock over 30 days. An older serial in the list shows its real age in days, such as the serial and 45 days. The selected serial still shows how old it is under the field.",
      },
      {
        type: "improvement",
        description:
          "On Add Line Items, brand, model, and serial stay hidden until you select a package.",
      },
      {
        type: "improvement",
        description:
          "Before a return or replacement request is sent, a message asks you to continue and names who approves it next.",
      },
      {
        type: "improvement",
        description:
          "On a replacement, New Invoice starts blank so you type a new transaction number and the other details. The branches stay with the sale. Same Invoice is unchanged.",
      },
      {
        type: "improvement",
        description:
          "The status shown on a sale follows the Sales & ATR labels in Settings, including Pending TL, Approved, Returned, Replaced, and the header statuses.",
      },
    ],
  },
  {
    version: "0.95.1",
    date: "2026-11-17",
    releasedAt: "2026-11-17T15:15:00+08:00",
    title: "Confirm before you continue",
    highlights: [
      "Choosing a model on a new sale warns you when that model still has units older than 30 days from the delivery receipt.",
      "Sales, returns, transfers, pull-outs, and deliveries ask you to confirm before they continue.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "On a new sale, choosing a model shows Model Aging Validation when that model has stock older than 30 days from the delivery receipt. OK lets you keep encoding.",
      },
      {
        type: "improvement",
        description:
          "Saving a sale, a header, or a serial, finishing a replacement, and requesting a return or replacement each ask Yes or No first. No leaves the form open.",
      },
      {
        type: "improvement",
        description:
          "Submitting a transfer or pull-out, saving or sending a pull-out, approving or rejecting one, and receiving or rejecting a delivery now ask before they continue. Service center orders, deliveries, pull-outs, and sales, and Official Sales processing, ask the same way.",
      },
    ],
  },
  {
    version: "0.95.0",
    date: "2026-11-17",
    releasedAt: "2026-11-17T14:30:00+08:00",
    title: "Super Admin oversight",
    highlights: [
      "Super Admin can open audit logs, SAP integration, policies, and planning from the setup menu.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Super Admin can open audit logs, SAP integration, policies, and planning from the setup menu.",
      },
      {
        type: "improvement",
        description:
          "If you already use Super Admin, sign out and back in once to see the new menus.",
      },
    ],
  },
  {
    version: "0.94.7",
    date: "2026-11-17",
    releasedAt: "2026-11-17T13:15:00+08:00",
    title: "Return and replacement status",
    highlights: [
      "A requested return or replacement holds the unit as Reserved until you finish or reject it.",
      "Sales show Returned or Replaced, and you finish them with Return Stock or Replace Stock.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Requesting a return or replacement holds that unit as Reserved. If the request is rejected, the unit goes back to the status it had before.",
      },
      {
        type: "improvement",
        description:
          "A return shows Returned and a replacement shows Replaced. A service return shows Service Returned, and a service replacement shows Service Replaced. You can filter the sales list by each status.",
      },
      {
        type: "improvement",
        description:
          "Finish a return with Return Stock, or a replacement with Replace Stock. A replacement still asks you to choose Same Invoice or New Invoice.",
      },
    ],
  },
  {
    version: "0.94.6",
    date: "2026-11-17",
    releasedAt: "2026-11-17T11:45:00+08:00",
    title: "Side menu section labels",
    highlights: [
      "Side menus now show section labels, the same way Inventory does.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Side menus now show section labels, the same way Inventory does.",
      },
    ],
  },
  {
    version: "0.94.5",
    date: "2026-11-17",
    releasedAt: "2026-11-17T11:00:00+08:00",
    title: "SAP integration Updated",
    highlights: [
      "SAP integration shows what was sent, what is waiting, and what needs another try.",
      "Each row uses the order or document number people already know.",
      "The list shows a row number, search, and 10 rows per page. Opening a row explains whether it was sent or what went wrong.",
      "Opening a SAP row shows who sent it and the document details.",
      "The extra details on a SAP row include the codes and record ids support uses.",
      "The practice inventory-sync button is gone.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "SAP integration shows what was sent, what is waiting, and what needs another try. Choose a card to see that group.",
      },
      {
        type: "improvement",
        description:
          "Each row uses the order or document number people already know.",
      },
      {
        type: "improvement",
        description:
          "The list shows a row number, search, and 10 rows per page. Opening a row explains whether it was sent or what went wrong.",
      },
      {
        type: "improvement",
        description: "Opening a SAP row shows who sent it and the document details.",
      },
      {
        type: "improvement",
        description:
          "The extra details on a SAP row include the codes and record ids support uses.",
      },
      {
        type: "fix",
        description:
          "The practice inventory-sync button is gone. Send no longer marks an older practice item as sent with a number that was not really in SAP.",
      },
    ],
  },
  {
    version: "0.94.4",
    date: "2026-11-17",
    releasedAt: "2026-11-17T09:55:00+08:00",
    title: "Sales list and new sale page",
    highlights: [
      "Sales status cards match the list. Choose a status to see only those lines.",
      "Search on Sales updates the cards and the list to the lines that match.",
      "Recording a new sale now opens with the same header and card as Create Order.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "On Sales, the cards count the same lines as the list, including returned and replaced sales. Sold, Official Sold, and TO FOLLOW stay on the cards. Returned/Replaced and Service Returned/Replaced show when you have those sales. Choose a card to see only that status. Total lines brings the full list back, and the sale columns stay on the list.",
      },
      {
        type: "improvement",
        description:
          "Searching Sales updates the cards and the list to the matching lines. A status card still narrows that search, and Total lines keeps your search while showing every status again.",
      },
      {
        type: "improvement",
        description:
          "When you record a new sale, Back to sales and Save Transaction sit together in the header. The sale details and the line items stay on one card, in the same places as before.",
      },
    ],
  },
  {
    version: "0.94.3",
    date: "2026-11-16",
    releasedAt: "2026-11-16T09:50:00+08:00",
    audience: "internal",
    title: "Assistant button hides when turned off",
    highlights: [
      "The teal sparkle button stays out of the way when the assistant is turned off for your company.",
      "On a branch’s unit list, status cards show the status name, and the red new-count marker sits on the unit total.",
      "The orders list shows who created an order and when in one column, so the row fits on screen.",
      "Same Invoice and New Invoice show the original sale details before you issue the replacement unit.",
      "The replacement model list only shows models that have stock at that branch.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "When you complete a replacement, Same Invoice and New Invoice show the sale details from the original invoice. Same Invoice is locked so you can check them. New Invoice lets you change those details, and the branches stay with the original sale. You still choose the replacement model and serial. The model list only shows models that have stock at that branch.",
      },
      {
        type: "improvement",
        description:
          "On the orders list, who created an order and when it was created sit together in one column. You can still sort by when it was created, and View details is easier to reach without scrolling sideways.",
      },
      {
        type: "fix",
        description:
          "Turning the assistant off in company or provider settings hides the corner sparkle button and the Help assist box. They come back only after the assistant is turned on again.",
      },
      {
        type: "fix",
        description:
          "On a branch’s unit list, each status card shows the status name only. The red marker for units you have not opened yet sits on that status total.",
      },
    ],
  },
  {
    version: "0.94.2",
    date: "2026-11-13",
    releasedAt: "2026-11-13T17:40:00+08:00",
    title: "Series filter on the open branch",
    highlights: [
      "Choose a series after you open a branch. The all-branches list always includes every series.",
      "Unit details shows the series for that model.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "View unit details shows the series saved on that model. A model with no series shows a dash.",
      },
      {
        type: "fix",
        description:
          "The series menu sits on the branch you opened, with status and model. All series is the default. Choosing a series limits the units, models, status cards, and series summary for that branch. Totals on the all-branches list stay complete.",
      },
    ],
  },
  {
    version: "0.94.1",
    date: "2026-11-13",
    releasedAt: "2026-11-13T16:30:00+08:00",
    title: "Backdated sales and return status",
    highlights: [
      "A sale can be dated up to 30 days in the past, and today or a later date still works.",
      "A returned or replaced sale keeps Returned/Replaced, and a service return keeps Service Returned/Replaced.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "When you record a sale, the transaction date still starts blank. You can choose today, a future date, or a past date up to 30 days ago. A date older than that is not accepted, unless that sale was already saved with it.",
      },
      {
        type: "fix",
        description:
          "After a return or replacement, the sale keeps the status Returned/Replaced. A service return or replacement keeps Service Returned/Replaced. That status stays while the request is reviewed, approved, and finished.",
      },
    ],
  },
  {
    version: "0.94.0",
    date: "2026-11-13",
    releasedAt: "2026-11-13T12:16:00+08:00",
    title: "Pull-outs: Check SAP and the client slip layout",
    highlights: [
      "Check SAP on a pull-out finds the IT or Return that carries the pull-out number and marks those units Pulled out.",
      "A DR copied from that Return comes back to the branch as a new delivery to accept.",
      "Pull-out and transfer slips print in your company's slip layout.",
      "Create forms for transfers and pull-outs list only your own branches.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Check SAP replaces linking an SAP document by hand. In SAP, put the pull-out number in the IT or Return row field \"Pull Out Number Generated in ISMS\", then press Check SAP on the pull-out. The units it lists become Pulled out (PO) and no longer show in Branch Inventory. When every unit is found, the pull-out itself is Pulled out, and the pull-out history records each step.",
      },
      {
        type: "feature",
        description:
          "When a DR in SAP is copied from that Return (or carries the pull-out number), the same Check SAP picks it up: its units go in transit (DIT) on a new delivery for the branch to accept.",
      },
      {
        type: "improvement",
        description:
          "Pull-outs print as a Pull-out Slip with a branch copy and an accounting copy. Transfers print a Transfer Release Slip and a Transfer Delivery Slip with branch, accounting and demand copies. Each slip lists the model and serial of every unit with its condition or remarks, and has Approved by and Received by signature lines.",
      },
      {
        type: "improvement",
        description:
          "When you create a transfer or a pull-out, the branch lists show only the branches assigned to you.",
      },
      {
        type: "fix",
        description:
          "Creating and approving transfers no longer fails when the For transfer status is missing from your status settings.",
      },
    ],
  },
  {
    version: "0.93.0",
    date: "2026-11-13",
    releasedAt: "2026-11-13T12:00:00+08:00",
    title: "Filter branch inventory by series",
    highlights: [
      "Filter the branch inventory list by series, and that series stays selected when you open a branch.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "On Branch Inventory, you can filter the list by series. Opening a branch keeps that series, so the stock you see matches the filter you chose.",
      },
    ],
  },
  {
    version: "0.92.0",
    date: "2026-11-13",
    releasedAt: "2026-11-13T11:56:00+08:00",
    title: "Sales returns no longer wait for Customer Service",
    highlights: [
      "A return started by a dealer goes to the Team Leader.",
      "Other sales returns are approved when they are requested.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Sales returns no longer wait for Customer Service. A return started by a dealer goes to the Team Leader. Any other sales return is approved when it is requested.",
      },
    ],
  },
  {
    version: "0.91.0",
    date: "2026-11-13",
    releasedAt: "2026-11-13T11:52:00+08:00",
    title: "Attach files to a new order",
    highlights: [
      "Add images or PDFs when you create an order, and open them again later on that order.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "When you create an order, you can attach up to 5 images or PDFs, 4 MB each. Those files stay on the order so you can open them later. If a file cannot be attached, the order is still submitted and you are told which file failed.",
      },
    ],
  },
  {
    version: "0.90.1",
    date: "2026-11-13",
    releasedAt: "2026-11-13T11:48:00+08:00",
    title: "Create Order columns and sale dates",
    highlights: [
      "On Create Order, the CBM heading lines up with the CBM numbers, and the note stays in its own column.",
      "A new sale starts with a blank transaction date, and only today or a future date can be used.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "On Create Order, the CBM heading lines up with the CBM numbers, and the note stays in its own column.",
      },
      {
        type: "fix",
        description:
          "A new sale starts with a blank transaction date. You can choose today or a future date only.",
      },
    ],
  },
  {
    version: "0.90.0",
    date: "2026-11-12",
    releasedAt: "2026-11-12T17:00:00+08:00",
    title: "Logistics: faster transfers, clearer pull-outs, branded slips",
    highlights: [
      "When the team leader approves a transfer, the units go in transit to the receiving branch right away.",
      "Picking pull-out units shows the problem already recorded for each unit.",
      "You can link a pull-out unit to the IT or Return you made in SAP.",
      "Pull-out, transfer, release slip and delivery receipt print-outs carry your company logo and address.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "On a pull-out, Link SAP document lets you enter the IT or Return number you created in SAP and pick the units it covers. ISMS checks that the document exists and lists those serials before saving the link. Nothing is posted to SAP, and the pull-out history shows when a link is added or removed.",
      },
      {
        type: "improvement",
        description:
          "Transfers no longer wait for a separate release step. The releasing branch's team leader approves or rejects the request, and approval sends the units in transit. The receiving branch then accepts or rejects each serial; rejected units go back to the releasing branch as stock. Help and the Transfers workflow chart describe the new steps.",
      },
      {
        type: "improvement",
        description:
          "When picking units for a pull-out, a Problem description column shows the problem recorded from an approved defect report or a sales return, and search also matches it.",
      },
      {
        type: "improvement",
        description:
          "Company Settings has a document header for your address and contact lines. It prints beside the company logo on pull-out, transfer, release slip and delivery receipt print-outs, which now use the Ubuntu font.",
      },
    ],
  },
  {
    version: "0.89.0",
    date: "2026-11-12",
    releasedAt: "2026-11-12T10:00:00+08:00",
    title: "Branch Inventory — checklist, value, and a clearer stock view",
    highlights: [
      "Reporting a defect uses a problem checklist, and the team leader sees the items you tick.",
      "The inventory summary cards show the peso value as well as the quantity.",
      "A branch's status cards show the peso value as well as the quantity.",
      "Sold and Official Sold no longer appear on the inventory screen.",
      "Branch Inventory opens the newer inventory view.",
      "The new-unit count sits on the branch row next to the status number, so you can see which branch changed.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "When you mark a unit defective, you tick the problem from the checklist. At least one item is required, and those names are what the team leader reviews. The four inventory summary cards now show the peso value under the quantity, using the latest price for each model.",
      },
      {
        type: "improvement",
        description:
          "Sold and Official Sold stay on the sales screens and no longer appear in inventory totals, status columns, or the unit list. Branch Inventory in the menu opens the newer inventory view.",
      },
    ],
  },
  {
    version: "0.88.0",
    date: "2026-11-10",
    releasedAt: "2026-11-10T19:20:00+08:00",
    title: "Branch Inventory v2 — see what changed",
    highlights: [
      "The sidebar and status codes show how many units changed since you last opened them.",
      "Unit details shows when the status last changed.",
      "The unit list shows 10 rows at a time, with the rows control beside search.",
      "The all-branches list can show 10 rows at a time.",
      "Branch Inventory still opens when the changed-unit count cannot be loaded.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Branch Inventory v2 shows a count in the menu and beside each status when units have changed since you last opened them. Opening a unit clears that one. Unit details shows the date and time of the last status change, or that it was not recorded. The unit list shows 10 rows at a time, and the rows control sits beside search.",
      },
      {
        type: "improvement",
        description: "The all-branches list can show 10 rows at a time.",
      },
      {
        type: "fix",
        description:
          "Opening Branch Inventory no longer stops the page when the changed-unit count cannot be read. Those counts show as zero until the next successful load.",
      },
    ],
  },
  {
    version: "0.87.4",
    date: "2026-11-10",
    releasedAt: "2026-11-10T18:45:00+08:00",
    title: "Branch Inventory v2 — filters sit with the table",
    highlights: [
      "Search and filters now live with the inventory table.",
      "A branch opens with its name as the title, and the series summary sits under the status cards.",
      "Change status is in one place, and the status column no longer shows extra action buttons.",
      "The all-branches list shows a row number and status badges on the status columns.",
      "Status badges show the short code, and the checkbox and row number have a little space.",
      "Search updates as you type and suggests serials and models.",
      "Status and model filters list every option for the branch, and All shows the full list again.",
      "The no-stock note appears only when the list truly has no in-stock units.",
      "The eligibility note is in unit details instead of on the row.",
      "A display unit can go back to stock, or be sent as defective for approval.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "On Branch Inventory v2, search, status, model, and off-planogram filters are inside the table. The branch name is the page title. Series totals sit under the status cards. You change status from the selection bar or unit details, and each row shows only its status badge.",
      },
      {
        type: "improvement",
        description:
          "The all-branches list shows a row number and status badges on the status columns.",
      },
      {
        type: "improvement",
        description:
          "Status badges show the short code, and the checkbox and row number have a little space.",
      },
      {
        type: "fix",
        description:
          "Search runs as you type and offers suggestions, without a Search button. Status and model menus list every option for the branch, and All clears that filter. The note about no in-stock units shows only when none are in stock, with space above the column headers. The checkbox and row number sit closer together.",
      },
      {
        type: "fix",
        description:
          "A display unit can be selected and changed. Return it to stock right away, or describe the problem and wait for the team leader. In-stock units can still become display units or defects. A defective unit cannot be changed, and you change one status at a time.",
      },
    ],
  },
  {
    version: "0.87.3",
    date: "2026-11-10",
    releasedAt: "2026-11-10T18:00:00+08:00",
    title: "Branch Inventory v2 — clearer browse and status changes",
    highlights: [
      "The all-branches home shows clearer summaries, exception hints, and the same helpful labels you expect.",
      "Inside a branch, see models and off-planogram exceptions in the table, with total and off-planogram counts up top.",
      "Change status from the toolbar, bulk bar, or unit details drawer for in-stock units.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Branch Inventory v2 matches the updated layouts: metric subtexts and branch exception hints on the home list, a model column and exception column on branch units, a stat strip with totals and off-planogram counts, and clearer STK selection and bulk actions.",
      },
      {
        type: "fix",
        description:
          "The unit details drawer shows planogram and status guidance, empty delivery fields as not recorded, and a Change status action when the unit is in stock.",
      },
    ],
  },
  {
    version: "0.87.2",
    date: "2026-11-10",
    releasedAt: "2026-11-10T16:30:00+08:00",
    title: "Branch Inventory v2 — full branch overview",
    highlights: [
      "Branch Inventory v2 opens on the full branch table with the same solid tables as the rest of the app.",
      "Off-planogram filter is back on the branch list and on each branch’s units.",
      "Branch unit lists show aging, delivery details, and planogram status like the classic inventory table.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Opening Branch Inventory v2 lands on all branches with summary metrics, series totals, search, and the branch status table. Tables use the standard in-app layout. You can filter to off-planogram units on the home list and inside a branch. The selection bar no longer duplicates clear actions, and branch unit rows match the familiar serial, delivery, aging, and status columns.",
      },
    ],
  },
  {
    version: "0.87.0",
    date: "2026-11-10",
    releasedAt: "2026-11-10T13:40:00+08:00",
    title: "Branch Inventory that starts with what needs attention",
    highlights: [
      "Branch Inventory v2 opens on defective units and models that are off the planogram.",
      "Open a branch to mark stock as display units, or send defects for the branch team leader to approve.",
      "The current Branch Inventory page stays as it is.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Start from what needs attention, then open a branch and its serials. In-stock units can be marked as display units, and the stock and display counts update together. Sending a defect asks for the problem and leaves the unit in stock until that branch’s team leader approves. Other statuses can be reviewed, and the current Branch Inventory page is still there.",
      },
    ],
  },
  {
    version: "0.86.0",
    date: "2026-11-10",
    releasedAt: "2026-11-10T10:00:00+08:00",
    title: "Display units and defect approval",
    highlights: [
      "Staff can mark a unit as display stock, send a defect for the branch team leader to approve, or put a display unit back to stock.",
      "A defective unit stays defective. Display units are not counted as stock you can sell.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "On stock and display units, mark the unit as a display unit or return it to stock right away. Sending it as defective asks for the problem and waits for that branch’s team leader. Until they approve, the unit stays as it is. Rejecting the report leaves it unchanged. A unit that is already defective cannot be changed here.",
      },
      {
        type: "improvement",
        description:
          "All serials keeps display units and defective units on the list. The stock count, series summary, and order on-hand still count stock only.",
      },
      {
        type: "fix",
        description:
          "Stock and Display unit update that serial and the branch and model counts right away. Defective opens the problem description so it can be sent to the team leader; the unit stays as it is until they approve.",
      },
    ],
  },
  {
    version: "0.85.0",
    date: "2026-11-03",
    releasedAt: "2026-11-03T15:44:00+08:00",
    title: "Order summary, faster rejects, Target DII and SAP-made orders",
    highlights: [
      "Reports → Order summary lists every order request for a day, week, month or date range by status, and prints or exports to PDF or Excel.",
      "Rejecting units at receipt no longer waits for the TL: Logistics confirms the list and ISMS creates the IT or Return in SAP right away.",
      "Supply Planning can approve 0, less, or more than requested, or any item that was not requested, and sees a Target DII per brand from Branch quotas.",
      "Sales Orders made directly in SAP come into ISMS as approved orders marked SAP, and consignment deliveries show the DR number typed in SAP.",
      "Service center orders use the same order form and post to SAP as Sales Orders when approved.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Order summary shows one row per order: when it was made, number, source (ISMS or SAP), type, branch, brand, status, requested and approved quantities and amounts, CBM, who made it and its SAP document, with totals. Pick Today, Yesterday, This week, This month or a date range, and which statuses to show.",
      },
      {
        type: "feature",
        description:
          "The reject step lists every unit being rejected. Confirming posts the IT (consignment) or Return (outright) to SAP and shows its SAP number when done. Each unit can be marked DEF so it goes back to the warehouse as defective.",
      },
      {
        type: "feature",
        description:
          "Branch quotas can carry an optional Target DII (days) for each brand and month, set on the form or in the quota import (target_dii column). Orders show it as Target DII next to the Computed DII, and it follows the brand you pick.",
      },
      {
        type: "feature",
        description:
          "In the review window Supply Planning sees every orderable item, not just the requested ones, and can change any approved quantity.",
      },
      {
        type: "feature",
        description: "The Orders list has a brand filter that keeps orders with at least one item of that brand.",
      },
      {
        type: "feature",
        description:
          "After approval, the message shows the SAP number of the ITR or SO that was created, for example SO 97581. Service center orders show their SO number too.",
      },
      {
        type: "feature",
        description:
          "Settings → Ordering has a start date for importing Sales Orders made in SAP; leave it empty to keep the import off. Open SOs come in, and closed ones only when they have a DR. Orders and Order History show where each order came from: ISMS or SAP.",
      },
      {
        type: "feature",
        description:
          "When an SAP-made SO is closed or cancelled in SAP without a DR, logistics gets a notice and can close the order from its delivery page.",
      },
      {
        type: "feature",
        description:
          "Settings → Ordering holds the service center Sales Order defaults: the customers it can bill, the warehouse, and the SAP codes on each line. The service center order form lists the SAP stock in the warehouse you order from.",
      },
      {
        type: "feature",
        description:
          "Serial number logs show approval steps, unit transfers and delivery returns, including who rejected an approval.",
      },
      {
        type: "feature",
        description: "Provinces can be imported from an Excel or CSV file under Settings → Master data.",
      },
      {
        type: "improvement",
        description:
          "Deliveries show SAP doc#, DR# and DR date side by side. A DR number typed in SAP after the transfer was made is picked up on the next SAP check, and Check SAP now also brings in new Sales Orders made in SAP.",
      },
      {
        type: "improvement",
        description:
          "If SAP does not take a rejected unit's IT or Return, the person who rejected it can retry or cancel it from the delivery. Logistics can now reject units at receipt.",
      },
      {
        type: "improvement",
        description:
          "Total CBM in the review window follows the approved quantities: each item's CBM times its approved quantity, added up.",
      },
      {
        type: "improvement",
        description: "SP remarks are typed and read right in the table. Long remarks scroll inside the cell.",
      },
      {
        type: "improvement",
        description: "The DII figure on orders is now called Computed DII, and sold units (SLD) no longer show in the Orders module.",
      },
      {
        type: "improvement",
        description:
          "Creating an order starts with the mode of payment. Manual or Special is set for you from whether you add additional items.",
      },
      {
        type: "improvement",
        description: "Service center locations are added and edited in a pop-up window.",
      },
      {
        type: "improvement",
        description: "Branch inventory filters as you type, with no Search button. Warehouse stock moved under Reports → Inventory.",
      },
      {
        type: "fix",
        description: "Sales Orders sent to SAP fill only the Branch column; both branch name columns stay empty.",
      },
      {
        type: "fix",
        description: "Outright Sales Orders bill the branch warehouse's customer code in SAP.",
      },
      {
        type: "fix",
        description: "The Inventory report preview uses the same SAP DOC# and SAP DOC DATE headings as its export again.",
      },
      {
        type: "fix",
        description: "Sales from an alternate branch show only the branch you selected.",
      },
    ],
  },
  {
    version: "0.84.0",
    date: "2026-10-28",
    releasedAt: "2026-10-28T18:48:00+08:00",
    title: "Receive or reject units on arrival",
    highlights: [
      "When a delivery arrives, the branch receives or rejects all units at once, or ticks units to act on just those.",
      "Rejected units go to the TL as an IT request (consignment) or a Return request (outright). Once approved, ISMS creates the IT or Return in SAP and the units go back to the warehouse.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "The receive window has two buttons: Receive and Reject. Every unit starts ticked, so they read Receive all and Reject all; untick units and they change to Receive ticked and Reject ticked.",
      },
      {
        type: "feature",
        description:
          "Rejecting asks for optional remarks for the whole request and for each unit. Blank remarks are filled in for you.",
      },
      {
        type: "feature",
        description:
          "Each reject is its own request. The branch can receive some units, reject others, then receive or reject more later; each approved reject becomes its own SAP document.",
      },
      {
        type: "feature",
        description:
          "A delivery's page lists its rejected units: each request with its status, unit count, SAP number and remarks, and its own Review or Retry button for the TL.",
      },
      {
        type: "improvement",
        description:
          "Units waiting on a reject request show apart in the receive window and cannot be received or rejected again until the TL decides.",
      },
      {
        type: "improvement",
        description:
          "The SAP IT or Return names the original ITR or SO in its remarks, carries the branch and each unit's remarks on its lines, and shows in ISMS as IT: or Return: with its number.",
      },
      {
        type: "improvement",
        description: "Deliveries and Branch Inventory show the SAP document number as DR: or IT:, so you know where to look in SAP.",
      },
      {
        type: "improvement",
        description: "Stock updates from SAP run faster.",
      },
      {
        type: "fix",
        description: "Outright orders sent to SAP now carry the branch and the Outright business type on every line.",
      },
      {
        type: "fix",
        description: "Large SAP syncs no longer fail when they look up many records at once.",
      },
      {
        type: "fix",
        description: "The Request return button on a delivery is gone; rejecting happens in the receive window.",
      },
    ],
  },
  {
    version: "0.83.0",
    date: "2026-10-28",
    title: "Dispatch happens in SAP",
    highlights: [
      "Deliveries are dispatched in SAP with Copy To: the order's ITR becomes an Inventory Transfer, its SO a Delivery. ISMS picks it up within about 10 minutes and the units show as in transit for the branch to accept.",
      "Each delivery has a SAP section with the ITR or SO number to copy from, and every SAP document ISMS found for it.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "ISMS follows SAP Copy To on its own: the serials picked in SAP become in transit on the delivery, with the DR or transfer number and date.",
      },
      {
        type: "feature",
        description:
          "Check SAP now, on Deliveries and on a delivery waiting for SAP, looks for new SAP documents right away instead of waiting for the next check.",
      },
      {
        type: "feature",
        description:
          "Logistics gets a notification when a SAP document cannot be added to a delivery, with the reason (for example a serial ISMS already shows elsewhere). It clears once the document is sorted out.",
      },
      {
        type: "improvement",
        description:
          "The Dispatch and Reject buttons on an approved delivery are gone, since dispatch now happens in SAP. Receiving, returns, and rejecting units on arrival work as before.",
      },
      {
        type: "improvement",
        description:
          "Stock in on warehouse locations is gone: stock comes from SAP. Existing locations and Edit location stay.",
      },
      {
        type: "improvement",
        description: "The Unit transfers tab is hidden. Branch-to-branch moves use Transfers.",
      },
    ],
  },
  {
    version: "0.82.0",
    date: "2026-10-27",
    title: "Orders show their mode of payment and ITR or SO number",
    highlights: [
      "Consignment orders are numbered ITR# and outright orders SO#, and both order lists show each order's mode of payment.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "New orders are numbered by how they are paid: ITR# for consignment, SO# for outright. Existing orders keep their numbers.",
      },
      {
        type: "feature",
        description:
          "Orders and Order History show a Mode of payment column, coloured by consignment or outright, and the search box finds orders by it.",
      },
      {
        type: "improvement",
        description:
          "An order's page shows the SAP document and its ITR or SO number as separate fields.",
      },
      {
        type: "improvement",
        description:
          "The ITR or SO sent to SAP now carries the order number and branch name on every line, the order notes as remarks, a clearer journal remark, and the delivery due date when one is set.",
      },
      {
        type: "fix",
        description:
          "Typing in a quantity field replaces the 0 instead of adding to it, and a cleared field stays empty.",
      },
    ],
  },
  {
    version: "0.81.1",
    date: "2026-10-27",
    title: "Warehouse locations in a window",
    highlights: [
      "A warehouse's locations open in their own window, with a list that scrolls and an add form that stays in view.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Locations open in a window instead of stretching the warehouse row, and a long list scrolls inside it.",
      },
      {
        type: "fix",
        description:
          "A location code can be used only once per warehouse (names may repeat), even if two people add it at the same moment.",
      },
    ],
  },
  {
    version: "0.81.0",
    date: "2026-10-27",
    title: "Sync only the serial numbers you need",
    highlights: [
      "Sync from SAP can now pull just the serial numbers, models, brands, branches, or warehouses you pick. Leave it empty to sync everything.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Sync from SAP on Serial numbers lets you paste serial numbers or pick models, brands, branches, or warehouses, and re-reads only those from SAP.",
      },
      {
        type: "improvement",
        description: "The Sync from SAP button is also on Branch inventory.",
      },
      {
        type: "improvement",
        description:
          "Stopping a sync now says to run Sync from SAP again to pick up the rest.",
      },
    ],
  },
  {
    version: "0.80.22",
    date: "2026-10-27",
    releasedAt: "2026-10-27T11:45:00+08:00",
    title: "New orders get a random order number",
    highlights: [
      "New orders get a random order number for the month, and a number already in use is never given out again.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "New orders get a random order number for the month, and a number already in use is never given out again.",
      },
    ],
  },
  {
    version: "0.80.21",
    date: "2026-10-27",
    releasedAt: "2026-10-27T11:21:00+08:00",
    title: "A message when SAP does not accept an order",
    highlights: [
      "If SAP does not accept the order, a message explains why, and the order stays pending under the same order number.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "If SAP does not accept the order, a message explains why, and the order stays pending under the same order number.",
      },
    ],
  },
  {
    version: "0.80.20",
    date: "2026-10-27",
    releasedAt: "2026-10-27T10:40:00+08:00",
    title: "Supply Planning review follows the order sheet",
    highlights: [
      "Supply Planning’s review screen follows the order sheet, including the branch quota, days of inventory, and the columns used to approve a request.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Supply Planning’s review screen follows the order sheet: brand quota, DII, inventory by status, sales, rate, MIL, suggestion, order, CBM, approved quantity, and SP remarks.",
      },
      {
        type: "improvement",
        description:
          "Creating an order now shows each model’s sales this month and its share of the brand, in the same column order as the order sheet.",
      },
      {
        type: "fix",
        description:
          "Creating an order on a shorter screen keeps the model list scrolling inside the page, with stock totals and columns staying in view.",
      },
    ],
  },
  {
    version: "0.80.19",
    date: "2026-10-26",
    releasedAt: "2026-10-26T17:10:00+08:00",
    title: "Transfers stay inside a dealer group",
    highlights: [
      "A transfer can go to another branch of the same dealer, even when that branch is outside your area of responsibility.",
      "A different dealer stays blocked.",
      "Only the releasing branch's team leader is asked to approve.",
      "After approval, the receiving branch can accept or reject each serial, and a rejected serial needs a reason.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "The receiving branch can accept or reject each serial. Accept moves the unit to that branch as stock and updates the delivery receipt number. The original delivery date stays the same. Reject leaves the unit at the releasing branch as stock. The release slip and delivery receipt print when the releasing team leader approves.",
      },
      {
        type: "improvement",
        description:
          "Branches of the same dealer can transfer to each other. Approval waits only for the team leader of the releasing branch, and the receiving branch sees the request after that approval.",
      },
      {
        type: "fix",
        description:
          "Choosing another branch of the same dealer no longer says it is outside your area of responsibility.",
      },
    ],
  },
  {
    version: "0.80.18",
    date: "2026-10-26",
    releasedAt: "2026-10-26T16:45:00+08:00",
    title: "Print after the waybill is saved",
    highlights: [
      "Logistics can enter the waybill, courier, and schedule date on a delivery or a transfer.",
      "Print is available after those details are saved.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Print a delivery or a transfer after the waybill, courier, and schedule date are saved.",
      },
      {
        type: "improvement",
        description:
          "Transfers now include the same waybill, courier, and schedule date as deliveries.",
      },
    ],
  },
  {
    version: "0.80.17",
    date: "2026-10-26",
    releasedAt: "2026-10-26T16:05:00+08:00",
    title: "Logistics statuses follow Status settings",
    highlights: [
      "Deliveries, transfers, and pull-outs use the names, colors, and order saved in Organization → Status settings.",
      "Add, rename, recolor, or turn off a delivery, transfer, or pull-out status and the lists, progress, and counts follow that change.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Delivery, transfer, and pull-out progress and counts follow the statuses in Status settings, including the name, color, and order.",
      },
    ],
  },
  {
    version: "0.80.16",
    date: "2026-10-26",
    releasedAt: "2026-10-26T15:25:00+08:00",
    title: "Series summary follows Master data",
    highlights: [
      "Stock units Series summary groups quantity and value by the series saved on each model.",
      "Change a model's series in Master data and that quantity moves into the new series.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Series summary follows the series on the model. Moving a model from one series to another moves its quantity, and models with no series stay together.",
      },
    ],
  },
  {
    version: "0.80.15",
    date: "2026-10-26",
    releasedAt: "2026-10-26T15:10:00+08:00",
    title: "Same page as creating an order",
    highlights: [
      "Opening a delivery, transfer, pull-out, or saved order uses the same page and table as creating an order, with that document's progress on the page.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Opening a delivery, transfer, pull-out, or saved order uses the same page and table as creating an order, with that document's progress on the page.",
      },
    ],
  },
  {
    version: "0.80.14",
    date: "2026-10-26",
    releasedAt: "2026-10-26T14:35:00+08:00",
    title: "Open a delivery from the list",
    highlights: [
      "A delivery row opens the delivery, the same way a transfer or pull-out does.",
      "Opening an order or a delivery uses the same sections as creating an order, and the order page shows the stock, request, and approval details.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "A delivery row opens the delivery, the same way a transfer or pull-out does.",
      },
      {
        type: "improvement",
        description:
          "Opening an order or a delivery uses the same sections as creating an order, and the order page shows the stock, request, and approval details.",
      },
    ],
  },
  {
    version: "0.80.13",
    date: "2026-10-26",
    releasedAt: "2026-10-26T14:10:00+08:00",
    title: "Review until the order moves on",
    highlights: [
      "Supply Planning sees Review until the order has moved on, and a delivery, transfer, or pull-out shows its progress once.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Supply Planning sees Review until the order has moved on, and a delivery, transfer, or pull-out shows its progress once.",
      },
    ],
  },
  {
    version: "0.80.12",
    date: "2026-10-26",
    releasedAt: "2026-10-26T13:45:00+08:00",
    title: "Product specialists see their own orders",
    highlights: ["A product specialist sees only the orders they created."],
    changes: [
      {
        type: "improvement",
        description: "A product specialist sees only the orders they created.",
      },
    ],
  },
  {
    version: "0.80.11",
    date: "2026-10-26",
    releasedAt: "2026-10-26T13:20:00+08:00",
    title: "Stages show icons and recorded times",
    highlights: [
      "Opening a delivery, transfer, or pull-out shows its stages with icons and the time already recorded.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Opening a delivery, transfer, or pull-out shows its stages with icons and the time already recorded.",
      },
    ],
  },
  {
    version: "0.80.10",
    date: "2026-10-26",
    releasedAt: "2026-10-26T12:55:00+08:00",
    title: "See logistics as a table or with progress",
    highlights: [
      "Deliveries, transfers, and pull-outs can be shown as a table or with each document's progress on the row.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Deliveries, transfers, and pull-outs can be shown as a table or with each document's progress on the row.",
      },
    ],
  },
  {
    version: "0.80.9",
    date: "2026-10-26",
    releasedAt: "2026-10-26T12:40:00+08:00",
    title: "Your special order stays on the list",
    highlights: [
      "A special order you submitted stays on the orders list, and View details can open the full order page.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "A special order you submitted stays on the orders list, and View details can open the full order page.",
      },
      {
        type: "improvement",
        description: "On the orders list, the time sits under the date so the actions stay in view.",
      },
    ],
  },
  {
    version: "0.80.8",
    date: "2026-10-26",
    releasedAt: "2026-10-26T09:55:00+08:00",
    title: "Submit confirmation includes total CBM",
    highlights: [
      "Before you submit an order, the confirmation includes the total CBM already shown on that order.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Before you submit an order, the confirmation includes the total CBM already shown on that order.",
      },
      {
        type: "fix",
        description: "Confirming an order sends it one time.",
      },
    ],
  },
  {
    version: "0.80.7",
    date: "2026-10-26",
    releasedAt: "2026-10-26T09:45:00+08:00",
    title: "After you submit, you can see the order",
    highlights: [
      "After you submit an order, a page shows the order number, where it is waiting, and the models you sent.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "After you submit an order, a page shows the order number, where it is waiting, and the models you sent.",
      },
      {
        type: "improvement",
        description:
          "Before an order is submitted, you can filter models by the brands on that branch’s planogram and review a summary.",
      },
      {
        type: "improvement",
        description:
          "The orders list shows who created each order and when, and editing a line uses a simpler form.",
      },
    ],
  },
  {
    version: "0.80.6",
    date: "2026-10-26",
    releasedAt: "2026-10-26T09:15:00+08:00",
    title: "Create Order is easier to leave and trim",
    highlights: [
      "On Create Order, Back to orders is the way out, model rows can be numbered and removed together, and a special order shows a note above the models.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "On Create Order, Back to orders is the way out, model rows can be numbered and removed together, and a special order shows a note above the models.",
      },
    ],
  },
  {
    version: "0.80.5",
    date: "2026-10-26",
    releasedAt: "2026-10-26T09:10:00+08:00",
    title: "Create order reads like a form",
    highlights: [
      "The create-order page reads like a form, with each model on a single row.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "The create-order page reads like a form, with each model on a single row.",
      },
    ],
  },
  {
    version: "0.80.4",
    date: "2026-10-26",
    releasedAt: "2026-10-26T09:05:00+08:00",
    title: "One menu collapse button",
    highlights: [
      "While a section menu is open, the extra collapse button beside the version is hidden. It comes back when the menu is closed so you can open it again.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "While a section menu is open, the extra collapse button beside the version is hidden. It comes back when the menu is closed so you can open it again.",
      },
    ],
  },
  {
    version: "0.80.3",
    date: "2026-10-24",
    releasedAt: "2026-10-24T16:50:00+08:00",
    title: "Create order asks first",
    highlights: [
      "Choosing Create Order asks for the dealer, branch, and order type first, then shows the models for that branch.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Choosing Create Order asks for the dealer, branch, and order type first, then shows the models for that branch.",
      },
    ],
  },
  {
    version: "0.80.2",
    date: "2026-10-24",
    releasedAt: "2026-10-24T15:50:00+08:00",
    title: "Models on their own rows",
    highlights: [
      "Creating an order lists each model on its own row instead of a spreadsheet, with stock, quantity, and totals still on the page.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Creating an order lists each model on its own row instead of a spreadsheet, with stock, quantity, and totals still on the page.",
      },
    ],
  },
  {
    version: "0.80.1",
    date: "2026-10-24",
    releasedAt: "2026-10-24T15:30:00+08:00",
    title: "Clearer create order",
    highlights: [
      "Creating an order keeps the same steps, with the models, totals, and branch details easier to scan.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Creating an order keeps the same steps, with the models, totals, and branch details easier to scan.",
      },
    ],
  },
  {
    version: "0.80.0",
    date: "2026-10-24",
    releasedAt: "2026-10-24T13:50:00+08:00",
    title: "Easier menus and orders",
    highlights: [
      "Menus open in two steps: choose a section, then the page you need.",
      "Manual and Special orders share one list. Choose which type to see. Auto replenish stays on its own page.",
      "Creating an order opens its own page.",
      "Order, delivery, transfer, and pull-out details show the real stage and the history already recorded for that stage.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Menus open in two steps: choose a section, then the page you need.",
      },
      {
        type: "feature",
        description:
          "Manual and Special orders share one list, with a choice of type. Auto replenish stays on its own page.",
      },
      {
        type: "feature",
        description: "Creating an order opens its own page.",
      },
      {
        type: "improvement",
        description:
          "Order, delivery, transfer, and pull-out details show the real stage and the history already recorded for that stage.",
      },
    ],
  },
  {
    version: "0.79.1",
    date: "2026-10-23",
    releasedAt: "2026-10-23T15:45:00+08:00",
    title: "Delivery progress",
    highlights: [
      "Opening a delivery shows its progress above the order, the DR, and the units.",
      "Opening a delivery, transfer, or pull-out no longer repeats the module guide. The guide stays on the list.",
      "Delivery, transfer, and pull-out details now share a cleaner layout with easier-to-read progress, unit lists, and history.",
      "Delivery, transfer, and pull-out details use color so progress and each section are easier to scan.",
      "Opening an order from Order History uses the same sections, with a plain header.",
      "Progress steps move as an order, delivery, transfer, or pull-out moves forward.",
      "On a pull-out, remarks sit with the requestor, next to the logistics details.",
      "Repeated history events, such as Units received, show once.",
      "The pull-out receipt note sits under the progress steps as a warning, not as a popup, and an in-transit document no longer uses a blue header.",
      "Approve and Reject stay on the pull-out page. The list only opens it.",
      "Opening a pull-out or transfer shows the current step, with the action for that step. Earlier steps stay as a short line.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Opening a delivery shows its progress above the order, the DR, and the units.",
      },
      {
        type: "improvement",
        description:
          "Opening a delivery, transfer, or pull-out no longer repeats the module guide. The guide stays on the list.",
      },
      {
        type: "improvement",
        description:
          "Delivery, transfer, and pull-out details now share a cleaner layout with easier-to-read progress, unit lists, and history.",
      },
      {
        type: "improvement",
        description:
          "Delivery, transfer, and pull-out details use color so progress and each section are easier to scan.",
      },
      {
        type: "improvement",
        description:
          "Opening an order from Order History uses the same sections, with a plain header.",
      },
      {
        type: "improvement",
        description:
          "Progress steps move as an order, delivery, transfer, or pull-out moves forward.",
      },
      {
        type: "improvement",
        description:
          "On a pull-out, remarks sit with the requestor, next to the logistics details.",
      },
      {
        type: "improvement",
        description:
          "Repeated history events, such as Units received, show once.",
      },
      {
        type: "improvement",
        description:
          "The pull-out receipt note sits under the progress steps as a warning, not as a popup, and an in-transit document no longer uses a blue header.",
      },
      {
        type: "improvement",
        description:
          "Approve and Reject stay on the pull-out page. The list only opens it.",
      },
      {
        type: "improvement",
        description:
          "Opening a pull-out or transfer shows the current step, with the action for that step. Earlier steps stay as a short line.",
      },
    ],
  },
  {
    version: "0.79.0",
    date: "2026-10-23",
    releasedAt: "2026-10-23T14:30:00+08:00",
    title: "Setup account",
    highlights: [
      "The setup account opens a Setup home instead of daily operations.",
      "That account keeps company, people, places, product lists, and the rules orders and pull-outs need.",
      "That account can set up custom dashboards and see who is using the site.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "The setup account opens a Setup home and can maintain company details, people, branches, warehouses, dealers, and the product and lookup lists.",
      },
      {
        type: "improvement",
        description:
          "Orders, deliveries, stock, sales, returns, and reports stay with the teams that run them.",
      },
      {
        type: "improvement",
        description:
          "The setup account can set up custom dashboards and see who is using the site.",
      },
    ],
  },
  {
    version: "0.78.0",
    date: "2026-10-23",
    releasedAt: "2026-10-23T12:50:00+08:00",
    title: "Pull-out checklist",
    highlights: [
      "You can keep pull-out classification, unit packing condition, and accessory completeness under Settings → Master data.",
      "On each selected unit you can choose more than one classification, packing condition, and accessory completeness.",
      "The lists can be searched and show 10 at a time.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "You can keep pull-out classification, unit packing condition, and accessory completeness under Settings → Master data. On each selected unit you can choose more than one classification, packing condition, and accessory completeness. The lists can be searched and show 10 at a time.",
      },
    ],
  },
  {
    version: "0.77.2",
    date: "2026-10-23",
    releasedAt: "2026-10-23T10:40:00+08:00",
    title: "Pull-out details",
    highlights: [
      "A pull-out shows its stock or defective condition separately from its progress.",
      "The steps are reserve, approval, the logistics list, and in transit.",
      "A transfer shows the same progress steps as a pull-out.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "A pull-out shows its stock or defective condition separately from its progress.",
      },
      {
        type: "improvement",
        description: "The steps are reserve, approval, the logistics list, and in transit.",
      },
      {
        type: "improvement",
        description:
          "While a transfer is waiting for approval, the form offers Approve and Reject for the whole request.",
      },
      {
        type: "improvement",
        description:
          "Starting a pull-out uses the same form as opening one, with each unit marked stock or defective.",
      },
      {
        type: "improvement",
        description:
          "Pull-outs and transfers open on the same kind of page. You choose the pull-out reason, and Approve and Reject look the same in the list and on the page.",
      },
      {
        type: "improvement",
        description:
          "A new transfer warns you when the releasing branch has no units free to send.",
      },
      {
        type: "improvement",
        description:
          "Transfers and unit transfers now share one page, with Unit transfers as a tab. The separate sidebar item is gone.",
      },
      {
        type: "improvement",
        description:
          "The transfer summary shows only the steps you use: waiting for approval, ready to send, in transit, accepted, and rejected.",
      },
      {
        type: "improvement",
        description: "A transfer shows the same progress steps as a pull-out.",
      },
      {
        type: "improvement",
        description:
          "The pull-out receipt note sits under the progress steps as a warning, not as a popup.",
      },
      {
        type: "improvement",
        description:
          "Transfer and pull-out line lists can be searched and paged like the other tables.",
      },
      {
        type: "improvement",
        description:
          "Opening an order from Order History shows the order on its own page, with its approval steps above the details.",
      },
    ],
  },
  {
    version: "0.77.1",
    date: "2026-10-22",
    releasedAt: "2026-10-22T16:10:00+08:00",
    title: "Transfer form",
    highlights: [
      "The transfer form shows the transfer, who created it, both branches, and each serial.",
      "Accept stays on each serial that is still on the way.",
      "Approving or releasing a transfer is one action for the whole request, shown at the bottom of the form.",
      "The transfer form matches the other screens in the app.",
      "A new transfer shows its number, and the form has a header and actions along the bottom like the other screens.",
      "Each serial on a transfer shows its number and the actions you can take, and you can add or remove several serials from a new request at once.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Opening a transfer or starting a new one uses the same form. It shows the transfer number, who created it, the releasing and receiving branches, the date, the status, and each serial.",
      },
      {
        type: "improvement",
        description:
          "Accept confirms one serial. Delete before approval cancels the request and frees the reserved units.",
      },
      {
        type: "improvement",
        description:
          "Approving or releasing a transfer is one action for the whole request, shown at the bottom of the form.",
      },
      {
        type: "improvement",
        description: "The transfer form matches the other screens in the app.",
      },
      {
        type: "improvement",
        description:
          "A new transfer shows its number, and the form has a header and actions along the bottom like the other screens.",
      },
      {
        type: "improvement",
        description:
          "Each serial on a transfer shows its number and the actions you can take, and you can add or remove several serials from a new request at once.",
      },
    ],
  },
  {
    version: "0.77.0",
    date: "2026-10-20",
    releasedAt: "2026-10-20T18:40:00+08:00",
    title: "One place for each unit",
    highlights: [
      "A unit can be in stock in one place.",
      "A sale serial must match the model on the sale.",
      "Stocking in a serial that is already at that location does not add another unit.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "A unit can be in stock in one place. Stocking it in at a different place, or while it is already at a branch or service center, is refused.",
      },
      {
        type: "fix",
        description:
          "A sale serial must match the model on the sale. When the model has a brand, the sale brand must match too. Only one person can assign a serial to a to-follow line.",
      },
      {
        type: "fix",
        description:
          "Repeating stock-in for a serial already at that location does not add another unit.",
      },
    ],
  },
  {
    version: "0.76.5",
    date: "2026-10-20",
    releasedAt: "2026-10-20T17:50:00+08:00",
    title: "Sale serial search",
    highlights: [
      "When you record a sale, you can search serials for the model you chose at the stock source you selected, including units that used to be missing from the list.",
      "Branch stock reads Branch Stock — STK, and units on the way in read Incoming to Branch — DIT.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Branch stock reads Branch Stock — STK, and units on the way in read Incoming to Branch — DIT.",
      },
      {
        type: "fix",
        description:
          "When you record a sale, you can search serials for the model you chose at the stock source you selected, including units that used to be missing from the list.",
      },
    ],
  },
  {
    version: "0.76.4",
    date: "2026-10-20",
    releasedAt: "2026-10-20T15:20:00+08:00",
    title: "Order sheets",
    highlights: [
      "Suggested orders uses the same compact table as order details, with the model name under the code.",
      "Opening order details no longer leaves the notes box highlighted.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Suggested orders uses the same compact table as order details. The model name sits under the code, quantities line up, and a total sits under the list.",
      },
      {
        type: "fix",
        description:
          "Opening order details no longer leaves the notes box highlighted.",
      },
    ],
  },
  {
    version: "0.76.3.1",
    date: "2026-10-19",
    releasedAt: "2026-10-19T17:30:00+08:00",
    audience: "internal",
    title: "Assistant switch saves",
    highlights: [
      "Saving the assistant switch for a company from Provider Console works again.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Saving the assistant switch for a company from Provider Console works again.",
      },
    ],
  },
  {
    version: "0.76.3",
    date: "2026-10-19",
    releasedAt: "2026-10-19T15:50:00+08:00",
    title: "Order sheet layout",
    highlights: [
      "Creating an order matches order details, and a line you do not want can be removed.",
      "Order analytics shows stock and sales for that order type.",
      "Stock badges use your inventory status colors, and totals sit in the page footer.",
      "The model name is easier to scan, and the sheet shows 10 lines at a time.",
      "Notes show in full.",
      "A line removed while creating an order stays off the order.",
      "A note can be typed straight through.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Creating an order matches order details, and a line you do not want can be removed.",
      },
      {
        type: "improvement",
        description:
          "Order analytics shows stock and sales for that order type, in the same layout as the order sheet.",
      },
      {
        type: "improvement",
        description:
          "The order sheet drops the Shelf column, labels each line No., and keeps that number only as wide as the digits. It shows the shelf maximum under the suggestion, and lists total lines and total quantity in the page footer. The model code stays on its own line, the model name wraps underneath, and the sheet fits without scrolling sideways.",
      },
      {
        type: "improvement",
        description: "The model name is easier to scan, and the sheet shows 10 lines at a time.",
      },
      {
        type: "improvement",
        description:
          "Stock badges on order analytics use the same colors as your inventory statuses.",
      },
      {
        type: "improvement",
        description: "Notes show in full.",
      },
      {
        type: "fix",
        description: "A note can be typed straight through without clicking the box for each letter.",
      },
      {
        type: "fix",
        description: "A line removed while creating an order stays off the order.",
      },
    ],
  },
  {
    version: "0.76.1",
    date: "2026-10-19",
    releasedAt: "2026-10-19T15:30:00+08:00",
    title: "Order sheet updates",
    highlights: [
      "The bell tells the next person when an order is submitted, approved, rejected, or cancelled.",
      "Order analytics uses the same sheet as the order, and the extra tab is gone.",
      "Auto replenish suggestions follow the released plan.",
      "Approval history reads as a timeline.",
      "CBM shows on the order sheet.",
      "Extra items are picked in a window.",
      "Approving an order saves again.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "The bell tells the next person when an order is submitted, approved, rejected, or cancelled.",
      },
      {
        type: "improvement",
        description:
          "Order analytics uses the same sheet as the order, and the extra tab is gone.",
      },
      {
        type: "improvement",
        description: "Auto replenish suggestions follow the released plan.",
      },
      {
        type: "improvement",
        description: "Approval history reads as a timeline.",
      },
      {
        type: "improvement",
        description: "CBM shows on the order sheet.",
      },
      {
        type: "improvement",
        description: "Extra items are picked in a window.",
      },
      {
        type: "fix",
        description: "Approving an order saves again.",
      },
    ],
  },
  {
    version: "0.76.0",
    date: "2026-10-19",
    releasedAt: "2026-10-19T11:40:00+08:00",
    title: "Order review sheet",
    highlights: [
      "Supply Planning can review a manual or special order on one sheet, with stock, sales, and line remarks, without opening Order Analytics.",
      "A later plan change is a separate update. It does not replace the order you are reviewing.",
      "From an order you can open edit and the branch analytics without leaving the details window.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Supply Planning can review a manual or special order on one sheet, with stock, sales, and line remarks, without opening Order Analytics.",
      },
      {
        type: "improvement",
        description:
          "A later plan change is unrelated to this review. It does not change the sheet alread y open for a manual or special order.",
      },
      {
        type: "improvement",
        description:
          "From an order you can open edit and the branch analytics without leaving the details window.",
      },
    ],
  },
  {
    version: "0.75.0",
    date: "2026-10-19",
    releasedAt: "2026-10-19T10:47:00+08:00",
    title: "Suggested Orders",
    highlights: [
      "Releasing a plan publishes suggestions for review. Planning no longer sends orders in by itself.",
      "On Manual, Special, and Auto replenish, Suggested Orders opens a review for the branch. You choose quantities and create or update a draft. Nothing is submitted until you choose Submit for review.",
      "Auto replenish suggestions come from the released plan. Manual suggestions are the shelf gap after stock and supply already on the way. Special orders are not given a made-up quantity.",
      "A later plan update does not change quantities you already edited on a draft.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "On Manual, Special, and Auto replenish, Suggested Orders opens a review for the branch. You choose quantities and create or update a draft. Nothing is submitted until you choose Submit for review.",
      },
      {
        type: "improvement",
        description:
          "Releasing a plan publishes suggestions for review. Planning no longer sends orders in by itself.",
      },
      {
        type: "improvement",
        description:
          "Auto replenish suggestions come from the released plan. Manual suggestions are the shelf gap after stock and supply already on the way. Special orders are not given a made-up quantity.",
      },
      {
        type: "improvement",
        description:
          "A later plan update does not change quantities you already edited on a draft.",
      },
    ],
  },
  {
    version: "0.74.5",
    date: "2026-10-19",
    releasedAt: "2026-10-19T10:33:00+08:00",
    audience: "internal",
    title: "Turn the assistant on from Provider Console",
    highlights: [
      "Company Settings no longer shows the assistant on/off switch.",
      "A provider turns the assistant on for a company from Provider Console, then Tenants, then the company, then Assistant.",
      "The assistant stays off until a provider turns it on.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Company Settings no longer shows the assistant on/off switch. A provider turns the assistant on for a company from Provider Console, then Tenants, then the company, then Assistant. Ordinary company users still cannot see that switch. The assistant stays off until a provider turns it on.",
      },
    ],
  },
  {
    version: "0.74.4",
    date: "2026-10-16",
    releasedAt: "2026-10-16T19:50:00+08:00",
    title: "Easier Branch Inventory lists",
    highlights: [
      "Branch Inventory groups are easier to scan.",
      "Serial lists no longer repeat the branch and model already shown above them.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Branch Inventory groups are easier to scan, and serial lists no longer repeat the branch and model already shown above them.",
      },
    ],
  },
  {
    version: "0.74.3",
    date: "2026-10-16",
    releasedAt: "2026-10-16T19:15:00+08:00",
    title: "Finden icon in the browser",
    highlights: [
      "The browser tab, bookmarks, and phone home screen show the Finden icon.",
      "Product lists and the dashboard open faster when several people use them at the same time.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "The browser tab, bookmarks, and phone home screen show the Finden icon.",
      },
      {
        type: "fix",
        description:
          "Product lists and the dashboard open faster. When several people open them at the same time, they share one load instead of each person waiting on their own.",
      },
    ],
  },
  {
    version: "0.74.2",
    date: "2026-10-16",
    releasedAt: "2026-10-16T17:40:00+08:00",
    title: "Document number on a serial log",
    highlights: [
      "A delivery, return, replacement, defect, or status update keeps its document number on the serial log.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Serial number logs keep the document reference on a delivery, return, replacement, defect, status update, and similar movements. The reference is the document number, with the full details underneath. A status update no longer shows the branch code as the reference. A transfer, sale, pull-out, or count is not listed twice.",
      },
    ],
  },
  {
    version: "0.74.1",
    date: "2026-10-16",
    releasedAt: "2026-10-16T17:25:00+08:00",
    title: "Branch and model amount on sales",
    highlights: [
      "The sales list shows the branch and the alternate branch.",
      "The monthly sale amount, and the top-branch ranking that uses it, uses the model amount.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "The sales list shows the branch and the alternate branch. If no alternate was set, the alternate column repeats the sold branch.",
      },
      {
        type: "fix",
        description:
          "The sales dashboard sale amount for the month, and the top-branch ranking that uses that amount, uses the model amount. A line with no model amount still uses its sale amount.",
      },
    ],
  },
  {
    version: "0.74.0",
    date: "2026-10-16",
    releasedAt: "2026-10-16T17:15:00+08:00",
    title: "Upload by the branch name",
    highlights: [
      "Planogram, branch quota, and Planning & Forecast uploads match the branch name.",
      "A planogram upload includes Shelf max.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Planogram, branch quota, and Planning & Forecast uploads match the branch name instead of the branch code. A name that matches more than one branch is rejected. Downloaded templates use the branch name. A file that still uses the branch code will not import.",
      },
      {
        type: "improvement",
        description:
          "A planogram upload includes Shelf max, a whole number of at least 1, and saves it on new and existing rows.",
      },
    ],
  },
  {
    version: "0.73.0",
    date: "2026-10-16",
    releasedAt: "2026-10-16T17:00:00+08:00",
    title: "Physical count on the count days",
    highlights: [
      "A Product Specialist can upload a physical count only on the count days.",
      "Inventory Report detail shows the same remarks as the count sheet.",
      "A serial that is not in the catalog still appears on the count and variance sheets.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "A Product Specialist can upload a physical count only on the 14th, 15th, and 16th, the last three days of the month, and the 1st of the next month. That 1st closes the previous month. There is no half-month upload limit. Any other day blocks the upload, including a request that was already approved. Team Leader uploads stay as they are.",
      },
      {
        type: "improvement",
        description:
          "Inventory Report detail has a remarks column after aging. It uses the same wording as the count sheet: IN FILE AND IN STK, IN FILE NOT IN STK, and STK NOT IN FILE. The remark is blank when that serial has no completed count. Older remarks show as those same phrases.",
      },
      {
        type: "fix",
        description:
          "A serial that was not in the catalog still shows on the filled count sheet and the variance sheet, with a blank model and the remark IN FILE NOT IN STK. No new serial is added to the catalog.",
      },
    ],
  },
  {
    version: "0.72.2",
    date: "2026-10-16",
    releasedAt: "2026-10-16T16:50:00+08:00",
    title: "Current statuses on a branch row",
    highlights: [
      "A branch or model row shows only the statuses that currently have units.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "On Branch Inventory, a branch or model row shows only the statuses that currently have units, such as stock or defective, plus the total. Statuses with nothing on that row stay off the row. The summary cards at the top still show every status.",
      },
    ],
  },
  {
    version: "0.72.1",
    date: "2026-10-16",
    releasedAt: "2026-10-16T16:30:00+08:00",
    title: "See where a unit's story starts",
    highlights: [
      "A serial's lifecycle timeline reads from the first event down to where the unit is now, with earlier steps faded.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "On a serial's lifecycle timeline, the oldest event is at the top and marked Start. The latest event is at the bottom and marked Current, in color. Earlier steps are gray so you can see where the unit is today.",
      },
    ],
  },
  {
    version: "0.72.0",
    date: "2026-10-16",
    releasedAt: "2026-10-16T15:45:00+08:00",
    title: "Send a transfer and a pull-out",
    highlights: [
      "Request a transfer, approve it, send it, and receive the units that arrived.",
      "Request a pull-out through to in transit. Receiving those units at the warehouse is not in this update.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "You can request a transfer between branches, approve it, send the units, and receive only the serials that arrived. The rest stay in transit until they do. A defective unit stays defective when it is received.",
      },
      {
        type: "feature",
        description:
          "You can request a pull-out, approve it, save the logistics list, and send it. The units stay in transit at the branch. Warehouse receipt is not in this update.",
      },
    ],
  },
  {
    version: "0.71.2",
    date: "2026-10-16",
    releasedAt: "2026-10-16T14:35:00+08:00",
    audience: "internal",
    title: "Ask the assistant on this server",
    highlights: [
      "You can ask the assistant again on this server without extra setup.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Questions go through again on a single server. The same request limits still apply.",
      },
    ],
  },
  {
    version: "0.71.1",
    date: "2026-10-16",
    releasedAt: "2026-10-16T14:25:00+08:00",
    audience: "internal",
    title: "Clearer assistant messages",
    highlights: [
      "If the assistant cannot take a question, you see a short sentence instead of a code error.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "A failed question shows a short sentence, including when the assistant is turned off or cannot take questions right now.",
      },
    ],
  },
  {
    version: "0.71.0",
    date: "2026-10-16",
    releasedAt: "2026-10-16T14:00:00+08:00",
    audience: "internal",
    title: "Turn the assistant on for your company",
    highlights: [
      "The assistant stays off until it is turned on for the company.",
      "A replenishment order is created only after you press Confirm order.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "The assistant stays off until it is turned on for the company. Company settings does not show that switch.",
      },
      {
        type: "improvement",
        description:
          "The assistant keeps to the stores and records you can already open, and an order is created only after you confirm that same proposal.",
      },
      {
        type: "fix",
        description: "The assistant no longer runs when it has not been turned on.",
      },
    ],
  },
  {
    version: "0.70.5",
    date: "2026-10-16",
    releasedAt: "2026-10-16T11:00:00+08:00",
    title: "Dispatch a serial already at the branch",
    highlights: [
      "A warehouse serial that is already listed at the destination branch can be dispatched.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Dispatch no longer stops when that serial is already on the branch. If it is at a different branch, sold, or defective, the message names the serial and where it is.",
      },
    ],
  },
  {
    version: "0.70.4",
    date: "2026-10-16",
    releasedAt: "2026-10-16T10:45:00+08:00",
    title: "Edit an area of responsibility",
    highlights: [
      "Change someone’s branch assignments without removing them first.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "On Areas of responsibility, use Edit to update a person’s branches and other locations. Assignments you keep stay in place.",
      },
    ],
  },
  {
    version: "0.70.3",
    date: "2026-10-16",
    releasedAt: "2026-10-16T10:30:00+08:00",
    title: "Order lists open again",
    highlights: ["Manual, special, and auto replenish order lists open again."],
    changes: [
      {
        type: "fix",
        description:
          "Those order lists open again after prices were updated.",
      },
    ],
  },
  {
    version: "0.70.2",
    date: "2026-10-16",
    releasedAt: "2026-10-16T09:45:00+08:00",
    title: "Stock serials into a warehouse location",
    highlights: [
      "Stock serials into a warehouse location so a delivery can be dispatched.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "On a warehouse location, choose a model and enter serial numbers. Those serials show on warehouse stock and can be dispatched when that warehouse is the branch’s primary warehouse.",
      },
    ],
  },

  {
    version: "0.70.1",
    date: "2026-10-16",
    releasedAt: "2026-10-16T09:15:00+08:00",
    title: "Branch orders use the current price",
    highlights: [
      "Branch order amounts follow the price that is current in master data.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Creating or editing a branch order, and the order history total, use the current master-data price instead of a blank model price.",
      },
    ],
  },

  {
    version: "0.70.0",
    date: "2026-10-16",
    releasedAt: "2026-10-16T08:55:00+08:00",
    audience: "internal",
    title: "Pixelcare AI: workflow automations",
    highlights: [
      "When you already typed a sales order number, the assistant looks that order up.",
      "Automations can send a daily briefing, review replenishment, and remind you about work still waiting.",
      "Replenishment creates an auto replenish order only after you confirm. It starts as Pending TL and is not sent to SAP.",
      "Scheduled automations run on the server only when the scheduler is running.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Automations cover a daily briefing, a replenishment review, and reminders for work still waiting.",
      },
      {
        type: "feature",
        description:
          "Confirming a replenishment review creates an auto replenish order that starts as Pending TL. It is not sent to SAP.",
      },
      {
        type: "improvement",
        description:
          "When your message already includes a sales order number, the assistant looks that order up.",
      },
      {
        type: "improvement",
        description:
          "Scheduled automations run on the server only when the scheduler is running.",
      },
    ],
  },

  {
    version: "0.69.2",
    date: "2026-10-16",
    releasedAt: "2026-10-16T08:05:00+08:00",
    audience: "internal",
    title: "Pixelcare AI: home chat opens correctly",
    highlights: [
      "Typing or tapping a suggestion on the home screen opens that conversation with your message and the reply streaming right away.",
      "Empty chats use the same centered starter layout as home — same greeting, pill message box, and quick-task chips.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "New and empty chats share the same home-style starter screen instead of a sparse blank thread.",
      },
      {
        type: "fix",
        description:
          "Starting a chat from the home screen (typed message or quick-task chip) now lands you in that conversation with the first reply underway.",
      },
      {
        type: "fix",
        description:
          "The first message from home still sends once the conversation opens, instead of stalling on a blank chat.",
      },
    ],
  },

  {
    version: "0.69.1",
    date: "2026-10-16",
    releasedAt: "2026-10-16T02:35:00+08:00",
    audience: "internal",
    title: "Pixelcare AI: faster guided starts",
    highlights: [
      "Tapping a guided task opens the chat and starts the reply right away.",
      "Empty chats show the same quick-task chips so you can jump in without typing.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Empty conversations show guided-task suggestions and clearer starter copy.",
      },
      {
        type: "improvement",
        description:
          "Keyboard send hints sit under the message box instead of inside it.",
      },
      {
        type: "fix",
        description:
          "Guided-task chips from home reliably start the first assistant reply instead of leaving a blank chat.",
      },
    ],
  },

  {
    version: "0.69.0",
    date: "2026-10-16",
    releasedAt: "2026-10-16T02:20:00+08:00",
    audience: "internal",
    title: "Pixelcare AI: chat-first home",
    highlights: [
      "Open Pixelcare AI and start typing right away — no separate launch screen.",
      "Guided tasks appear as quick suggestion chips under the chat box.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Pixelcare AI opens straight into a chat-ready home with a greeting and message box.",
      },
      {
        type: "improvement",
        description:
          "Guided tasks are compact suggestion chips near the input instead of large cards.",
      },
    ],
  },

  {
    version: "0.68.1",
    date: "2026-10-16",
    releasedAt: "2026-10-16T02:10:00+08:00",
    audience: "internal",
    title: "Pixelcare AI available by default",
    highlights: [
      "Pixelcare AI opens for signed-in users without a separate on/off switch.",
      "Optional allowlist still limits who can use it when you need a temporary lockdown.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Pixelcare AI is available by default for signed-in users — no separate enable flag required.",
      },
      {
        type: "fix",
        description:
          "Staging no longer shows a missing page for Pixelcare AI when the old enable flag was unset.",
      },
    ],
  },

  {
    version: "0.68.0",
    date: "2026-10-16",
    releasedAt: "2026-10-16T01:45:00+08:00",
    audience: "internal",
    title: "Pixelcare AI: workflows & ops status",
    highlights: [
      "Ask how P-Count, Monthly SIR, SAP, deliveries, and other major modules work — clear steps without inventing process details.",
      "Check open P-Count sessions, Monthly SIR requests, Operations inbox items, and delivery status for stores you can access.",
      "Admins with SAP access can see connection state (never credentials); guided tasks cover P-Count and Monthly SIR.",
      "Replies stay on the workflow and numbers — no more \"from docs\" vs \"live\" side comments.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Pixelcare AI explains major ISMS workflows (including P-Count, Monthly SIR, and SAP) with verified steps — not invented process details.",
      },
      {
        type: "feature",
        description:
          "Read-only status for P-Count, Monthly SIR, Operations inbox, and delivery lookup matches your store access; SAP connection overview is admin-only.",
      },
      {
        type: "improvement",
        description:
          "Guided home adds Check P-Count status and Check Monthly SIR; answers still cannot write, sync, or invent SAP internals.",
      },
      {
        type: "improvement",
        description:
          "Answers explain ISMS workflows and data naturally — without saying whether something came from Help or live tools.",
      },
    ],
  },

  {
    version: "0.67.1",
    date: "2026-10-16",
    releasedAt: "2026-10-16T01:15:00+08:00",
    audience: "internal",
    title: "Deploy build: local file storage path fix",
    highlights: [
      "Production builds no longer fail when preparing on-server file storage.",
      "Staging and Docker keep using the mounted uploads folder as before.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Production builds no longer fail when preparing on-server file storage.",
      },
      {
        type: "improvement",
        description:
          "Staging and Docker keep using the mounted uploads folder as before.",
      },
    ],
  },

  {
    version: "0.67.0",
    date: "2026-10-16",
    releasedAt: "2026-10-16T00:56:00+08:00",
    title: "Planogram: add several models at once",
    highlights: [
      "Add several models to a branch planogram in one step, each with its own Shelf max.",
      "Adding models to the allow-list opens a popup instead of an inline dropdown.",
      "Suggested order qty still means Shelf max minus on-hand stock — not Planning Drop 1.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Add several models to a branch planogram at once, each with its own Shelf max.",
      },
      {
        type: "improvement",
        description:
          "Adding models to the allow-list opens a popup instead of an inline dropdown.",
      },
      {
        type: "improvement",
        description:
          "Suggested order qty stays Shelf max minus on-hand (STK), separate from Planning Drop 1.",
      },
    ],
  },

  {
    version: "0.66.0",
    date: "2026-10-16",
    releasedAt: "2026-10-16T00:45:00+08:00",
    audience: "internal",
    title: "Pixelcare AI: planning, quotas & ops answers",
    highlights: [
      "Ask about planning runs, coverage, allocation gaps, and draft suggested orders — Pixelcare AI reads the same ISMS data you can see.",
      "Dashboard snapshot, branch quotas (your stores), planogram Shelf max alerts, live return lookup, and logistics counts are available when you have access.",
      "A new guided task helps review planning & forecast without inventing formulas.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Pixelcare AI can read planning runs, coverage, allocation gaps, draft suggested orders, dashboard numbers, branch quotas, planogram alerts, return status, and logistics KPIs — matching your permissions.",
      },
      {
        type: "feature",
        description:
          "Guided home includes “Review planning & forecast” so the assistant starts with the right tools.",
      },
      {
        type: "improvement",
        description:
          "Answers explain planning linkage from live ISMS reads and keep Shelf max wording; the assistant still cannot run allocation or place orders.",
      },
    ],
  },

  {
    version: "0.65.4",
    date: "2026-10-16",
    releasedAt: "2026-10-16T00:40:00+08:00",
    audience: "internal",
    title: "Pixelcare AI: softer sparkle on the corner button",
    highlights: [
      "The teal sparkle button gently glows and twinkles so it’s easier to notice without feeling flashy.",
      "Motion stays calm if your system prefers reduced motion.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "The corner AI sparkle button uses a soft teal pulse and occasional icon twinkle, with a light hover scale.",
      },
      {
        type: "improvement",
        description:
          "Sparkle motion turns off or simplifies when reduced motion is preferred.",
      },
    ],
  },

  {
    version: "0.65.3",
    date: "2026-10-16",
    releasedAt: "2026-10-16T00:30:00+08:00",
    audience: "internal",
    title: "Pixelcare AI: guided chats start talking & scroll follows replies",
    highlights: [
      "Tap a guided task and the assistant starts the conversation for you — no empty thread to type into first.",
      "Chat follows the latest reply while it’s writing; if you scroll up, a Scroll to latest button brings you back.",
      "Pin and delete stay out of the way until you hover or focus a chat in history.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Guided tasks open a chat and send the starter question right away so the assistant begins answering immediately.",
      },
      {
        type: "improvement",
        description:
          "Pin and delete on chat history only appear when you hover, focus, or select a row — cleaner on desktop, still easy on touch.",
      },
      {
        type: "fix",
        description:
          "The message list scrolls with new replies and drafting status again, and stays put if you’re reading earlier messages.",
      },
    ],
  },

  {
    version: "0.65.2",
    date: "2026-10-16",
    releasedAt: "2026-10-16T00:25:00+08:00",
    audience: "internal",
    title: "Pixelcare AI: pin, safer delete & Shelf max",
    highlights: [
      "Pin important Pixelcare AI chats so they stay at the top of your history.",
      "Deleting a chat asks for confirmation first, so an accidental click won’t clear it.",
      "Shelf gaps and SUG answers now say Shelf max — the same wording as Planogram.",
      "Conversation list and answer tables have a bit more breathing room.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Pin or unpin any Pixelcare AI conversation so your favorites stay at the top of the sidebar.",
      },
      {
        type: "improvement",
        description:
          "Chat history rows and tables in answers have clearer spacing, so titles and actions are easier to tap.",
      },
      {
        type: "improvement",
        description:
          "Pixelcare AI shelf-gap answers, order hints, and the daily stock report use Shelf max (SUG = Shelf max − on-hand), matching Planogram.",
      },
      {
        type: "fix",
        description:
          "Trash on a conversation now asks “Delete this conversation?” before removing it from your history.",
      },
    ],
  },

  {
    version: "0.65.1",
    date: "2026-10-16",
    releasedAt: "2026-10-16T00:10:00+08:00",
    audience: "internal",
    title: "Pixelcare AI chat polish",
    highlights: [
      "Stock, shelf gaps, and similar lists in Pixelcare AI show as clear tables instead of hard-to-read spaced columns.",
      "Only the teal sparkle button appears in the corner — the extra Ask AI label behind it is gone.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Pixelcare AI answers for stock, shelf gaps, orders, and your branches use readable tables (and scroll on small screens), so Quick Recap and row lists are easier to scan.",
      },
      {
        type: "fix",
        description:
          "Inventory, Orders, Returns, and Planogram no longer show a second Ask AI button under the teal sparkle. Use the sparkle to open Pixelcare AI.",
      },
    ],
  },

  {
    version: "0.65.0",
    date: "2026-10-15",
    releasedAt: "2026-10-15T23:59:00+08:00",
    audience: "internal",
    title: "Pixelcare AI assistant",
    highlights: [
      "Pixelcare AI helps check stock, shelf gaps, orders, and returns with read-only answers when the feature is turned on.",
      "Any signed-in teammate can open it — no invite list required for normal use.",
      "Ask AI opens beside Inventory, Orders, Returns, and Planogram; the sparkle button goes to the Pixelcare AI workspace when enabled.",
      "Opens inside the normal ISMS menu by default, with an optional fullscreen mode, a clear Back to ISMS exit, and a chat layout that keeps the composer in place while messages scroll.",
      "With a Context branch set, stock and shelf-gap answers use that store; you can also ask which stores you can access, and a short reminder above the message box notes that answers can be wrong.",
      "Store access in Pixelcare AI matches Stock Units for admins, and if you ask to place an order the assistant points you to Orders → Analytics or Create order instead of claiming it can submit one.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Pixelcare AI is available as an internal assistant with guided tasks and saved chats for stock, shelf gaps, orders, and returns.",
      },
      {
        type: "feature",
        description:
          "On Inventory, Orders, Returns, and Planogram, you can open Ask AI with the current page context already filled in.",
      },
      {
        type: "feature",
        description:
          "Pixelcare AI opens with the normal ISMS sidebar. Use Fullscreen when you want a distraction-free workspace; your choice is remembered on this device.",
      },
      {
        type: "improvement",
        description:
          "When Pixelcare AI is enabled, every signed-in user can use it. An optional allowlist is only for temporary lockdowns.",
      },
      {
        type: "improvement",
        description:
          "Shelf-gap answers use the same suggested quantity formula as Order Analytics, so the assistant does not invent its own math.",
      },
      {
        type: "improvement",
        description:
          "When Pixelcare AI is on, the sparkle button opens the full assistant workspace instead of the small help chat.",
      },
      {
        type: "improvement",
        description:
          "Back to ISMS sits once in the assistant header so you can return to the portal without duplicate exit buttons.",
      },
      {
        type: "improvement",
        description:
          "In chat, the conversation list, title bar, and message box stay put while only the messages scroll — similar to a familiar chat app.",
      },
      {
        type: "improvement",
        description:
          "The chat playground no longer pushes you into Stock units, Order Analytics, or Returns with a launcher bar above the message box — you stay in the conversation.",
      },
      {
        type: "improvement",
        description:
          "Branch context uses the store name (and SAP code) instead of a long internal id, including in assistant replies about the active branch.",
      },
      {
        type: "improvement",
        description:
          "When the assistant finds an order or stock for a specific store, the Context branch updates to that store for the next questions.",
      },
      {
        type: "improvement",
        description:
          "You can ask which stores you can access, and the assistant lists them from your allowed branches instead of sending you to a made-up settings menu.",
      },
      {
        type: "improvement",
        description:
          "People who can browse all stores in Stock Units see the same stores in Pixelcare AI — no false “outside your area” block for admins.",
      },
      {
        type: "improvement",
        description:
          "If you ask Pixelcare AI to place a live order, it points you to Orders → Order Analytics (Proceed to order) or Create order, and reminds you it cannot submit orders itself.",
      },
      {
        type: "improvement",
        description:
          "A short note above the message box reminds you that Pixelcare AI cannot place orders and that important info should be checked.",
      },
      {
        type: "fix",
        description:
          "With a Context branch selected, stock and shelf-gap questions use that store right away — you do not need to retype the SAP code.",
      },
      {
        type: "fix",
        description:
          "Store lookups accept the correct SAP code (and close mistypes within your allowed branches) instead of failing as if the store were outside your area.",
      },
      {
        type: "fix",
        description:
          "When a store code is mistyped or missing from your list, the message says it was not found among your stores — separate from having no stores assigned at all.",
      },
      {
        type: "fix",
        description:
          "Leaving Pixelcare AI for the dashboard keeps the main ISMS sidebar visible right away — no hard refresh needed.",
      },
      {
        type: "fix",
        description:
          "If an optional allowlist blocks your account, you see a clear access message instead of a blank missing page.",
      },
      {
        type: "fix",
        description:
          "After you sign in, the sparkle button opens the Pixelcare AI workspace instead of a missing page.",
      },
      {
        type: "fix",
        description:
          "The Context bar no longer shows the same branch twice (dropdown plus duplicate chip).",
      },
    ],
  },

  {
    version: "0.64.0",
    date: "2026-10-15",
    releasedAt: "2026-10-15T22:15:00+08:00",
    title: "Inventory Report Excel download",
    highlights: [
      "Inventory Report downloads as an Excel file with separate Summary and Detail tabs and colored headers.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Reports → Inventory Report exports Excel with a Summary tab of quantities by branch, SKU, and status, and a Detail tab of serial rows—headers stay visible and are color-coded so each sheet is easy to scan.",
      },
    ],
  },
  {
    version: "0.63.0",
    date: "2026-10-15",
    releasedAt: "2026-10-15T21:55:00+08:00",
    title: "SAP order handoff and clearer Special create",
    highlights: [
      "Approved orders prepare a cleaner handoff toward SAP Inventory Transfer Request and Sales Order documents, including returns when a delivery is only partly accepted.",
      "Role templates and Help make it clearer that Team Leaders create Special orders, while Product Specialists focus on Manual.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "After Supply Planning approves an order, ISMS queues the SAP Inventory Transfer Request and Sales Order steps more cleanly, opens the local delivery for logistics, and can queue a warehouse Inventory Transfer when units are returned from a partial delivery.",
      },
      {
        type: "improvement",
        description:
          "New Manager and Branch staff role templates match Special vs Manual ownership, and Help explains how to grant Special create on Team Leader roles if it is missing.",
      },
    ],
  },
  {
    version: "0.62.0",
    date: "2026-10-15",
    releasedAt: "2026-10-15T23:00:00+08:00",
    title: "Super Admin bulk cancel on Orders",
    highlights: [
      "Super Admin can cancel several selected orders at once from Manual, Special, or Auto replenish lists.",
      "Drafts are discarded; pending orders become Cancelled in Order History. Approved or delivery-linked rows are skipped.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "On Orders, Super Admin sees Cancel selected when rows are checked — confirm to discard drafts or cancel pending requests in bulk.",
      },
      {
        type: "improvement",
        description:
          "After bulk cancel, a summary toast shows how many were discarded or cancelled and why any rows were skipped.",
      },
    ],
  },
  {
    version: "0.61.1",
    date: "2026-10-15",
    releasedAt: "2026-10-15T22:30:00+08:00",
    title: "Clearer Shelf max and SUG on orders",
    highlights: [
      "Planogram now shows Shelf max on each model so you can see and edit the branch stock ceiling.",
      "On Create order, SUG explains it is shelf gap — not Planning forecast — and Shelf full appears when Manual cannot order more.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Add model and the planogram table use Shelf max with a short note that suggested order qty is Shelf max minus on-hand.",
      },
      {
        type: "improvement",
        description:
          "Create order keeps SUG, adds a hover/accessibility hint for shelf gap, and shows Shelf full under a locked Manual quantity.",
      },
    ],
  },
  {
    version: "0.61.0",
    date: "2026-10-15",
    releasedAt: "2026-10-15T22:00:00+08:00",
    title: "Discard unsubmitted Auto replenish drafts",
    highlights: [
      "You can remove a draft auto-replenish order from the list before it goes to Team Leader review.",
      "Submitted and approved orders still follow the usual Review, reject, and cancel paths — nothing changes there.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "On Auto replenish Orders, Delete lets you discard an unsubmitted draft (for example from Suggested orders) after you confirm.",
      },
      {
        type: "improvement",
        description:
          "Submit for review and Delete cannot both succeed on the same draft, so you will not accidentally leave a half-submitted order behind.",
      },
    ],
  },
  {
    version: "0.60.1",
    date: "2026-10-15",
    releasedAt: "2026-10-15T21:30:00+08:00",
    title: "Clearer Special stock, CBM import, and Inventory Report",
    highlights: [
      "When you add an extra model on a Special order, stock on hand matches the branch — not a blank zero.",
      "Models import can include CBM so Manual and Special order volume totals stay accurate.",
      "Inventory Report can filter by SKU, status, and branch, and the CSV starts with a short quantity summary.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "On Special create, additional lines show real branch stock so Inventory amount and STK match what you see for planogram models.",
      },
      {
        type: "improvement",
        description:
          "Models import accepts an optional CBM column so order Total CBM can use the cubic meter you set on each SKU.",
      },
      {
        type: "improvement",
        description:
          "Inventory Report lets you narrow by SKU, status (STK by default), and branch; the download includes a SUMMARY count block before the serial DETAIL rows.",
      },
      {
        type: "fix",
        description:
          "If a model has no SRP, adding it on Create order warns that the line amount stays ₱0 until the price is set in master data.",
      },
    ],
  },
  {
    version: "0.60.0",
    date: "2026-10-15",
    releasedAt: "2026-10-15T21:20:00+08:00",
    title: "Manual orders go straight to Supply Planning",
    highlights: [
      "Manual orders now go to Supply Planning right away after you submit — no Team Leader approval step in between.",
      "Team Leaders can still open and edit a Manual order while it is waiting for Supply Planning.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Submitting a Manual order sends it to Pending SP immediately so Supply Planning can approve or cancel.",
      },
      {
        type: "improvement",
        description:
          "Product Specialists and Team Leaders can still edit Manual order lines while Supply Planning reviews; the Review button stays with Supply Planning.",
      },
      {
        type: "fix",
        description:
          "Manual requests that were still waiting on Team Leader now show as Pending SP so they match the new path.",
      },
    ],
  },
  {
    version: "0.59.5",
    date: "2026-10-15",
    releasedAt: "2026-10-15T21:15:00+08:00",
    title: "Process Return action matches document type",
    highlights: [
      "On Process Return, Return shows only for Return document types, and Replacement only for Replacement types.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Process Return no longer shows both Return and Replacement at once — the button matches the Document Type you pick (for example BRANCH RETURN vs BRANCH REPLACEMENT).",
      },
    ],
  },
  {
    version: "0.59.4",
    date: "2026-10-15",
    releasedAt: "2026-10-15T22:50:00+08:00",
    title: "Monthly SIR free slots on Start",
    highlights: [
      "Starting a free Upload P-COUNT on Monthly SIR uses one free slot right away—you do not need to finish the Excel upload first.",
      "When that free slot is used, further uploads for the same branch and period go through Request to upload for approval.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "On Monthly SIR, a free Team Leader or Product Specialist Upload P-COUNT uses a free slot as soon as you start, so remaining slots update immediately.",
      },
      {
        type: "improvement",
        description:
          "Extra uploads still use Request to upload and approval; they do not take another free slot.",
      },
    ],
  },
  {
    version: "0.59.3",
    date: "2026-10-15",
    releasedAt: "2026-10-15T22:45:00+08:00",
    title: "Clearer Monthly SIR free slots",
    highlights: [
      "On Monthly SIR, see how many free P-COUNT uploads you have left at a glance—next to the button and in a simple Slots summary when you start.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Monthly SIR shows a short free-slot badge by Upload / Request, and a Slots card in the start dialog with remaining today, your period rules, and when an extra upload needs approval.",
      },
    ],
  },
  {
    version: "0.59.2",
    date: "2026-10-15",
    releasedAt: "2026-10-15T22:30:00+08:00",
    title: "Supply Planning history filter automatic",
    highlights: [
      "New Supply Planning runs always leave out dealers with no sales in your Date from–Date to range — no checkbox to turn on.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "On Supply Planning → New run → Scope, dealers with no sales history are skipped automatically; you still see how many were left out after generate.",
      },
    ],
  },
  {
    version: "0.59.1",
    date: "2026-10-15",
    releasedAt: "2026-10-15T21:35:00+08:00",
    title: "Supply Planning grid alignment",
    highlights: [
      "Display units and forecast quantity boxes on a Supply Planning run line up with their column headers and totals.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "On Supply Planning run documents, DU and FC qty inputs sit under their headers and align with neighboring values and the totals row.",
      },
    ],
  },
  {
    version: "0.59.0",
    date: "2026-10-15",
    releasedAt: "2026-10-15T21:20:00+08:00",
    title: "Supply Planning skips empty history",
    highlights: [
      "New run can leave out dealers with no sales in your Date from–Date to range so the plan list stays focused.",
      "The option is on by default; turn it off when you still need new or forecast-only dealers in the run.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "On Supply Planning → New run → Scope, Exclude dealers with no sales history (on by default) drops those dealers from the generated plan and tells you how many were left out.",
      },
      {
        type: "improvement",
        description:
          "Uncheck the option when you are planning new dealers or relying on forecast only without past sales in the history window.",
      },
      {
        type: "improvement",
        description:
          "On Confirm data sources, a short placeholder shows while history, planogram, forecast, and on-hand counts load.",
      },
      {
        type: "fix",
        description:
          "After you go Back and change branches, period, or history dates, Confirm data sources reloads so the counts match your latest choices.",
      },
    ],
  },
  {
    version: "0.58.0",
    date: "2026-10-15",
    releasedAt: "2026-10-15T20:45:00+08:00",
    title: "Inventory Report CSV",
    highlights: [
      "Download an Inventory Report spreadsheet from Reports with dealer and branch details plus serial, status, DR#, and aging columns.",
      "Choose a from/to date range; results stay limited to the branches you can see.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Reports → Inventory Report lets you download a CSV of branch stock with dealer classification and delivery validation columns (serial, status, DR#, aging).",
      },
      {
        type: "improvement",
        description:
          "Optional from/to dates narrow the export; your assigned branches stay in scope so you only see what you should.",
      },
    ],
  },
  {
    version: "0.57.0",
    date: "2026-10-15",
    releasedAt: "2026-10-15T20:40:00+08:00",
    title: "P-Count upload allowances",
    highlights: [
      "Team Leaders get one free P-COUNT upload per branch each month; Product Specialists get two (first half and second half of the month).",
      "When a free slot is available, Upload P-COUNT starts right away; when slots are used up, Request to upload still needs approval.",
      "Monthly SIR shows how many free uploads you have left for the branch you pick.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "On Monthly SIR, Team Leaders can upload one free P-COUNT per branch per month, and Product Specialists two (days 1–15 and 16–end), without waiting for approval first.",
      },
      {
        type: "improvement",
        description:
          "When free uploads are used up—or the Product Specialist half-month window is not open yet—the button switches to Request to upload P-COUNT so extras still go through review.",
      },
      {
        type: "improvement",
        description:
          "The page shows remaining free uploads for the selected branch so you know whether you can upload now or need to request.",
      },
    ],
  },
  {
    version: "0.56.0",
    date: "2026-10-15",
    releasedAt: "2026-10-15T20:35:00+08:00",
    title: "Branch Quota Import",
    highlights: [
      "Import branch quotas from Excel on Branch Quotas—download a template, preview changes, then apply.",
      "Matching branch, brand, and month rows update or create; unchanged rows are skipped and problem rows are flagged before import.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Settings → Branch Quotas has Import: download a spreadsheet template of your current quotas, preview creates and updates, then apply in one go.",
      },
      {
        type: "improvement",
        description:
          "Import matches existing quotas by branch, brand, and month—updates or creates as needed, skips rows that already match, and lists spreadsheet problems before you apply.",
      },
    ],
  },
  {
    version: "0.55.7",
    date: "2026-10-15",
    releasedAt: "2026-10-15T20:20:00+08:00",
    title: "Supply Planning branch list spacing",
    highlights: [
      "On Supply Planning run details with many branches, the branch tags wrap into full rows and the planning table sits fully below them.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "On Supply Planning run details with many branches, the branch tags wrap into full rows and the planning table sits fully below them.",
      },
    ],
  },
  {
    version: "0.55.6",
    date: "2026-10-15",
    releasedAt: "2026-10-15T20:15:00+08:00",
    title: "Supply Planning layout and document numbers",
    highlights: [
      "When a Supply Planning run has many branches, the branch list wraps cleanly and no longer covers the planning table.",
      "New Supply Planning runs are numbered with SP again (for example SP-202612-007).",
    ],
    changes: [
      {
        type: "fix",
        description:
          "When a Supply Planning run has many branches, the branch list wraps cleanly and no longer covers the planning table.",
      },
      {
        type: "fix",
        description:
          "New Supply Planning runs use the SP document number prefix again instead of DP.",
      },
    ],
  },
  {
    version: "0.55.5",
    date: "2026-10-15",
    releasedAt: "2026-10-15T16:55:00+08:00",
    title: "Supply Planning new runs after deletes",
    highlights: [
      "Creating a new Supply Planning run no longer fails after deleting earlier runs or when document numbers would have duplicated.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Creating a new Supply Planning run no longer fails after deleting earlier runs or when a document number was already taken.",
      },
    ],
  },
  {
    version: "0.55.4",
    date: "2026-10-15",
    releasedAt: "2026-10-15T16:45:00+08:00",
    title: "Bulk delete draft Supply Planning runs",
    highlights: [
      "Select several draft Supply Planning runs and delete them together from the list.",
      "Released runs stay protected and cannot be selected for delete.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Select and delete multiple draft Supply Planning runs at once from the list after confirming.",
      },
      {
        type: "improvement",
        description:
          "Select all only includes deletable draft runs on the current page; Released runs stay unchecked.",
      },
    ],
  },
  {
    version: "0.55.3",
    date: "2026-10-15",
    releasedAt: "2026-10-15T16:30:00+08:00",
    title: "Planogram tabs restored",
    highlights: [
      "Planogram again shows Allowed models and Planogram as separate tabs.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Planogram again shows Allowed models and Planogram as separate tabs — add models to Allowed models first, then to the branch plan.",
      },
    ],
  },
  {
    version: "0.55.2",
    date: "2026-10-15",
    releasedAt: "2026-10-15T16:15:00+08:00",
    title: "Delete draft Supply Planning runs",
    highlights: [
      "You can delete draft Supply Planning runs (Generated or Recalculated) from the list after confirming.",
      "Released runs stay protected and cannot be deleted.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Delete draft Supply Planning runs from the runs list — confirm first; Generated and Recalculated runs can be removed.",
      },
      {
        type: "improvement",
        description: "Released Supply Planning runs stay protected so live plans are not removed by mistake.",
      },
    ],
  },
  {
    version: "0.55.1",
    date: "2026-10-15",
    releasedAt: "2026-10-15T16:00:00+08:00",
    title: "Clearer P-Count variance labels",
    highlights: [
      "P-Count variance report shows IN FILE NOT IN STK when system status and P-COUNT status differ.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Generated P-Count variance report shows IN FILE NOT IN STK when system status and P-COUNT status differ (no more STATUS MISMATCH).",
      },
    ],
  },
  {
    version: "0.55.0",
    date: "2026-10-14",
    releasedAt: "2026-10-14T09:30:00+08:00",
    title: "Stock units by branch or model",
    highlights: [
      "Stock units opens in a grouped view — by branch or by model — so you can expand only what you need instead of scrolling one long serial list.",
      "Defective units still come from Sales returns (STK/DEF restore); encode sale and reserve stay blocked for Defective serials.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Stock units offers By branch, By model, and All serials views with counts for available stock, defective, and reserved units.",
      },
      {
        type: "improvement",
        description:
          "The Stock units status dropdown no longer sets Defective directly — use Sales → Process Return when a unit should be marked defective.",
      },
      {
        type: "fix",
        description:
          "Encode sale and reserve actions stop when a serial is already Defective.",
      },
    ],
  },
  {
    version: "0.54.5",
    date: "2026-10-09",
    releasedAt: "2026-10-09T18:00:00+08:00",
    title: "Branch qty on the serial list",
    highlights: [
      "The SAP Serial No. list now shows Branch qty beside each branch — how many of that model are on hand at the same place.",
      "When a serial has no branch, Branch qty shows a dash so empty locations stay obvious.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "SAP Serial No. includes a Branch qty column so you can see how many of that model share the same branch without switching to By model.",
      },
    ],
  },
  {
    version: "0.54.4",
    date: "2026-10-09",
    releasedAt: "2026-10-09T17:45:00+08:00",
    title: "Clearer serial detail view",
    highlights: [
      "A serial’s detail page title shows only the serial number, without the extra “Serial” label.",
      "Product & record and Location & SAP can be hidden or shown from the section header, like Series summary on Stock units.",
      "Your hide/show choice is remembered the next time you open a serial.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Serial detail headings show the serial code alone so the number is easier to scan and copy.",
      },
      {
        type: "improvement",
        description:
          "Product & record and Location & SAP use Hide / Show on the section header; both start open, and your choice is remembered.",
      },
    ],
  },
  {
    version: "0.54.3",
    date: "2026-10-09",
    releasedAt: "2026-10-09T17:30:00+08:00",
    title: "Stock units default order and full DR#",
    highlights: [
      "Stock units opens sorted by Branch Name A to Z, so Abenson appears before Davao without an extra click.",
      "Delivery receipt numbers (DR#) show in full instead of cutting off with “…”.",
      "Off-planogram only stays off by default so you see every stock unit, including those on planogram.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Stock units lists units by Branch Name A to Z when you open the page; you can still sort from any column header.",
      },
      {
        type: "improvement",
        description:
          "DR# shows the full delivery receipt number, wrapping when needed instead of truncating.",
      },
      {
        type: "fix",
        description:
          "With Off-planogram only unchecked, Stock units continues to show on-planogram and off-planogram units together.",
      },
    ],
  },
  {
    version: "0.54.2",
    date: "2026-10-09",
    releasedAt: "2026-10-09T17:00:00+08:00",
    title: "SAP Serial No. sorted by branch",
    highlights: [
      "SAP Serial No. opens sorted by branch (A to Z), then status, with the newest sync first within the same branch and status.",
      "Serials without a branch or status still appear at the end of that sort, and you can change the order from any column header.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "SAP Serial No. lists serials by branch A to Z first, then ISMS status, then the most recent sync — no extra click needed.",
      },
      {
        type: "improvement",
        description:
          "Serials with no branch or status yet stay at the end of the default order; column headers still change the sort when you need a different view.",
      },
    ],
  },
  {
    version: "0.54.1",
    date: "2026-10-09",
    releasedAt: "2026-10-09T16:50:00+08:00",
    title: "Stock units counts in the guide",
    highlights: [
      "On Stock units, status totals sit inside the module guide so the page is easier to scan.",
      "Each status total uses the same colored badge as the Status column, so Stock, Sold, Defective, and the rest are easy to tell apart.",
      "Stock units shows full branch names and model names without cut-off, with clearer column spacing.",
      "On SAP Serial No., Serial list and By model switch from the same spot in the table toolbar.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Stock, Sold, Defective, and the other status totals now appear inside the Stock units guide instead of a separate row.",
      },
      {
        type: "improvement",
        description:
          "Status totals on Stock units show the same colored status badges as the table (Stock STK, Sold SLD, and so on); Total units stays a plain label.",
      },
      {
        type: "improvement",
        description:
          "On Stock units, Branch Name and Model show the full text (wrapping when needed) instead of cutting off with “…”, and column widths give branch and serial more room.",
      },
      {
        type: "improvement",
        description:
          "On SAP Serial No., the Serial list and By model buttons sit in the same place in the toolbar on both views.",
      },
      {
        type: "fix",
        description:
          "Stock units no longer truncates long branch names while leaving empty space in the Model column.",
      },
    ],
  },
  {
    version: "0.54.0",
    date: "2026-10-09",
    releasedAt: "2026-10-09T16:30:00+08:00",
    title: "SAP Serial No. lists every serial",
    highlights: [
      "SAP Serial No. now shows one row per serial — search and page through thousands without opening a model first.",
      "Stock units shows full model names and full serial numbers, and no longer jumps away when you click a row.",
      "Related products lets you pick how many to show beside the search, and filter by the same inventory statuses you use in Settings.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "SAP Serial No. opens as a flat list of every serial (SKU, branch, status, last sync). Use By model if you still want the older quantity-by-SKU view.",
      },
      {
        type: "improvement",
        description:
          "On Stock units, the full model description and serial number stay readable, and rows are not clickable links to serial details.",
      },
      {
        type: "improvement",
        description:
          "Related products moves Show next to Search and filters by your inventory system statuses (Stock, Sold, Defective, and the rest).",
      },
    ],
  },
  {
    version: "0.53.2",
    date: "2026-10-09",
    releasedAt: "2026-10-09T16:15:00+08:00",
    title: "Blank P-Count template",
    highlights: [
      "Before you upload, the P-Count download is a blank sheet with Branch, Serial Number, and P-Count only.",
      "Upload accepts Stock (STK), Defective (DEF), and Delivered (DU), including serials that are not in the system yet.",
      "Variance rows are marked P-COUNT: VAR after upload, using the same rules as Generate variance.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "The P-Count file you download before uploading is blank, with Branch, Serial Number, and P-Count only, so you fill in the count yourself.",
      },
      {
        type: "improvement",
        description:
          "A P-Count upload accepts Stock (STK), Defective (DEF), and Delivered (DU), including serial numbers that are not in the system yet.",
      },
      {
        type: "fix",
        description:
          "Variance rows are marked P-COUNT: VAR after upload, matching Generate variance, so those remarks are not left blank.",
      },
    ],
  },
  {
    version: "0.53.1",
    date: "2026-10-09",
    releasedAt: "2026-10-09T13:30:00+08:00",
    title: "Stock units columns line up",
    highlights: [
      "On Stock units, column headers stay with their values — DR#, planogram, aging, and status are easier to scan, with aging centered and status filling its column.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Stock units table columns keep steady widths so DR#, planogram, aging, and status line up with their headers (aging centered; status control fills its column).",
      },
    ],
  },
  {
    version: "0.53.0",
    date: "2026-10-09",
    releasedAt: "2026-10-09T13:15:00+08:00",
    title: "Richer serial number detail",
    highlights: [
      "Opening a serial shows the unit at a glance in the page header — product, location, SAP code, DR#, and aging — without a separate summary card.",
      "Product & record lists related products on the page (other same-SKU units you can open, plus same-series models at the branch) beside Location & SAP.",
      "Related products use a compact table; “view all” opens the full same-SKU list with search, status filter, and pages — without repeating product fields already on the page.",
      "Status stays on the page content (Product & record and Location & SAP) instead of repeating Active / Stock / SAP on hand badges in the sticky header.",
      "The lifecycle timeline still walks the unit’s history, and empty sections stay out of the way.",
      "From the lifecycle timeline, opening an in-stock entry now shows that branch’s units on Stock units instead of an empty list.",
      "Monthly SIR All / For approval tabs match the same light track and white active tab used on Special orders.",
      "Sync from SAP stays with head-office and SAP roles — branch Product Specialists no longer see that button on Serial numbers.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Serial number detail shows location, product fields, SAP on-hand status, DR# and aging, related same-SKU units, and a lifecycle timeline in one place.",
      },
      {
        type: "feature",
        description:
          "Product & record shows related products: other serials of the same SKU at this branch (or elsewhere), with links to those units, plus same-series models stocked here.",
      },
      {
        type: "improvement",
        description:
          "Key unit facts sit in the page header without status badges, so Active, Stock, and SAP on hand stay in Product & record / Location & SAP instead of repeating at the top.",
      },
      {
        type: "improvement",
        description:
          "Related products show a short table on the page; “view all” opens every sibling unit for that SKU in a dialog with search, status filter, and pagination — without extra View more or count badges.",
      },
      {
        type: "improvement",
        description:
          "Monthly SIR All and For approval tabs use the same light gray track and white raised active tab as Special orders.",
      },
      {
        type: "fix",
        description:
          "Clicking an in-stock lifecycle timeline entry opens Stock units filtered to that branch correctly, so the list matches the branch you came from.",
      },
      {
        type: "fix",
        description:
          "Sync from SAP is hidden for branch Product Specialists and other roles without SAP access; only head-office and SAP-integration roles can run it.",
      },
    ],
  },
  {
    version: "0.52.0",
    date: "2026-10-09",
    releasedAt: "2026-10-09T12:45:00+08:00",
    title: "SAP serials fill Stock units",
    highlights: [
      "Syncing serials from SAP now only keeps locations that match your Branches or Warehouses list, and fills Stock units (STK) for branches that can be matched.",
      "Sync from SAP opens a progress popup like opening a planogram — spinner, progress bar, live status under the bar, and how many records are done versus still left — and large syncs keep going until finished.",
      "The menu shows live counts for items waiting on you — Monthly SIR for approval, order review steps, returns approvals, and logistics actions — alongside your Stock units STK total.",
      "Sample demo stock is no longer put back when you seed; leftover demo stock can be cleared when you need a clean slate.",
      "Opening a model’s serials lists units by branch code A–Z, and search suggests matches as you type.",
      "Monthly SIR Open P-Count opens the count session reliably and fills empty lines when needed.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "After you sync serials from SAP, only warehouses in your Branches or Warehouses master stay on hand, and matching branch units are added to Stock units as STK.",
      },
      {
        type: "feature",
        description:
          "Sidebar counts show how many Monthly SIR requests, orders, returns, and logistics items are waiting on your step — only for roles that can act, and only in your area when that applies.",
      },
      {
        type: "improvement",
        description:
          "Sync from SAP shows a centered progress popup with the status line under the progress bar, friendly rotating wait messages while counts load, then live processed and remaining counts. Large syncs continue on their own; use Stop if you want to pause after the current batch.",
      },
      {
        type: "improvement",
        description:
          "Demo sample stock is no longer recreated on seed. You can clear leftover demo stock when you want a clean start.",
      },
      {
        type: "improvement",
        description:
          "Under each model, serials are sorted by branch code A–Z, and the search box suggests matches as you type.",
      },
      {
        type: "improvement",
        description:
          "Stock units, Monthly SIR, Orders, Returns, and Logistics use red count badges instead of static NEW labels when there is work for you.",
      },
      {
        type: "fix",
        description:
          "Monthly SIR Open P-Count opens the linked count session correctly and fills empty lines when the list needs them.",
      },
    ],
  },
  {
    version: "0.51.0",
    date: "2026-10-08",
    releasedAt: "2026-10-08T13:30:00+08:00",
    title: "Serial numbers and SAP stock",
    highlights: [
      "Serial numbers shows how many units SAP still has on hand and how many are already on a branch that carries that model.",
      "Quantity is the units SAP still has on hand. A dash means that count has not been recorded yet. Opening it lists those units ten at a time, with the branch and how many of that model are at the same branch.",
      "The counts at the top match the models in the list, and each model shows when its serials were last updated.",
      "Only models still in Master data appear. A finished sync clears serials for models that were removed, unless a count, delivery, or sale is still open.",
      "Sync from SAP works when Service Layer already shows Connected, even if the address was saved with the login page on the end.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Serial numbers shows how many units SAP still has on hand and how many are already on a branch that carries that model.",
      },
      {
        type: "improvement",
        description:
          "Serial numbers lists one row per model. Opening the quantity shows the units SAP still has on hand, ten at a time, on a white list you can search by serial number, branch code, or branch name. Each unit shows the branch code and branch name from Branches when the warehouse matches that branch, or when that warehouse is linked to one branch. Branch qty is how many of that model are on hand at the same branch. A location that is not a branch shows its own code and name, and how many of that model are there. The quantity on the model row stays the total. Each serial number opens its own record, with inventory status and the usual edit actions. Each model also shows when those serials were last updated.",
      },
      {
        type: "fix",
        description:
          "Quantity on Serial numbers is the units SAP still has in stock. Until that count has been recorded, the quantity shows a dash, and opening it says on-hand stock has not been recorded yet in ISMS.",
      },
      {
        type: "fix",
        description:
          "Only models still in Master data appear in Serial numbers. A finished sync removes serials for models that were taken out, unless a stock count, delivery, or sale is still open.",
      },
      {
        type: "fix",
        description:
          "The counts at the top match the models in the list.",
      },
      {
        type: "fix",
        description:
          "The quantity on each model matches the serial numbers listed when you open it.",
      },
      {
        type: "fix",
        description:
          "Sync from SAP uses the Service Layer connection that already shows Connected. An address saved with the login page on the end still reaches SAP.",
      },
      {
        type: "fix",
        description:
          "Opening a model shows each unit’s branch when that location is a branch, and the location’s own code and name when it is not. The quantity on the model stays the total.",
      },
    ],
  },
  {
    version: "0.50.1",
    date: "2026-10-08",
    releasedAt: "2026-10-08T11:00:00+08:00",
    title: "Edit dealers",
    highlights: [
      "You can now update a dealer’s name, SAP code, area, type, and payment mode from the dealers list.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Dealers can be edited from the list, so name, SAP code, area, type, and payment mode stay current without deleting and recreating the dealer.",
      },
    ],
  },
  {
    version: "0.50.0",
    date: "2026-10-06",
    releasedAt: "2026-10-06T06:50:00+08:00",
    title: "Monthly SIR and Excel P-COUNT",
    highlights: [
      "Branches can now scan serials with a barcode scanner and build a filled P-COUNT Excel file ready for review and upload.",
      "Approved requests can generate a ready-to-review variance workbook and continue in P-Count for investigation, posting, and closure.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Monthly SIR brings requests, approvals, barcode scanning, filled P-COUNT Excel creation, upload, and variance generation into one Inventory workspace.",
      },
      {
        type: "improvement",
        description:
          "Excel downloads now show a clear wait message, while uploads are checked before confirmation and show anything that needs correction.",
      },
      {
        type: "improvement",
        description:
          "Monthly SIR request statuses use clearer color cues so pending, approved, and disapproved rows are easier to spot in the list.",
      },
    ],
  },
  {
    version: "0.49.5",
    date: "2026-09-29",
    releasedAt: "2026-09-29T18:30:00+08:00",
    title: "P-Count tables easier to read",
    highlights: [
      "P-Count Dashboard dealer lists and Session history in the branch drawer now have solid headers and clearer row shading so rows no longer look see-through.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "P-Count Dashboard branch tables and Session history use solid header and row backgrounds so status rows are easy to scan against the white card.",
      },
    ],
  },
  {
    version: "0.49.4",
    date: "2026-09-29",
    releasedAt: "2026-09-29T14:55:00+08:00",
    title: "Announcement dates easier to spot",
    highlights: [
      "Each announcement on Overview and in the Announcements list now shows a clear calendar date box beside the title so you can see when it was posted at a glance.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Announcement cards show a compact month–day–year date box next to the title, with the author line kept free of the full date string.",
      },
    ],
  },
  {
    version: "0.49.3",
    date: "2026-09-29",
    releasedAt: "2026-09-29T14:05:00+08:00",
    title: "Notifications list easier to scan",
    highlights: [
      "The header notifications list now shows a clear icon for each kind of update, stronger unread styling, and cleaner spacing so you can spot what matters faster.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Notifications in the header bell use type icons, clearer unread vs read styling, and a friendlier empty state.",
      },
    ],
  },
  {
    version: "0.49.2",
    date: "2026-09-29",
    releasedAt: "2026-09-29T14:00:00+08:00",
    title: "Announcement body editor looks editable",
    highlights: [
      "The Body field when creating or editing an announcement now matches the white input style of Title and dates, so it no longer looks locked or read-only.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "The announcement Body rich-text area uses the same white editable surface as other form fields, while the formatting toolbar stays visually distinct.",
      },
    ],
  },
  {
    version: "0.49.1",
    date: "2026-09-29",
    releasedAt: "2026-09-29T13:55:00+08:00",
    title: "Optional announcement expiry works again",
    highlights: [
      "You can leave Expires at blank when creating or editing an announcement — it is truly optional and no longer blocks Create with a false expiry error.",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Leaving Expires at empty on a new or edited announcement no longer shows “Expiry must be after the publish date” and lets you create or save without setting an end date.",
      },
    ],
  },
  {
    version: "0.49.0",
    date: "2026-09-29",
    releasedAt: "2026-09-29T13:50:00+08:00",
    title: "Announcements reach your notifications bell",
    highlights: [
      "When a company announcement goes live, everyone gets a notification in the header bell — open it to jump straight to Overview.",
      "The bell shows five notifications at a time with simple previous/next paging so you can browse older alerts without scrolling forever.",
      "Overview opens on New announcements first; once you’ve read them all, it shows everything so the page never looks empty.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Publishing a live announcement creates a company-wide in-app notification that opens Overview from the header bell.",
      },
      {
        type: "improvement",
        description:
          "The notifications popover lists five items per page with previous/next controls and a page indicator.",
      },
      {
        type: "improvement",
        description:
          "Overview focuses on unread announcements by default and switches to all posts when nothing new remains.",
      },
    ],
  },
  {
    version: "0.48.0",
    date: "2026-09-29",
    releasedAt: "2026-09-29T13:35:00+08:00",
    title: "In-app notifications in the header",
    highlights: [
      "A notifications bell sits on the right of the header so updates can find you without leaving your page.",
      "What’s new and the version label now sit next to the sidebar drawer, keeping release notes one click away on the left.",
      "Open the bell for your inbox — mark one or all as read when you are caught up (nothing to show yet until alerts start arriving).",
    ],
    changes: [
      {
        type: "feature",
        description:
          "New notifications bell in the header opens your in-app inbox, shows an unread count, and lets you mark items as read.",
      },
      {
        type: "improvement",
        description:
          "What’s new and the build version sit beside the sidebar drawer so the right side of the header stays clear for notifications.",
      },
    ],
  },
  {
    version: "0.47.1",
    date: "2026-09-29",
    releasedAt: "2026-09-29T13:20:00+08:00",
    title: "Overview filters sit with announcements",
    highlights: [
      "Overview filters stay with the announcement list — pick All, New, or Earlier, search by title, and narrow by date from and date to while you scroll.",
      "Hide or show those Overview filters with one click so the list has more room when you do not need them.",
      "Announcement cards are clearer to scan — title and details sit above a clean line before the message body.",
      "The Overview announcements page opens again on the develop site after a server error blocked it.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Overview announcement filters (All / New / Earlier, title search, and date from / date to) sit inside the announcement list section and stay visible while you scroll the cards.",
      },
      {
        type: "improvement",
        description:
          "You can collapse Overview announcement filters to free space, and reopen them anytime — a small cue shows when filters are still applied.",
      },
      {
        type: "improvement",
        description:
          "Overview and Announcements cards separate the title block from the body with a clear line, so posts are easier to scan.",
      },
      {
        type: "fix",
        description:
          "Overview and announcement pages no longer hit a server error when opening the feed on the develop deployment.",
      },
    ],
  },
  {
    version: "0.47.0",
    date: "2026-09-28",
    releasedAt: "2026-09-28T19:55:00+08:00",
    title: "Dashboard split: announcements Overview, Operations & Sales homes",
    highlights: [
      "Overview is now announcements only — New (unread) and Earlier (read), with solid section badges and a red unread count on the menu.",
      "See who already read a post at a glance — up to five reader avatars beside the read count, with a +N when there are more.",
      "Filter Overview to All, New, or Earlier, or search announcements by title.",
      "Write announcements with formatting, links, images, and pasted tables; the create/edit window keeps title and actions visible while you scroll.",
      "Edited announcements and comments show an Edited mark you can open to review earlier versions.",
      "Operations and Sales each have today’s briefing and role cards — no announcement banners there.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Dashboard menu adds Operations and Sales pages beside Overview, P-Count Dashboard, Site Traffic, and Market Survey — each role only sees the homes they can use.",
      },
      {
        type: "feature",
        description:
          "Overview shows unread announcements first, then ones you already read, and the Overview menu badge counts what you have not marked as read yet.",
      },
      {
        type: "feature",
        description:
          "Announcements support rich formatting, links, image uploads, and tables (including paste from Excel or Word); on Overview you can edit or delete your comments, and announcement managers can delete any comment.",
      },
      {
        type: "feature",
        description:
          "Each Overview announcement shows overlapping reader avatars (up to five) next to the read count; click the stack or count to open the full readers list.",
      },
      {
        type: "feature",
        description:
          "Overview lets you filter announcements to All, New (unread), or Earlier (read), and search by title.",
      },
      {
        type: "feature",
        description:
          "Edited comments on Overview show a clickable Edited mark — open it to see earlier versions of the comment.",
      },
      {
        type: "feature",
        description:
          "Edited announcements show a clickable Edited mark on Overview and in Announcements — open it to see earlier title and body versions.",
      },
      {
        type: "improvement",
        description:
          "Overview comment threads show the latest few by default with Show all comments when there are more; company announcements stay on Overview while Operations and Sales focus on work cards.",
      },
      {
        type: "improvement",
        description:
          "Overview announcements read more like a blog list — flat sharp-corner posts on solid panels instead of rounded cards.",
      },
      {
        type: "improvement",
        description:
          "The Announcements admin list uses the same solid white panels and sharp Live/Scheduled badges as Overview, on a light slate page background.",
      },
      {
        type: "improvement",
        description:
          "New and Earlier on Overview use solid square badges so unread vs read sections are easy to spot at a glance.",
      },
      {
        type: "improvement",
        description:
          "When creating or editing an announcement, the title and Cancel/Save buttons stay visible while the body scrolls.",
      },
      {
        type: "fix",
        description:
          "On Overview, the comment count opens the thread and comment box, and edited comments show an Edited mark beside the time.",
      },
      {
        type: "fix",
        description:
          "Edited comments on Overview show the time of the latest edit, not the original post time.",
      },
      {
        type: "fix",
        description:
          "Pasting a table into an announcement keeps the real grid instead of flattening it into a list of cell words.",
      },
      {
        type: "fix",
        description:
          "Overview announcement posts, comments, and the comment box sit on solid backgrounds so they no longer blend into the page.",
      },
    ],
  },
  {
    version: "0.46.0",
    date: "2026-09-28",
    releasedAt: "2026-09-28T18:40:00+08:00",
    title: "Dashboard hub: Overview feed, P-Count progress, Site Traffic",
    highlights: [
      "Dashboard is now a menu with Overview, P-Count Dashboard, Site Traffic, and Market Survey.",
      "Overview shows company announcements you can mark as read, like, and comment on.",
      "P-Count Dashboard tracks this month’s branch progress by dealer, with Excel export and session links.",
      "Site Traffic shows who is signed in, recent activity, and top PS sales for the month.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Dashboard menu groups Overview (announcement feed with read receipts, likes, and comments), P-Count Dashboard (dealer cards and month progress), Site Traffic (users online and sales leaders), and Market Survey (Competitors).",
      },
      {
        type: "improvement",
        description:
          "Inventory → P-Count still runs counting sessions, and Reports → P-Count still lists closed history — the new dashboard is for overview and progress, not a replacement for those screens.",
      },
    ],
  },
  {
    version: "0.45.0",
    date: "2026-09-28",
    releasedAt: "2026-09-28T17:30:00+08:00",
    title: "P-Count posts like SAP Business One",
    highlights: [
      "Stock count follows the B1 flow: open a count, scan serials, review differences, then Post differences.",
      "Unexpected serials count as surplus; you can reject or recount before posting.",
      "Post differences corrects local shelf stock and sends a live SAP Inventory Posting when connected — otherwise it stays honestly pending (no fake SAP document).",
    ],
    changes: [
      {
        type: "feature",
        description:
          "P-Count sessions now support serial scan, surplus finds, soft freeze while counting, reject/recount, and session-level Post differences that update shelf stock and post to SAP when Service Layer is ready.",
      },
      {
        type: "improvement",
        description:
          "Help, tutorials, and workflow guides describe the Open → Count → Review → Post → Close path in plain language.",
      },
      {
        type: "fix",
        description:
          "Stock count no longer invents a successful SAP document when Service Layer is not connected.",
      },
    ],
  },
  {
    version: "0.44.3",
    date: "2026-09-18",
    releasedAt: "2026-09-18T14:35:00+08:00",
    title: "Clearer Import forecast tips",
    highlights: [
      "Import forecast shows a clear how-to banner (template, SFE sheet, auto Target Quota, period as text).",
      "A separate note highlights that 0 SRP means FREE — Target Quota may be ₱0, with a preview warning, and import can still continue.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Import forecast tips are easier to scan: a how-to banner for the template and SFE sheet, plus a distinct note that FREE (0 SRP) can make Target Quota ₱0 without stopping the import.",
      },
    ],
  },
  {
    version: "0.44.2",
    date: "2026-09-18",
    releasedAt: "2026-09-18T13:45:00+08:00",
    title: "Release open orders by period",
    highlights: [
      "Supply Planning Release only skips a branch when it already has an open Auto Replenish for the same planning period — an August order no longer blocks October.",
      "Release confirmation and skip messages say when the open order is for this period.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Release confirmation lists open Auto Replenish skips as for this period, so it is clearer why a branch was skipped.",
      },
      {
        type: "fix",
        description:
          "Release to Ordering no longer treats an open Auto Replenish from another month as a blocker for the period you are releasing.",
      },
    ],
  },
  {
    version: "0.44.1",
    date: "2026-09-18",
    releasedAt: "2026-09-18T13:30:00+08:00",
    title: "FREE forecast import and Release warnings",
    highlights: [
      "Import forecast accepts FREE items (0 SRP) — Target Quota can be ₱0 with a warning, not a hard stop.",
      "Release asks you to confirm and lists branches with no sales history, no Drop 1, or an open Auto Replenish.",
      "Planning guide spells out what you need before Supply Planning and Release.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Supply Planning Release confirmation shows how many branches go to Team Leader, which are skipped, and which have no sales history before you proceed.",
      },
      {
        type: "improvement",
        description:
          "Planning module guide covers the checklist for forecast, planogram, history, and Release.",
      },
      {
        type: "fix",
        description:
          "Import forecast no longer blocks when Target Quota is ₱0 because SRP is FREE or forecast qty is zero — you see a warning and can still apply.",
      },
    ],
  },
  {
    version: "0.44.0",
    date: "2026-09-18",
    releasedAt: "2026-09-18T13:15:00+08:00",
    title: "Forecast template and Release to Team Leader",
    highlights: [
      "Forecast Download template pre-fills every active branch and its planogram SKUs so you can fill quantities faster.",
      "Supply Planning New run shows Date from and Date to side by side.",
      "Release sends Auto Replenish straight to Team Leader whenever Drop 1 has quantity — even without sales history.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Supply Planning Release creates Auto Replenish orders already waiting for Team Leader when Drop 1 quantity is above zero, including branches with no sales history.",
      },
      {
        type: "improvement",
        description:
          "Forecast Download template lists active branches × planogram SKUs, with known forecast quantities filled in when available.",
      },
      {
        type: "improvement",
        description:
          "Supply Planning New run places Date from and Date to next to each other for easier history range setup.",
      },
    ],
  },
  {
    version: "0.43.1",
    date: "2026-09-18",
    releasedAt: "2026-09-18T13:00:00+08:00",
    title: "Demand Planning wizard and Release clarity",
    highlights: [
      "New run lets you set Date from / Date to for sales history and edit Month basis days.",
      "Open document after generate opens the plan reliably instead of staying on Loading.",
      "Release warns and stays on the plan when no Auto Replenish drafts are created, with a short skip summary.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Demand Planning New run: choose Date from and Date to for history, and edit Month basis days on Parameters.",
      },
      {
        type: "improvement",
        description:
          "Release to Ordering explains when nothing was drafted (no history, no Drop 1, or an existing draft) and does not jump to Auto Replenish empty-handed.",
      },
      {
        type: "fix",
        description:
          "Open document after generating a run no longer gets stuck on Loading plan.",
      },
    ],
  },
  {
    version: "0.43.0",
    date: "2026-09-18",
    releasedAt: "2026-09-18T12:30:00+08:00",
    title: "SFE Target Quota and Auto Replenish path",
    highlights: [
      "Import forecast now uses the SFE sheet only — Target Quota for each branch is calculated from forecast qty × price list.",
      "Planning Target Quota is view-only; update it by importing SFE, not by hand.",
      "Replenishment is removed from Orders. After Demand Planning Release, go to Auto Replenish to Submit for review.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Forecast import is SFE-only. Target Quota per branch is set automatically from forecast quantities and the price list.",
      },
      {
        type: "improvement",
        description:
          "Planning & Forecast shows Target Quota as read-only, with Import forecast as the way to refresh it.",
      },
      {
        type: "improvement",
        description:
          "Demand Planning Release opens Auto Replenish drafts. The old Replenishment menu and workbench are gone; old links redirect to Auto Replenish.",
      },
    ],
  },
  {
    version: "0.42.0",
    date: "2026-09-18",
    releasedAt: "2026-09-18T11:00:00+08:00",
    title: "Clearer planning periods and Auto Replenish review",
    highlights: [
      "Forecast periods use a short month label (for example Dec-25), so months stay consistent across import, plans, and documents.",
      "Demand Planning runs show who created each plan, and recalculated plans are easier to spot.",
      "The Replenishment grid matches other tables, and Auto Replenish drafts have a clear Submit for review step before Team Leader sees them.",
      "Orders can only be edited while still Draft — once submitted for review, Edit is hidden.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Planning periods use MMM-YY labels (for example Dec-25). New Demand Planning documents are numbered like DP-202512-001.",
      },
      {
        type: "feature",
        description:
          "Auto Replenish drafts from Planning or Replenishment stay as Draft until you choose Submit for review — then Team Leader can approve.",
      },
      {
        type: "improvement",
        description:
          "Demand Planning runs list shows Created by, and Recalculated plans use a warning badge. Recalculate is hidden on superseded plans.",
      },
      {
        type: "improvement",
        description:
          "The branch Replenishment workbench table uses the same header, stripes, and card look as other lists so rows are easier to scan.",
      },
      {
        type: "improvement",
        description:
          "Edit on the Orders list is only available for Draft orders. Pending review rows no longer show Edit.",
      },
      {
        type: "fix",
        description:
          "Forecast import still accepts older period formats and stores them as MMM-YY so periods stay aligned.",
      },
    ],
  },
  {
    version: "0.41.2",
    date: "2026-09-18",
    releasedAt: "2026-09-18T10:15:00+08:00",
    title: "Clearer planogram and run lists",
    highlights: [
      "Branch planogram lists show only the essentials — SKU, model, series, and a link to units — so the table is easier to scan.",
      "Demand Planning runs now include row numbers so you can find a plan faster as you move through pages.",
      "When starting a new Demand Planning run, dealer and branch names are easier to read in the picker.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Branch planogram lists are simpler: SKU, model, series, and units — without the extra price, brand, date, max qty, and stock columns.",
      },
      {
        type: "improvement",
        description:
          "Demand Planning runs show a row number on each page so you can track where you are in the list.",
      },
      {
        type: "improvement",
        description:
          "New Demand Planning run dealer and branch names are easier to read in the picker.",
      },
    ],
  },
  {
    version: "0.41.1",
    date: "2026-09-17",
    releasedAt: "2026-09-17T10:30:00+08:00",
    title: "Demand Planning review and versions",
    highlights: [
      "After a new Demand Planning run, Review is the last step. Open the document or close to return to the list — the plan stays Generated until you release it from the document.",
      "Recalculated plans show Recalculated instead of Superseded, and the original DP# so you can see which plan a version came from.",
      "After you release a Demand Planning document to ordering, the full-screen popup closes so you are back on the runs list.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "After a new Demand Planning run, Review is the last step. Open the document or close to return to the list. The plan stays Generated until you release it from the document.",
      },
      {
        type: "improvement",
        description:
          "Recalculated Demand Planning documents show Recalculated instead of Superseded, with the original DP# next to the new number.",
      },
      {
        type: "improvement",
        description:
          "After you release a Demand Planning document to ordering, the popup closes and you return to the runs list.",
      },
    ],
  },
  {
    version: "0.41.0",
    date: "2026-09-17",
    releasedAt: "2026-09-17T10:15:00+08:00",
    title: "Demand Planning under Settings",
    highlights: [
      "Demand Planning now lives under Settings → Operations & Planning, next to Planning & Forecast",
      "Saved links to the old Demand Planning page still open the same runs list",
      "After a new run, Review shows the totals only. Open the document to see or adjust SKU lines, then Release to Ordering.",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Demand Planning now lives under Settings → Operations & Planning, alongside Planning & Forecast, instead of under Orders",
      },
      {
        type: "improvement",
        description:
          "Saved links to the previous Demand Planning page still take you to the same runs",
      },
      {
        type: "improvement",
        description:
          "The new-run Review step now shows totals only. Open the document to review or adjust SKU lines before you release.",
      },
    ],
  },
  {
    version: "0.40.1",
    date: "2026-09-17",
    releasedAt: "2026-09-17T09:45:00+08:00",
    title: "Demand Planning document popup",
    highlights: [
      "Opening a Demand Planning document now stays on the list as a full-screen popup. Close with X or Escape to return to your runs.",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Opening a Demand Planning document now stays on the list as a full-screen popup. Close it to return to your runs.",
      },
    ],
  },
  {
    version: "0.40.0",
    date: "2026-09-16",
    releasedAt: "2026-09-17T09:15:00+08:00",
    title: "Super Admin on Provider Console",
    highlights: [
      "On an organization’s people list in the Provider Console, you can see Super Admins and assign that role when adding or editing someone",
      "Inside the organization app, Super Admin does not appear in people lists, role menus, or role settings",
      "Starting a Demand Planning run now opens as a popup on the list. Confirm sources, review the summary tiles, then open a plan table that matches the printed Run",
      "The close (X) on the Demand Planning new-run popup is now clearly visible on the dark header",
      "Picking dealers and branches for a new run now uses the same searchable list as the rest of the app — filter, Select all, and Clear",
      "After a run is generated, review shows large totals, the plan lines you can adjust, and Release on the left",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Provider Console organization people list now shows Super Admins and lets you assign that role when adding or editing a person",
      },
      {
        type: "improvement",
        description:
          "People inside an organization no longer see Super Admin in user lists, role menus, or role settings",
      },
      {
        type: "improvement",
        description:
          "Demand Planning runs now start in a popup. Source confirm, review tiles, and the plan table match the printed Run",
      },
      {
        type: "improvement",
        description:
          "Picking dealers and branches for a new Demand Planning run now uses the same searchable list as elsewhere: filter as you type, Select all, and Clear",
      },
      {
        type: "improvement",
        description:
          "The Demand Planning review step now shows large totals, plan lines you can adjust before release, and the Release button on the left",
      },
      {
        type: "fix",
        description:
          "The close button on the Demand Planning new-run popup is now easy to see on the dark header",
      },
    ],
  },
  {
    version: "0.39.10",
    date: "2026-09-15",
    releasedAt: "2026-09-15T12:25:00+08:00",
    title: "Sign-in opens your workspace after a quick sign-out",
    highlights: [
      "Signing back in right after you sign out now opens your workspace instead of asking you to try again",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Signing back in immediately after signing out now opens your workspace instead of showing a try-again message",
      },
    ],
  },
  {
    version: "0.39.9",
    date: "2026-09-15",
    releasedAt: "2026-09-15T12:15:00+08:00",
    title: "Create order shows a loading grid",
    highlights: [
      "When you create a branch order, the SKU list now shows a placeholder grid while models load instead of a wait message",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Create branch order now shows a placeholder SKU grid while planogram models load, so the layout stays in place until the list is ready",
      },
    ],
  },
  {
    version: "0.39.8",
    date: "2026-09-15",
    releasedAt: "2026-09-15T12:05:00+08:00",
    title: "Planogram wait names the branch",
    highlights: [
      "When you open a branch from Planogram, the wait message now includes that branch name",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Opening a branch from Planogram now says which branch is loading, so you can confirm you picked the right one",
      },
    ],
  },
  {
    version: "0.39.7",
    date: "2026-09-15",
    releasedAt: "2026-09-15T11:50:00+08:00",
    title: "Orders list shows your work queue",
    highlights: [
      "The Orders tab now lists only requests waiting for your role, so you are not scanning steps meant for someone else",
      "Approved, rejected, and cancelled SO#s stay in Order History instead of repeating on the live list",
      "The count cards above the list match that queue, so totals stay in sync with what you can act on",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Orders is now your work queue — Product Specialists, Team Leaders, Supply Planning, and Logistics each see the step that needs them",
      },
      {
        type: "improvement",
        description:
          "Finished requests (approved, rejected, or cancelled) no longer appear on the Orders tab; look them up in Order History",
      },
    ],
  },
  {
    version: "0.39.6",
    date: "2026-09-15",
    releasedAt: "2026-09-15T11:40:00+08:00",
    title: "Auto replenish without Order Analytics",
    highlights: [
      "Auto replenish now shows Orders and Order History only — Order Analytics stays on Manual and Special",
      "Manual, Special, and Auto replenish each have their own module guide",
      "Creating an order now shows a please-wait screen while the request is saved",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Auto replenish no longer includes Order Analytics, so review happens on the order list and past SO#s instead of a stock workspace",
      },
      {
        type: "improvement",
        description:
          "Each order type explains itself in its own module guide — Manual, Special, and Auto replenish no longer share one mixed description",
      },
      {
        type: "improvement",
        description:
          "After you submit a new branch order, a please-wait screen stays up until the request is saved",
      },
    ],
  },
  {
    version: "0.39.5",
    date: "2026-09-15",
    releasedAt: "2026-09-15T11:35:00+08:00",
    title: "Planogram allowed models as tags",
    highlights: [
      "Planogram branch list shows allowed SKUs as tags instead of a number",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Planogram branch list shows allowed SKUs as tags instead of a number",
      },
    ],
  },
  {
    version: "0.39.4",
    date: "2026-09-15",
    releasedAt: "2026-09-15T11:20:00+08:00",
    title: "Auto replenish uses suggested orders",
    highlights: [
      "Auto replenish no longer shows Create order — start from Suggested orders instead",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Auto replenish hides Create order so you use Suggested orders from Planning, instead of starting a blank request",
      },
    ],
  },
  {
    version: "0.39.3",
    date: "2026-09-15",
    releasedAt: "2026-09-15T10:00:00+08:00",
    title: "Planogram open wait and latest price",
    highlights: [
      "Opening a branch from Planogram now shows a wait message while that branch loads",
      "Planogram and Allowed models show the current model price when it is in effect, or the latest started price if it is not",
      "Series still comes from the SKU — assign a series on Models if that column is blank",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Opening a branch from Planogram shows a wait message so the list does not sit still while the branch page loads",
      },
      {
        type: "improvement",
        description:
          "Planogram and Allowed models show the current model price and the date it started, or the latest started price when none is current — including prices tied to a package type",
      },
      {
        type: "fix",
        description:
          "A saved model price no longer stays blank on Planogram just because the period is not today",
      },
    ],
  },
  {
    version: "0.39.2",
    date: "2026-09-15",
    releasedAt: "2026-09-15T09:30:00+08:00",
    title: "Planogram prices and max qty",
    highlights: [
      "Planogram now shows the current model price and the date that price started",
      "You can see and change max qty on each planogram row, including when you add a model",
      "Allowed models uses the same table layout as Planogram so SKU, series, brand, price, and date are easier to scan",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Planogram and Allowed models show the current model price and the date it took effect, from the price you already set on Models",
      },
      {
        type: "feature",
        description:
          "Max qty is visible on the planogram table and can be edited when you manage the branch, including a qty field when you add a model",
      },
      {
        type: "improvement",
        description:
          "Allowed models uses the same table as Planogram, with search, sort, and striped rows",
      },
      {
        type: "improvement",
        description:
          "You get a confirmation when max qty is saved on a planogram row",
      },
      {
        type: "improvement",
        description:
          "When you sign out, a please-wait screen stays up until you are signed out",
      },
      {
        type: "improvement",
        description:
          "A short confirmation appears when you sign in and when you sign out",
      },
    ],
  },
  {
    version: "0.39.1",
    date: "2026-09-15",
    releasedAt: "2026-09-15T09:01:00+08:00",
    title: "Clearer Order Analytics filters",
    highlights: [
      "Order Analytics now uses a solid filter card for the branch, brand, Clear, and Proceed to order",
      "Search to find a branch instead of scrolling a long list, then pick the brand on the card",
      "If you only have one assigned branch, it is selected for you",
      "Clear resets the brand (and the branch when you have more than one) so you can start over",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Order Analytics puts branch and brand on a filter card, with search to find a branch and Clear to start over",
      },
      {
        type: "improvement",
        description:
          "Your assigned branch is selected automatically when you only have one, and stock figures appear as the same style of cards used on Orders",
      },
      {
        type: "fix",
        description:
          "The branch picker no longer lists every branch before you type, so finding the right store is faster",
      },
    ],
  },
  {
    version: "0.39.0",
    date: "2026-09-14",
    releasedAt: "2026-09-14T13:30:00+08:00",
    title: "Smarter branch orders",
    highlights: [
      "Manual, Special, and Auto replenish now share Orders, Order Analytics, and Order History tabs",
      "Order Analytics shows branch stock by status, this month’s sales, and suggested quantities before you order",
      "Create a full branch request in one screen — several models, remarks, and special notes together",
      "Order History lists past SO#s with quantities, amounts, and who last updated them",
      "Order counts sit under the Orders tab as cards next to the live list",
      "Order Analytics uses Change to pick a branch then a brand in one dialog, then shows a large heading above one DII and inventory card",
      "Create order can leave brand empty to see every model, add extra items below the table (several at once), number each row, and remove a wrong line",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Order Analytics lets you pick a branch then a brand in one Change dialog, review stock and suggested quantities, then proceed to order",
      },
      {
        type: "feature",
        description:
          "Create order is a branch workspace so you can enter quantities and remarks for many planogram models at once",
      },
      {
        type: "feature",
        description:
          "Create order lets you add extra items below the model list — pick several at once",
      },
      {
        type: "feature",
        description:
          "Order History shows past requests with ordered and approved quantities and amounts, plus who last updated them",
      },
      {
        type: "improvement",
        description:
          "Manual, Special, and Auto replenish use the same Orders, Analytics, and History tabs so you do not hunt across different layouts",
      },
      {
        type: "improvement",
        description:
          "Order counts sit under the Orders tab as cards so pipeline totals stay with the live list",
      },
      {
        type: "improvement",
        description:
          "Order Analytics shows a large heading for the chosen branch and brand, with Change to switch; DII and inventory stay hidden until both are set, and long lists still use pages",
      },
      {
        type: "improvement",
        description:
          "Order Analytics DII, inventory, and inventory amount sit in one card with labels on the left and figures on the right",
      },
      {
        type: "improvement",
        description:
          "Create order brand is optional — leave it empty for every model at the branch, or pick a brand to narrow the list",
      },
      {
        type: "improvement",
        description:
          "Create order rows are numbered so you can spot a line and delete it if it does not belong",
      },
      {
        type: "fix",
        description:
          "Order Analytics sits on a solid table with a TOTAL row so rows no longer look see-through",
      },
      {
        type: "fix",
        description:
          "Models with no stock show the same STK 0 badge as other rows",
      },
      {
        type: "fix",
        description:
          "Create order remarks stay fully visible — no need to scroll sideways to type notes",
      },
      {
        type: "fix",
        description:
          "Create order extra items keep Add beside the model picker — chosen models wrap underneath instead of pushing the button aside",
      },
      {
        type: "fix",
        description:
          "Table checkboxes sit inward from the edge so they are easier to tap",
      },
      {
        type: "fix",
        description:
          "Change on Order Analytics opens a clear branch-then-brand dialog so you are not hunting for tabs under the table",
      },
    ],
  },
  {
    version: "0.38.2",
    date: "2026-09-11",
    releasedAt: "2026-09-11T14:50:00+08:00",
    title: "Official Sales checkbox spacing",
    highlights: [
      "Official Sales row checkboxes now sit slightly inward from the table edge",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Official Sales checkboxes have left spacing so they no longer sit flush against the table edge",
      },
    ],
  },
  {
    version: "0.38.1",
    date: "2026-09-11",
    releasedAt: "2026-09-11T14:10:00+08:00",
    title: "Simpler planogram setup",
    highlights: [
      "Planogram no longer shows shelf max or MIL on cards, the branch list, or the SKU list — you just assign models",
      "Import uses branch SAP code and SKU only; download the template, fill it in, and upload",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Planogram no longer shows shelf max or MIL on cards, the branch list, the SKU table, or import — assign branch SAP code and SKU only",
      },
    ],
  },
  {
    version: "0.38.0",
    date: "2026-09-10",
    releasedAt: "2026-09-10T18:14:00+08:00",
    title: "Import price lists",
    highlights: [
      "Download an official Price lists template from Master data, fill it in, and upload it",
      "Preview what will be created or updated before you apply — matching periods change amount only",
      "SKUs and package types must already be in Master data; blank package means a general price",
      "Rows left out of the file stay as they are — import never deletes prices",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Import price lists from the official template — preview first, then create or update matching periods",
      },
    ],
  },
  {
    version: "0.37.0",
    date: "2026-09-09",
    releasedAt: "2026-09-09T16:45:00+08:00",
    title: "Ask ISMS for help",
    highlights: [
      "Ask ISMS Assist in plain language from Help & Support — answers come from your guides and show where to read more",
      "Open Assist from the sparkle bubble in the bottom-right corner while you work",
      "Dashboard can add a short daily briefing from the numbers you already see, written for your role",
      "Tap a starter question to get going, then keep asking in your own words",
      "Assist still answers from Help when the live helper is busy, and Refresh can retry a quiet Dashboard briefing",
      "Assist never approves orders, returns, or stock for you — you still confirm every action",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Ask ISMS Assist from Help & Support; answers cite the original guides",
      },
      {
        type: "feature",
        description:
          "Dashboard can show a short daily briefing from your existing numbers, in language for your role",
      },
      {
        type: "improvement",
        description:
          "A sparkle bubble stays in the bottom-right so you can ask Assist without leaving the page you are on",
      },
      {
        type: "improvement",
        description:
          "Starter questions appear when Assist is empty so you can tap a common how-to instead of typing from scratch",
      },
      {
        type: "fix",
        description:
          "Assist answers from Help again when the live helper cannot reply, instead of a generic ‘try again’ message",
      },
      {
        type: "fix",
        description:
          "When Assist answers from Help, it no longer repeats the same question twice in the reply",
      },
    ],
  },
  {
    version: "0.36.4",
    date: "2026-09-09",
    releasedAt: "2026-09-09T14:10:00+08:00",
    title: "Generate opens Suggested orders",
    highlights: [
      "After you generate suggested orders, you land on Suggested orders so you can review the new drafts right away",
      "Branch revenue targets and draft orders show SAP Code right after the row number, matching how you look up a branch",
      "Suggested orders uses Back to Planning, a white Submit all for TL review bar like Planning, aligned draft checkboxes, and generate only from Planning",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Generate suggested orders now opens Suggested orders so you can review the new drafts immediately",
      },
      {
        type: "improvement",
        description:
          "SAP Code sits next to the row number on branch revenue targets and draft orders",
      },
      {
        type: "improvement",
        description:
          "Suggested orders has Back to Planning, a white Submit all for TL review bar like Planning, aligned draft checkboxes, and generate only from the Planning popup",
      },
    ],
  },
  {
    version: "0.36.3",
    date: "2026-09-09",
    releasedAt: "2026-09-09T13:55:00+08:00",
    title: "Clearer branches, reliable planning targets",
    highlights: [
      "Branches no longer show unused row checkboxes, and there is no Add branch — new branches come from Sync from SAP, or you can still Import",
      "The list and Edit now say SAP Code and Branch Name; those two stay locked when you edit a branch",
      "Planning opens and saves branch revenue targets without an error",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "On Branches, unused checkboxes are gone and Add branch is removed — use Sync from SAP for new branches, or Import when you have a file",
      },
      {
        type: "improvement",
        description:
          "Branch list and Edit use SAP Code and Branch Name; both stay locked on edit so only status and other details can change",
      },
      {
        type: "fix",
        description:
          "Planning no longer errors when you open the page or save a branch revenue target",
      },
    ],
  },
  {
    version: "0.36.2",
    date: "2026-09-09",
    releasedAt: "2026-09-09T13:50:00+08:00",
    title: "Allocation then generate, in one step",
    highlights: [
      "After you run allocation, a popup shows how many shelf gaps were found and lets you generate suggested drafts or skip",
      "If there are no gaps, generate stays off so you are not sent to an empty result",
      "View suggested orders sits next to Add target on the branch list; Submit drafts stays in the top bar",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Run allocation now finishes with a popup: generate suggested auto-replenish drafts right away, or skip and come back later",
      },
      {
        type: "improvement",
        description:
          "View suggested orders is next to Add target on the branch list, so you can jump to drafts while you work on targets",
      },
    ],
  },
  {
    version: "0.36.1",
    date: "2026-09-09",
    releasedAt: "2026-09-09T13:20:00+08:00",
    title: "Clearer suggested-order drafts",
    highlights: [
      "Draft auto-replenish orders now have a clear title and a single branch filter that lines up with search",
      "Pick one branch or All branches, then Apply — long branch names are still searchable in the list",
      "When there are no drafts yet, the page tells you to Generate from allocation",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Suggested-order drafts are easier to scan: the title sits with your selection count, and you pick one branch (or all) in a filter that lines up with search and Apply",
      },
      {
        type: "improvement",
        description:
          "If there are no replenish drafts yet, the empty message points you to Generate from allocation — drafts stay drafts until you submit them for review",
      },
    ],
  },
  {
    version: "0.36.0",
    date: "2026-09-09",
    releasedAt: "2026-09-09T13:10:00+08:00",
    title: "Demand Planning from the page",
    highlights: [
      "Switch the planning period at the top of Planning — that period becomes the one used on the dashboard",
      "Click the Planning cards to jump to branch targets, allocation gaps, or Suggested orders",
      "Add, edit, or remove one branch revenue target on the page; Import forecast is still how you load many branches at once",
      "On Planogram, click the cards to find empty branches, those short of shelf max, or past MIL — click the same card again or Total to see everyone",
      "Import planogram is still the bulk path; Open a branch to change one SKU at a time",
      "Forecast period in the spreadsheet stays as Dec-25 and is not turned into a date",
      ],
    changes: [
      {
        type: "feature",
        description:
          "Choose the planning period from the top of Settings → Planning; switching it also makes that period the one used on the dashboard",
      },
      {
        type: "feature",
        description:
          "Click Planning cards to jump to branch targets, allocation gaps, or Suggested orders",
      },
      {
        type: "feature",
        description:
          "Add, edit, or remove a single branch revenue target on Planning without a spreadsheet",
      },
      {
        type: "feature",
        description:
          "Click Planogram cards to list branches with a shelf plan, none yet, short of shelf max, or past MIL",
      },
      {
        type: "improvement",
        description:
          "Import forecast and Import planogram stay the way to update many branches at once; one-SKU edits still use Open on a branch",
      },
      {
        type: "improvement",
        description:
          "Opening a branch stays in Planogram, Back returns you to the list, and unused checkboxes are gone from the branch and SKU tables",
      },
      {
        type: "fix",
        description:
          "Forecast period stays as Dec-25 when you download or import the template — Excel no longer turns it into a calendar date",
      },
    ],
  },
  {
    version: "0.35.2",
    date: "2026-09-09",
    releasedAt: "2026-09-09T11:55:00+08:00",
    title: "Full names in the sidebar",
    highlights: [
      "Long menu names wrap onto a second line, so labels like Planning & Forecast stay readable instead of being cut off",
      "Section names such as Operations & Planning and Locations & Facilities stay left-aligned when they wrap",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Sidebar menu names wrap so the full label stays visible, including next to a New badge",
      },
      {
        type: "fix",
        description:
          "Wrapped section names in Settings stay left-aligned instead of sitting in the middle of the row",
      },
    ],
  },
  {
    version: "0.35.1",
    date: "2026-09-09",
    releasedAt: "2026-09-09T10:05:00+08:00",
    title: "Clearer branch SAP code on import templates",
    highlights: [
      "Planogram, Planning, and Branches download templates now label the branch column as branch SAP code, so it is not mixed up with a product code",
      "Spreadsheets you already filled with the old header still upload as before",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Download templates for Planogram, Planning, and Branches use branch SAP code as the column name so people know which code to fill in — older files still upload as before",
      },
    ],
  },
  {
    version: "0.35.0",
    date: "2026-09-08",
    releasedAt: "2026-09-08T14:45:00+08:00",
    title: "Official Forecast template",
    highlights: [
      "Settings → Planning now has the same Download template flow as Models, Branches, and Planogram — one spreadsheet for the planning period, branch SAP code, and revenue target",
      "The download is filled with your current period targets so you can edit and send it back",
      "Upload shows what will be added or changed before you apply; branches you leave out stay as they are",
      "The old wide BRS file is no longer used on Planning — shelf max and MIL stay on Planogram",
      "Adding a model on a branch planogram tells you if Allowed models is empty, with a shortcut to open that list",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Download a Forecast template from Settings → Planning, fill the period, branch SAP code, and revenue target, then upload to preview and apply",
      },
      {
        type: "feature",
        description:
          "When a branch has no allowed models, Add model explains that and offers Open Allowed models instead of loading an empty list",
      },
      {
        type: "improvement",
        description:
          "The Forecast template lists your current period targets so you start from live data, and includes branch names for reading (they are ignored on upload)",
      },
      {
        type: "improvement",
        description:
          "Add model only offers active SKUs already on Allowed models — it does not add products to that list for you",
      },
      {
        type: "fix",
        description:
          "The old BRS spreadsheet is no longer accepted on Planning, so the wrong file cannot overwrite revenue targets or shelf plans",
      },
    ],
  },
  {
    version: "0.34.0",
    date: "2026-09-08",
    releasedAt: "2026-09-08T13:30:00+08:00",
    title: "Official Planogram template",
    highlights: [
      "Settings → Planogram now has the same Download template flow as Models and Branches — one spreadsheet for branch SAP code, SKU, shelf max, and MIL days",
      "The download is filled with your current planogram rows so you can edit and send it back",
      "Upload shows what will be added or changed before you apply; rows you leave out stay as they are",
      "The old wide BRS file is no longer used on Planogram — keep that file for Planning → Import forecast",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Download a Planogram template from Settings → Planogram, fill branch SAP code, SKU, shelf max, and MIL days, then upload to preview and apply",
      },
      {
        type: "improvement",
        description:
          "The template lists your current shelf plan so you start from live data, and blank MIL days default to 30",
      },
      {
        type: "fix",
        description:
          "The old BRS spreadsheet is no longer accepted on Planogram, so the wrong file cannot overwrite shelf plans",
      },
    ],
  },
  {
    version: "0.33.0",
    date: "2026-09-01",
    releasedAt: "2026-09-01T15:30:00+08:00",
    title: "SAP master data keeps itself up to date",
    highlights: [
      "Branches, warehouses, customers, product models, and serial numbers now sync from SAP on their own, all day — nobody has to remember to press the button",
      "Big syncs pick up where they left off instead of starting over, so serial numbers finish on their own over several rounds",
      "Every sync now goes back over its records regularly, so a change made in SAP is picked up even on records that came in long ago",
      "Sync messages show how far along you are, how many rows were skipped, and why",
      "Skipped rows are grouped by reason with a few examples instead of one long list",
      "Two SAP customers sharing the same name both come in now, instead of one being turned away",
      '"Sync from SAP" refreshes the page as results land, and no longer gets stuck spinning if you navigate away',
    ],
    changes: [
      {
        type: "feature",
        description:
          "SAP master data syncs automatically in the background, so branches, warehouses, customers, product models, and serial numbers stay current without anyone starting a sync",
      },
      {
        type: "feature",
        description:
          "Long syncs remember their place and continue from there on the next round, so even very large serial number lists complete without being babysat",
      },
      {
        type: "feature",
        description:
          "Sync messages now show progress through the current pass — how many rows have been read out of the total in SAP",
      },
      {
        type: "improvement",
        description:
          "Every sync repeats its pass once it reaches the end, so edits made in SAP to older records are picked up instead of being missed forever",
      },
      {
        type: "improvement",
        description:
          'Skipped rows now appear in the sync summary, not only in the report, so a run that applied nothing explains itself instead of reading as "nothing to do"',
      },
      {
        type: "improvement",
        description:
          "The sync report groups skipped rows by reason with a sample of the records affected, rather than listing thousands of rows saying the same thing",
      },
      {
        type: "improvement",
        description:
          "Customers are matched on their SAP code instead of their name, so several SAP records sharing one company name all come through",
      },
      {
        type: "improvement",
        description:
          "The page refreshes as each part of a sync lands, so new records show up without a manual reload",
      },
      {
        type: "improvement",
        description:
          "Sync prompts and warnings clear themselves after a short while instead of sitting on screen until dismissed — the scheduled sync picks the work up either way",
      },
      {
        type: "fix",
        description:
          "A sync that never gets an answer back now stops on its own instead of spinning forever and blocking every later attempt until the page is reloaded",
      },
      {
        type: "fix",
        description:
          "Sync messages no longer carry over text or buttons from the previous run",
      },
      {
        type: "fix",
        description:
          "Serial number sync stops immediately with a clear message when no product models exist yet, instead of skipping every row one by one",
      },
      {
        type: "fix",
        description:
          "Forms, dialogs, and tables no longer flash the previous values for a moment when reopened or switched — the register form, edit user dialog, table filters, and page tabs all show the right state right away",
      },
    ],
  },
  {
    version: "0.32.1",
    date: "2026-08-31",
    releasedAt: "2026-08-31T14:00:00+08:00",
    title: "Faster imports and quicker sign-in",
    highlights: [
      "Branch, model, and Official Sales imports finish much faster on big files",
      "Your file is read once — later steps reuse it instead of uploading it again for every batch",
      "Process Official Sales keeps going through the whole queue on its own and reports one final summary",
      "Signing in and moving between pages feels quicker",
      "Sync from SAP no longer hangs forever when SAP stops responding",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Branch, model, and Official Sales imports apply in batches with far fewer repeated steps, so large workbooks finish in a fraction of the time",
      },
      {
        type: "improvement",
        description:
          "Imports remember the checked file between batches instead of re-uploading it each round, and quietly re-read it if that memory is lost",
      },
      {
        type: "improvement",
        description:
          "Process Official Sales continues through every pending row automatically and shows a single combined result at the end",
      },
      {
        type: "improvement",
        description:
          "Sign-in and page loads are faster thanks to lighter permission checks and closer-to-home hosting",
      },
      {
        type: "improvement",
        description:
          "Sync from SAP pulls larger pages and updates records side by side, so syncs finish sooner",
      },
      {
        type: "fix",
        description:
          "A stalled SAP connection now stops on its own instead of blocking the next sync until the system restarts",
      },
      {
        type: "fix",
        description:
          "Branch import preview no longer counts a branch as an update when its delivery schedule is unchanged",
      },
    ],
  },
  {
    version: "0.32.0",
    date: "2026-08-28",
    releasedAt: "2026-08-28T17:45:00+08:00",
    title: "Pull customers, models, and serial numbers from SAP",
    highlights: [
      "Sync from SAP on Customers, Product Models, and Serial Numbers brings the records straight in — no more manual adding",
      "SAP is the source of truth for these, so new customers and models are created by the sync",
      "Each sync reports what was created, updated, already up to date, skipped (with the reason), and what exists here but not in SAP",
      "Records missing from SAP are only reported, never deleted or switched off for you",
      "Customers blocked or frozen in SAP come in as inactive",
      "The sync keeps running if you leave the page, and it tells you when it is done",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Sync from SAP on the Customers, Product Models, and Serial Numbers pages pulls master data in one click",
      },
      {
        type: "feature",
        description:
          "Every sync ends with a report of created, updated, unchanged, skipped, and not-in-SAP records so you can see exactly what changed",
      },
      {
        type: "improvement",
        description:
          "Manual Add for customers and product models is retired — SAP owns those records now, while imports stay available",
      },
      {
        type: "improvement",
        description:
          "Only real SAP customers are pulled in; suppliers and leads are left out, and blocked or frozen customers arrive as inactive",
      },
      {
        type: "fix",
        description:
          "A customer whose SAP name is already used by another record is skipped with a clear reason instead of failing the sync",
      },
    ],
  },
  {
    version: "0.31.3",
    date: "2026-08-11",
    releasedAt: "2026-08-11T19:35:00+08:00",
    title: "Return the right serial on a package",
    highlights: [
      "Request return from each serial line — Process Return shows that model and SN",
      "Full serial numbers stay readable in sale details",
      "Same Invoice shows the original TRN number and date to double-check",
      "Dealer Initiated returns still need Team Leader after CS; other types go Approved after CS",
      "Completing a return or replacement only changes the selected serial — other units on the package stay put",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Request return per serial line so multi-unit packages target the right SN from Process Return through complete",
      },
      {
        type: "feature",
        description:
          "Same Invoice shows the original transaction number and date as read-only checks before you pick the replacement unit",
      },
      {
        type: "improvement",
        description:
          "Dealer Initiated Return / Replacement still needs Team Leader approve after CS; other document types move straight to Approved after CS evaluate",
      },
      {
        type: "improvement",
        description:
          "Sale details show the full serial number without cutting it off in a narrow column",
      },
      {
        type: "fix",
        description:
          "Finishing a return or replacement no longer rewrites other serials on the same package",
      },
    ],
  },
  {
    version: "0.31.2",
    date: "2026-08-11",
    releasedAt: "2026-08-11T18:05:00+08:00",
    title: "Sales list stays on sold lines",
    highlights: [
      "Sales shows Sold, Official Sold, and TO FOLLOW only",
      "Pending TL, Approved, Rejected, Closed, and similar return statuses stay under Returns / Replacement",
      "Sales totals match the filtered list",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Sales list and summary cards focus on Sold, Official Sold, and TO FOLLOW so the page stays a sales ledger",
      },
      {
        type: "fix",
        description:
          "Return and replacement workflow statuses no longer appear mixed into the Sales table",
      },
    ],
  },
  {
    version: "0.31.1",
    date: "2026-08-11",
    releasedAt: "2026-08-11T17:57:00+08:00",
    title: "Service Return and Replacement on Service Returns",
    highlights: [
      "Service Return and Service Replacement requests now show under the Service Returns tab",
      "Process Return asks for service details when you pick Service Replacement",
      "Branch Returns stays focused on regular branch return types",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Service Return and Service Replacement requests appear under Service Returns alongside service center sales returns",
      },
      {
        type: "improvement",
        description:
          "Process Return shows service fields when you choose Service Replacement, same as Service Return",
      },
      {
        type: "fix",
        description:
          "Branch Returns no longer lists Service Return or Service Replacement requests",
      },
    ],
  },
  {
    version: "0.31.0",
    date: "2026-08-11",
    releasedAt: "2026-08-11T17:15:00+08:00",
    title: "SAP stays connected for your company",
    highlights: [
      "After you Connect to SAP, the link stays Connected when you refresh the page — until it expires or you Logout",
      "Everyone in your company shares one live SAP connection for the active setup, so the team is not logged in separately",
      "Test connection still only checks the link and does not keep a session",
    ],
    changes: [
      {
        type: "feature",
        description:
          "SAP stays connected for your company after refresh so the whole team shares one live link",
      },
      {
        type: "improvement",
        description:
          "Session status explains the shared company connection and that Test connection does not keep a session",
      },
    ],
  },
  {
    version: "0.30.0",
    date: "2026-08-11",
    releasedAt: "2026-08-11T16:45:00+08:00",
    title: "Warehouses select all & bulk delete",
    highlights: [
      "On Warehouses setup, the header checkbox selects or clears all warehouses that match your search — not just the current page",
      "When warehouses are selected, Delete selected removes them in one step after you confirm",
      "Warehouses that still have AORs, pull-outs, or stock are left alone, with a clear message for what could not be removed",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Warehouses setup supports Select all for matching rows and Delete selected to remove several warehouses at once",
      },
      {
        type: "improvement",
        description:
          "Bulk delete asks for confirmation and skips warehouses that still have links or stock, so you can clean up safely",
      },
      {
        type: "fix",
        description:
          "Select all on Warehouses now stays in sync with the full filtered list so the header checkbox no longer stops short of every matching row",
      },
    ],
  },
  {
    version: "0.29.0",
    date: "2026-08-11",
    releasedAt: "2026-08-11T15:45:00+08:00",
    title: "Process Return & Replacement finishing",
    highlights: [
      "Request return now opens Process Return — document type, STK or DEF, problem descriptions, then Return or Replacement",
      "Service Return document types show service center and related fields when needed",
      "ATR/ODRF PDF is created when you submit and can be downloaded from Branch Returns",
      "Approved returns put units back as Stock or Defective at the selling branch; replacements update the same invoice or open a new sale",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Process Return from Sales details captures document type, stock status, problems, and Return or Replacement before CS evaluation",
      },
      {
        type: "feature",
        description:
          "Service Return extras appear when the document type is Service Return, including service center and related fields",
      },
      {
        type: "feature",
        description:
          "Submitting Process Return generates an ATR/ODRF PDF you can download from the Branch Returns list",
      },
      {
        type: "feature",
        description:
          "Approved Replacement can finish on the same invoice (swap model and serial) or create a new sale with the replacement unit, then close the original ATR",
      },
      {
        type: "improvement",
        description:
          "Branch Returns shows report-friendly columns (status, document type, type, serials, problem, and more) plus clear Return / Replacement actions",
      },
      {
        type: "improvement",
        description:
          "Restoring an approved Return puts units back as Stock or Defective at the selling branch, with serial number history recorded",
      },
      {
        type: "fix",
        description:
          "Return and replacement help text, tutorials, and module guides match the new Process Return flow",
      },
    ],
  },
  {
    version: "0.28.0",
    date: "2026-08-11",
    releasedAt: "2026-08-11T14:55:00+08:00",
    title: "Returns / Replacement module & tenant Permissions access",
    highlights: [
      "Returns / Replacement is its own menu next to Sales, with Branch Returns, Service Returns, and Approvals",
      "Roles can grant Branch Returns, Service Returns, and Approvals separately — or View all Returns tabs for full access; older Sales and Service Center return permissions still work",
      "Tenant Super Admins can open Permissions under Access & Security, browse the access catalog, and manage who can do what via Roles",
      "Super Admins can see built-in system roles on Roles and adjust what each one can access — renaming and deleting those roles stay locked",
      "Official Sales ADD fills model price from the price list for the model, package, and sale date — including when an existing sold line is marked Official Sold — and uses the latest price when no period matches that date",
      "Sales loading screen no longer shows a Returns tab — Returns is only under Returns / Replacement",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Returns / Replacement is now a separate module from Sales, with Branch Returns, Service Returns, and Approvals tabs so teams can finish ATRs in one place",
      },
      {
        type: "feature",
        description:
          "Roles can grant Branch Returns, Service Returns, and Approvals access separately (Approvals follows evaluate / approve / complete); View all Returns tabs still opens everything; existing Sales and Service Center return permissions continue to work",
      },
      {
        type: "feature",
        description:
          "Tenant Super Admins can open Permissions and manage access — browse the catalog, then assign what people can do under Roles or the Permission matrix",
      },
      {
        type: "feature",
        description:
          "Super Admins can see built-in system roles on Settings → Roles (and the Permission matrix) and adjust their access; renaming and deleting those roles stay locked",
      },
      {
        type: "fix",
        description:
          "Official Sales ADD now fills model price from the price list for the model, package, and sale date — including when an existing sold line is marked Official Sold — and uses the latest price when no period matches that date",
      },
      {
        type: "fix",
        description:
          "Sales no longer flashes a Returns tab while the page is loading — open Returns / Replacement for ATRs",
      },
    ],
  },
  {
    version: "0.27.3",
    date: "2026-08-11",
    releasedAt: "2026-08-11T14:05:00+08:00",
    title: "Clearer transfer and Official Sales guidance",
    highlights: [
      "Help shows the updated transfer path: requesting branch, Team Leader approval, releasing branch, then receive",
      "Official Sales is explained in Help alongside Sales & ATR so Accounting knows when to use each path",
      "Flow by role tabs in Help scroll sideways when they don’t all fit, so every process stays reachable",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Help & Support now walks through the finished transfer flow and how Official Sales connects to Sales & ATR for Official Sold — without mixing it up with ATR returns",
      },
      {
        type: "fix",
        description:
          "On Help & Support, Flow by role tabs scroll horizontally with a visible scrollbar when the row is too wide — so Roles and other processes stay easy to open",
      },
    ],
  },
  {
    version: "0.27.2",
    date: "2026-08-11",
    releasedAt: "2026-08-11T13:35:00+08:00",
    title: "Smoother Sales and Returns tab switching",
    highlights: [
      "Switching between Sales and Returns on Sales & ATR shows a table placeholder while the list loads",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Clicking Sales or Returns now shows a familiar table loading placeholder instead of a blank gap or the previous list flashing",
      },
    ],
  },
  {
    version: "0.27.1",
    date: "2026-08-11",
    releasedAt: "2026-08-11T13:25:00+08:00",
    title: "Search suggestions stay above table headers",
    highlights: [
      "Table search suggestions no longer hide behind column headers on Sales & Returns and Official Sales",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Typing in a table search box shows matching suggestions clearly above the sticky column headers instead of slipping underneath",
      },
    ],
  },
  {
    version: "0.27.0",
    date: "2026-08-11",
    releasedAt: "2026-08-11T13:10:00+08:00",
    title: "Sale header edit for Accounting",
    highlights: [
      "Accounting can correct sale transaction headers from Sales & ATR",
      "Sale line Edit appears only while the serial is still TO-FOLLOW",
      "Edit header stays hidden once a sale is Official Sold",
      "Roles can grant Edit sales transaction headers under Sales permissions",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Accounting (and roles with the new permission) can edit sale headers — transaction number, branch, date, customer, payment, delivery, proof, reserved, and related fields",
      },
      {
        type: "feature",
        description:
          "Sales list shows Edit next to View details for TO-FOLLOW rows when you can update headers",
      },
      {
        type: "improvement",
        description:
          "In sale details, line Edit is limited to TO-FOLLOW serials so completed units stay locked",
      },
      {
        type: "improvement",
        description:
          "Edit header is hidden for Official Sold sales, and those headers cannot be changed",
      },
      {
        type: "improvement",
        description:
          "Edit transaction header dialog spacing is clearer, with a form-shaped loading placeholder while fields load",
      },
    ],
  },
  {
    version: "0.26.0",
    date: "2026-08-11",
    releasedAt: "2026-08-11T12:00:00+08:00",
    title: "Warehouse stock serial list",
    highlights: [
      "Browse warehouse serial numbers from Inventory → Warehouse stock",
      "Open the same list from Settings → Warehouses → Stock, optionally filtered to one warehouse",
      "Filter by warehouse, location, or search by serial / SKU — read-only for now",
      "Sidebar menus are grouped in a clearer day-to-day order — Orders, Sales & Returns, Logistics, then Inventory",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Inventory → Warehouse stock shows serials held in warehouses, separate from branch Stock units",
      },
      {
        type: "feature",
        description:
          "Settings → Warehouses adds a Stock tab and per-warehouse Stock links to the same list",
      },
      {
        type: "improvement",
        description:
          "Warehouse and location filters plus serial/SKU search make it easier to find units before branch delivery",
      },
      {
        type: "improvement",
        description:
          "Clear empty-state guidance when warehouse stock has not been loaded yet",
      },
      {
        type: "improvement",
        description:
          "On Settings → Warehouses → Stock, search the warehouse list by code or name to open stock faster",
      },
      {
        type: "improvement",
        description:
          "Warehouse locations are clearer when expanded — structured list, labeled add form, and a friendly empty state",
      },
      {
        type: "improvement",
        description:
          "The sidebar follows a clearer workflow order: Orders, Sales & Returns, Logistics, Inventory, Reports, and Audit Logs — with AORs first under Settings → Operations & Planning",
      },
    ],
  },
  {
    version: "0.25.3",
    date: "2026-08-11",
    releasedAt: "2026-08-11T11:30:00+08:00",
    title: "Branch transaction numbers and pull-out rules",
    highlights: [
      "The same SI or Trans No. can be used on different branches — each branch keeps its own sequence",
      "Official Sales ADD is blocked when a unit is For pull-out or already in a pull-out workflow",
      "Process owners can review which of the 45 Process Flow steps are covered, partial, or not yet in ISMS",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Sales and Official Sales allow the same transaction number on different branches within your company",
      },
      {
        type: "improvement",
        description:
          "Official Sales ADD now stops with a clear message when inventory is on pull-out hold instead of recording a sale",
      },
      {
        type: "improvement",
        description:
          "A Process Flow coverage guide lists steps 1–45 as covered, partial, or missing so teams can prioritize next work",
      },
      {
        type: "fix",
        description:
          "Transaction number checks in Sales & ATR are scoped to the selected branch so duplicates on other branches no longer block encode",
      },
    ],
  },
  {
    version: "0.25.2",
    date: "2026-08-11",
    releasedAt: "2026-08-11T09:15:00+08:00",
    title: "Returns tab access control",
    highlights: [
      "Who can open the Returns tab is now a separate setting from who can request, evaluate, approve, or complete a return",
      "People with only Returns access land on Returns; people without it stay on Sales",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Roles can grant View returns so the Returns tab is visible without giving return workflow actions",
      },
      {
        type: "improvement",
        description:
          "Sales & ATR shows only the tabs your role allows, and opens the right one by default",
      },
    ],
  },
  {
    version: "0.25.1",
    date: "2026-08-11",
    releasedAt: "2026-08-11T08:50:00+08:00",
    title: "Demo warehouse stock for Official Sales",
    highlights: [
      "Demo environments now include a few warehouse serials so you can try Official Sales WHSE_ADD without waiting on a live warehouse feed",
      "Download Template’s WHSE_ADD sample uses a real demo serial and Western Makati as Branch Sold",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Demo warehouse serials are available for Official Sales WHSE_ADD testing (after a full or warehouse seed)",
      },
      {
        type: "improvement",
        description:
          "Official Sales template WHSE_ADD sample matches the demo warehouse serial and Makati branch",
      },
      {
        type: "improvement",
        description:
          "Returns tab ACTIONS matches Sales — only View details; return steps stay in sale details",
      },
      {
        type: "improvement",
        description:
          "Returns tab adds Show all columns / Fewer columns like Sales — amount, ATR, and notes when you need them",
      },
    ],
  },
  {
    version: "0.25.0",
    date: "2026-08-11",
    releasedAt: "2026-08-11T08:45:00+08:00",
    title: "Sales Returns tab",
    highlights: [
      "Sales & ATR now has Sales and Returns tabs so return requests have their own list",
      "Returns shows status badges for each request in the ATR pipeline",
      "Start a return the same way as before — from a sale’s View details",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Sales & ATR adds a Returns tab with a full ledger of return requests and status badges",
      },
      {
        type: "improvement",
        description:
          "Return workflow steps are available from sale View details when your role allows",
      },
    ],
  },
  {
    version: "0.24.1",
    date: "2026-08-11",
    releasedAt: "2026-08-11T08:30:00+08:00",
    title: "Official Sales process reliability",
    highlights: [
      "Stock moves from Official Sales (warehouse pull-in and branch conflicts) show up in Serial Number Logs",
      "When some rows fail during Process, the summary lists the failed serials and their errors",
      "Re-processing a serial that is already Official Sold now succeeds instead of failing",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Serial Number Logs now show Official Sales stock adjustments alongside ADD, DEL, and warehouse ADD",
      },
      {
        type: "improvement",
        description:
          "Process Official Sales summarizes failed serials in the result message while keeping each row’s own status",
      },
      {
        type: "fix",
        description:
          "ADD on a serial that is already Official Sold is treated as a successful no-op instead of an error",
      },
    ],
  },
  {
    version: "0.24.0",
    date: "2026-08-07",
    releasedAt: "2026-08-07T18:20:00+08:00",
    title: "Sales overview on the Dashboard",
    highlights: [
      "People with Sales & ATR access now see a Sales overview on the Dashboard — this month’s sales and amount, open ATR, and returns in progress",
      "Charts show sale status mix and the ATR / return pipeline; rankings highlight top branches and models for the month",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Dashboard Sales overview shows this month’s sales KPIs, sale status mix, ATR and return pipeline, and top branches and models for people who can open Sales & ATR",
      },
    ],
  },
  {
    version: "0.23.5",
    date: "2026-08-07",
    releasedAt: "2026-08-07T18:00:00+08:00",
    title: "Serial Number Logs keep original registration branch",
    highlights: [
      "Registered events in Serial Number Logs keep the original branch even after stock moves or Official Sales deletes",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Serial Number Logs Registered location no longer follows the live inventory branch after transfers or Official Sales moves",
      },
    ],
  },
  {
    version: "0.23.4",
    date: "2026-08-07",
    releasedAt: "2026-08-07T17:50:00+08:00",
    title: "Alternate branch filter clears on dealer change",
    highlights: [
      "Changing Filter by dealer now clears the previous alternate branch picks and selects the new dealer’s branches",
      "Clearing Filter by dealer restores the original alternate branch picks",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Filter by dealer on add/edit branch replaces alternate branch selections instead of stacking dealers together",
      },
      {
        type: "improvement",
        description:
          "Clearing Filter by dealer restores the branch’s original alternate picks instead of leaving the last auto-select",
      },
    ],
  },
  {
    version: "0.23.3",
    date: "2026-08-07",
    releasedAt: "2026-08-07T17:45:00+08:00",
    title: "Official Sales delete restore and sale details",
    highlights: [
      "Deleting an Official Sales row puts the unit back in stock at the branch where it was sold",
      "Adding Official Sales now carries package, brand, sale amount, and model price into Sales & ATR",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Official Sales ADD and warehouse add now fill package, brand, sale amount, and model price on the sales line so Sales & ATR matches the upload",
      },
      {
        type: "improvement",
        description:
          "Official Sales delete restores stock at the sold branch instead of the earlier delivery branch",
      },
      {
        type: "fix",
        description:
          "Unknown package or brand names in an Official Sales upload now show a clear error instead of saving blank values",
      },
    ],
  },
  {
    version: "0.23.2",
    date: "2026-08-07",
    releasedAt: "2026-08-07T17:35:00+08:00",
    title: "Easier alternate branch picking by dealer",
    highlights: [
      "When adding or editing a branch, use Filter by dealer to find and select alternate branches",
      "The main Dealer field only sets who owns the branch — it no longer drives alternate picks",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Add or edit branch now has a Filter by dealer control for alternate branches (lists and selects that dealer’s branches)",
      },
      {
        type: "improvement",
        description:
          "Changing the main Dealer no longer changes which alternate branches are listed or selected",
      },
    ],
  },
  {
    version: "0.23.1",
    date: "2026-08-07",
    releasedAt: "2026-08-07T17:30:00+08:00",
    title: "Smoother large Branch and Models imports",
    highlights: [
      "Large Branch and Models imports show a progress bar while they run",
      "Imports show time remaining and remind you to keep the page open",
      "Finished import totals now match what the preview said would change",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Branch and Models import now show real progress while applying large files",
      },
      {
        type: "improvement",
        description:
          "While importing, you see an estimated time left and a reminder not to refresh or close the page",
      },
      {
        type: "improvement",
        description:
          "Import dialogs use shorter help text so the preview stays easier to scan",
      },
      {
        type: "fix",
        description:
          "Large Branch and Models imports no longer time out or crash the page mid-apply",
      },
      {
        type: "fix",
        description:
          "Branch import success totals now match the preview create and update counts for the whole file",
      },
    ],
  },
  {
    version: "0.23.0",
    date: "2026-08-07",
    releasedAt: "2026-08-07T16:55:00+08:00",
    title: "Bulk import for product models",
    highlights: [
      "Download a Models template and upload it to add or update many SKUs at once",
      "New codes are created; existing ones are updated when details change",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Master data Models adds Import with Download template and upload preview — new SKUs are created and existing ones are updated when values differ",
      },
    ],
  },
  {
    version: "0.22.0",
    date: "2026-08-07",
    releasedAt: "2026-08-07T16:40:00+08:00",
    title: "Series and Categories in Master data",
    highlights: [
      "Model-linked product groups now appear as Series in Master data",
      "Categories is available as its own empty list for your own product classification",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Master data Products adds Series (linked to models) and a separate Categories list you can manage on its own",
      },
      {
        type: "improvement",
        description:
          "Models, planogram, and forecast imports keep using the same series values under the Series name",
      },
    ],
  },
  {
    version: "0.21.0",
    date: "2026-08-07",
    releasedAt: "2026-08-07T16:15:00+08:00",
    title: "Ordering locks by module",
    highlights: [
      "Choose which order modules company locked days and daily hours apply to",
      "Defaults to Manual orders so Special and Auto replenish stay open unless you include them",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Ordering policy adds Applies to checkboxes (Manual, Special, Auto replenish) shared by weekday and daily time locks",
      },
      {
        type: "improvement",
        description:
          "Lock messages name the order module when company policy blocks create, submit, or approve",
      },
    ],
  },
  {
    version: "0.20.8",
    date: "2026-08-07",
    releasedAt: "2026-08-07T15:55:00+08:00",
    title: "Richer branch forms and import",
    highlights: [
      "Add and Edit branch put SAP code beside name, with Active/Inactive as an on/off switch",
      "Alternate branches follow the Dealer you pick at the top — no second dealer filter",
      "Branch import download includes dealer, warehouse, geo, alternates, and schedule columns — without an Allowed Models sheet",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Choosing a dealer lists and can select that dealer’s active branches as alternates (same idea as AOR)",
      },
      {
        type: "feature",
        description:
          "Branch import template covers the full branch form (dealer, warehouse, areas, alternates, delivery schedule) and applies those fields on upload",
      },
      {
        type: "improvement",
        description:
          "SAP code and name sit on one row; status is an Active/Inactive switch; Add and Edit dialogs stay wider for denser forms",
      },
      {
        type: "improvement",
        description:
          "Import download is a single Branches sheet; older files with Allowed Models still work if you upload them",
      },
      {
        type: "fix",
        description:
          "Removed the duplicate dealer filter under alternate branches — the main Dealer field drives the list",
      },
    ],
  },
  {
    version: "0.20.7",
    date: "2026-08-07",
    releasedAt: "2026-08-07T15:40:00+08:00",
    title: "Stock units show Stock only",
    highlights: [
      "Stock units lists Stock (STK) units only — Sold, Official Sold, and in-transit stay in Sales or Logistics",
      "The status filter is removed from Stock units so the list stays focused on on-hand stock",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Stock units shows Stock (STK) only; other statuses belong in Sales & Returns or Logistics",
      },
      {
        type: "improvement",
        description:
          "Status filter control removed from the Stock units toolbar",
      },
    ],
  },
  {
    version: "0.20.6",
    date: "2026-08-07",
    releasedAt: "2026-08-07T15:35:00+08:00",
    title: "Pickers stay inside dialogs",
    highlights: [
      "Model and other searchable lists stay within the dialog — long names wrap instead of spilling off the side",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Searchable pickers no longer overflow past Add Line Items and other dialogs; full names still show by wrapping",
      },
    ],
  },
  {
    version: "0.20.4",
    date: "2026-08-07",
    releasedAt: "2026-08-07T15:25:00+08:00",
    title: "Full model names in pickers",
    highlights: [
      "Model and other searchable pickers show the full name instead of cutting it off with …",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Searchable pickers (like Model on Add Line Items) show the full name instead of truncating with …",
      },
    ],
  },
  {
    version: "0.20.3",
    date: "2026-08-07",
    releasedAt: "2026-08-07T14:45:00+08:00",
    title: "Price lists hover cue",
    highlights: [
      "Price list cards show a hand cursor on hover so it’s clearer they’re clickable",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Price list cards show a hand cursor when you hover over them",
      },
    ],
  },
  {
    version: "0.20.2",
    date: "2026-08-07",
    releasedAt: "2026-08-07T14:15:00+08:00",
    title: "Official Sales cleanup & activity trail",
    highlights: [
      "Remove TO-FOLLOW placeholder lines from Official Sales when the real serial is not needed",
      "Sales & ATR no longer shows Delete on TO-FOLLOW rows — clean those up from Official Sales instead",
      "Serial Number Logs keep every Official Sales ADD, DEL, and WHSE_ADD as its own history row — including after corrections",
      "Each Official Sales log clearly shows the Action Key (ADD, DEL, or WHSE_ADD)",
      "Rows already marked Official Sold now show as Error instead of Success when you process them again",
      "Official Sales delete confirms which branch stock returned to after removing a sold line",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Delete TO-FOLLOW placeholder lines from Official Sales without moving stock",
      },
      {
        type: "feature",
        description:
          "Serial Number Logs keep every Official Sales ADD, DEL, and WHSE_ADD so ADD→DEL→ADD cycles stay visible",
      },
      {
        type: "improvement",
        description:
          "Official Sales rows in Serial Number Logs show the Action Key (ADD, DEL, WHSE_ADD) in the event and status",
      },
      {
        type: "improvement",
        description:
          "Official Sales delete messaging shows where stock was restored after removing a sold line",
      },
      {
        type: "improvement",
        description:
          "Sales & ATR list no longer shows Delete on TO-FOLLOW rows; cleanup stays in Official Sales",
      },
      {
        type: "fix",
        description:
          "Processing an already Official Sold row marks the staging line as Error instead of Success",
      },
      {
        type: "fix",
        description:
          "Successful Official Sales ADD paths that previously skipped history now appear in Serial Number Logs",
      },
    ],
  },
  {
    version: "0.20.1",
    date: "2026-08-07",
    releasedAt: "2026-08-07T14:02:00+08:00",
    title: "Clearer Sales & ATR list",
    highlights: [
      "ID and transaction number stay visible while you scroll the Sales & ATR table sideways",
      "Transaction numbers show branch, brand, and model underneath for quicker scanning",
      "Use Show all columns for package, brand, model, and model price — or Fewer columns for a compact list",
      "Sales & Official Sales remember whether you prefer full or compact columns next time you visit",
      "Rows alternate shading so long lists are easier to scan",
      "Empty search results show a clear message instead of a blank table",
      "Save Transaction and Back sit on the right when encoding a new sale",
      "Add Line Items fields use a clear white background against the set panels",
      "Select line items (or Select all) and delete them in one step when encoding a sale",
      "Line items show a # index so each set is easy to count",
    ],
    changes: [
      {
        type: "feature",
        description:
          "New sale line items support Select all and Delete selected so you can remove several rows at once",
      },
      {
        type: "improvement",
        description:
          "New sale line items show a # column for quick row numbering",
      },
      {
        type: "improvement",
        description:
          "Sales & ATR freezes ID and TRN NO. while scrolling sideways, matching Official Sales",
      },
      {
        type: "improvement",
        description:
          "Sales & ATR transaction numbers show helpful branch, brand, and model details underneath in the compact view",
      },
      {
        type: "improvement",
        description:
          "Sales & ATR toolbar adds Show all columns / Fewer columns so package, brand, model, and model price stay optional",
      },
      {
        type: "improvement",
        description:
          "Sales & Official Sales remember your Show all columns / Fewer columns choice for the next visit",
      },
      {
        type: "improvement",
        description:
          "Sales & ATR list is easier to scan with alternating row shading, denser spacing, and a clear empty-search message",
      },
      {
        type: "improvement",
        description:
          "New sale form places Back and Save Transaction on the right, with Save as the primary action",
      },
      {
        type: "improvement",
        description:
          "Text fields and dropdowns use a white background so they stay readable on shaded form panels",
      },
    ],
  },
  {
    version: "0.20.0",
    date: "2026-08-06",
    releasedAt: "2026-08-06T17:15:00+08:00",
    title: "Official Sales by Action Key",
    highlights: [
      "Official Sales now follows the Action Key on each row — ADD, warehouse ADD, or delete — instead of guessing from stock status",
      "Processed rows mark units Official Sold; delete puts stock back so you can correct dealer files confidently",
      "Download Template includes sample rows for each Action Key, and the ? guide matches the new flow",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Official Sales process uses Action Key: ADD for branch official sales, WHSE_ADD when the serial is still in the warehouse, and DEL to reverse an official or sold line and restore stock",
      },
      {
        type: "feature",
        description:
          "Units processed as official sales show as Official Sold — separate from everyday Sold / Reserved on Sales & ATR",
      },
      {
        type: "improvement",
        description:
          "Staging results spell out the path taken (for example Official Sold or stock restored), and the template plus quick guide show ADD, DEL, and WHSE_ADD",
      },
      {
        type: "improvement",
        description:
          "Branch name on the file must match a real branch; transaction number from the file is kept when present",
      },
      {
        type: "fix",
        description:
          "UPD on the file no longer pretends to process — you get a clear message to edit that sale under Sales instead",
      },
    ],
  },
  {
    version: "0.19.7",
    date: "2026-08-06",
    releasedAt: "2026-08-06T17:05:00+08:00",
    title: "Cleaner sales encode details",
    highlights: [
      "When adding package line items, pick promo type once above the sets — it applies to every serial",
      "SI/Trans no is no longer a separate field; transaction number is enough",
      "Edit a package set to fix serials or other details; delete removes the whole package set after confirm",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Transaction details can be edited — opens Add Line Items again with the package sets filled in so you can correct serials and other fields",
      },
      {
        type: "improvement",
        description:
          "Promo type on Add Line Items sits above the sets and applies to all serials in the package instead of being chosen per set",
      },
      {
        type: "improvement",
        description:
          "New sales transaction no longer asks for SI/Trans no separately — it follows the transaction number",
      },
      {
        type: "improvement",
        description:
          "Deleting a detail asks for confirmation and removes the entire package set (all serials), not just one line",
      },
    ],
  },
  {
    version: "0.19.6",
    date: "2026-08-04",
    releasedAt: "2026-08-04T19:30:00+08:00",
    title: "Official Sales quick guide",
    highlights: [
      "Official Sales has a ? quick guide beside the page title",
      "Learn download, upload, review, process, view details, and delete in one short walkthrough",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Official Sales shows a quick guide (?) next to the title covering template download, upload, staging review, process pending, view details, delete, and show all columns",
      },
    ],
  },
  {
    version: "0.19.5",
    date: "2026-08-04",
    releasedAt: "2026-08-04T19:20:00+08:00",
    title: "Official Sales progress popup",
    highlights: [
      "Upload, Process, and Download Template open a progress window with a live step checklist",
      "You can follow each step with checkmarks; errors stay open so you can read what failed",
      "Toolbar spinners still show while work runs, and row selection stays responsive",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Official Sales Upload, Process pending, and Download Template show a progress popup with a live timeline of steps",
      },
      {
        type: "improvement",
        description:
          "Successful Official Sales actions briefly show Done then close; failures stay open with a Close button",
      },
      {
        type: "improvement",
        description:
          "Process pending shows how many rows are being worked and the ok / failed counts when finished",
      },
    ],
  },
  {
    version: "0.19.4",
    date: "2026-08-04",
    releasedAt: "2026-08-04T19:10:00+08:00",
    title: "Clearer Official Sales action feedback",
    highlights: [
      "Download, Upload, Process, and Delete show a spinner so you know work is in progress",
      "Row checkboxes stay responsive while other actions run",
      "Processing many rows starts with a clear progress toast",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Official Sales staging buttons show loading feedback for download, upload, process, and delete without freezing the whole table",
      },
      {
        type: "improvement",
        description:
          "Selecting staging rows stays snappy while template download or other actions are running",
      },
      {
        type: "improvement",
        description:
          "Process pending shows how many rows are being worked on when you start",
      },
    ],
  },
  {
    version: "0.19.3",
    date: "2026-08-04",
    releasedAt: "2026-08-04T18:58:00+08:00",
    title: "Clearer Official Sales staging details",
    highlights: [
      "Staging View shows all sale fields in one clean two-column layout",
      "Long results are easier to read, with Process, Delete, and Close in the footer",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Official Sales staging details use one consistent layout for every field, with a clearer Result area and Process, Delete, and Close in the footer",
      },
    ],
  },
  {
    version: "0.19.2",
    date: "2026-08-04",
    releasedAt: "2026-08-04T18:45:00+08:00",
    title: "Official Sales staging View and mobile polish",
    highlights: [
      "Open any staging row with View to see full details, then Process or Delete when the row allows it",
      "Download Template sits next to search so Upload and Process stay as the main actions",
      "Staging table works more comfortably on phones with sideways scroll and a cleaner toolbar",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Official Sales Actions uses View to open a details window with Process and Delete for pending or failed rows",
      },
      {
        type: "improvement",
        description:
          "Download Template moves beside the search bar; Upload sales and Process pending stay on the right",
      },
      {
        type: "improvement",
        description:
          "Official Sales staging toolbar and table are easier to use on smaller screens",
      },
    ],
  },
  {
    version: "0.19.1",
    date: "2026-08-04",
    releasedAt: "2026-08-04T18:35:00+08:00",
    title: "Clearer Official Sales staging list",
    highlights: [
      "Official Sales staging opens with a shorter column set so rows are easier to scan",
      "Dealer, brand, and model show under the serial; use Show all columns when you need the full template",
      "Long result messages stay truncated until you hover for the full text",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Official Sales staging defaults to Serial, Branch, Date, SI/Trans No., Action, Status, and Result — with dealer details tucked under Serial",
      },
      {
        type: "improvement",
        description:
          "Show all columns reveals Dealer, Brand, Item/Model, Sale Amount, and Package when you need the full dealer template",
      },
      {
        type: "improvement",
        description:
          "Long Result messages truncate with a hover tip, and Serial stays visible while you scroll sideways",
      },
    ],
  },

  {
    version: "0.19.0",
    date: "2026-08-04",
    releasedAt: "2026-08-04T18:20:00+08:00",
    title: "Official Sales dealer template",
    highlights: [
      "Download Template matches the dealer spreadsheet — Dealer through Action Key with clear column colors",
      "Upload keeps Dealer, Brand, Item/Model, Sale Amount, and Package in the staging list",
      "Date and SI/Trans No. are preferred when both dealer and DR columns are filled",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Official Sales Download Template matches the dealer layout (Dealer, Brand, Branch Name, dates, serial, sale amount, package, Action Key) with colored headers",
      },
      {
        type: "feature",
        description:
          "Official Sales staging shows the same dealer columns so uploaded rows stay easy to review before Process",
      },
      {
        type: "improvement",
        description:
          "When both Date and DR Date (or SI/Trans No. and DR No.) are present, Official Sales uses Date and SI/Trans No. for processing",
      },
    ],
  },

  {
    version: "0.18.2",
    date: "2026-08-04",
    releasedAt: "2026-08-04T18:06:00+08:00",
    title: "What’s New shows date, time, and one NEW badge",
    highlights: [
      "What’s New shows the release date and ship time (for example 04.08.26 · 6:06pm)",
      "The NEW badge appears once on the latest release title — not on every change row",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "What’s New shows the release date and ship time above the update list",
      },
      {
        type: "fix",
        description:
          "What’s New shows NEW once on the latest release title — not on every Feature, Improvement, or Fix row",
      },
    ],
  },

  {
    version: "0.18.1",
    date: "2026-08-04",
    title: "Clearer Orders, Logistics, and dashboard reliability",
    highlights: [
      "Orders and Logistics only show actions for your step; View details is always available",
      "New orders stay limited to branches in your area so they show up in your list right away",
      "Accept delivery and dashboard activity cards work reliably again",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Sales and Orders lists include View details for the full transaction or approval history",
      },
      {
        type: "improvement",
        description:
          "Orders and Logistics row actions only show when it is your step",
      },
      {
        type: "improvement",
        description:
          "New orders stay limited to branches in your area so they show up in your list right away",
      },
      {
        type: "fix",
        description:
          "Accept delivery on Logistics works again for pending order deliveries",
      },
      {
        type: "fix",
        description:
          "Dashboard activity cards and Product Specialist order approvals work reliably again",
      },
    ],
  },

  {
    version: "0.18.0",
    date: "2026-08-04",
    title: "Sort any list by column headers",
    highlights: [
      "Click a column header on most list tables to sort ascending or descending",
      "Arrows show which column is active so you can find rows faster",
    ],
    changes: [
      {
        type: "feature",
        description:
          "List tables across Inventory, Orders, Sales, Logistics, Settings, Audit, and more support ascending or descending sort from the column headers",
      },
    ],
  },

  {
    version: "0.17.0",
    date: "2026-08-04",
    title: "Order Policy daily lock and new delivery cadences",
    highlights: [
      "Set company hours when nobody can place or approve orders (daily time lock, Manila time)",
      "Ordering frequency codes now include Daily and Three times a month for branch delivery cadence",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Order Policy can lock create, submit, and approve during daily company hours you choose (Manila time)",
      },
      {
        type: "feature",
        description:
          "Order Policy frequency codes can use Daily and Three times a month cadences (alongside existing weekly options)",
      },
    ],
  },

  {
    version: "0.16.0",
    date: "2026-08-04",
    title: "Official Sales accounting columns and staging cleanup",
    highlights: [
      "Official Sales template and staging use Trans Date, Trans #, Serial Number, Branch Sold, and Action",
      "SALE keeps Sold on the sale line; RETURN puts stock back without changing sale status",
      "Delete pending or failed staging rows — with a clear confirm dialog beside Process",
      "Select several pending or failed staging rows at once and delete them together",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Delete Official Sales staging rows that are still pending or failed — successfully processed rows stay protected",
      },
      {
        type: "improvement",
        description:
          "Official Sales template and staging use Trans Date, Trans #, Serial Number, Branch Sold, and Action (older Serial / DR DATE / DR NO files still upload)",
      },
      {
        type: "improvement",
        description:
          "Official Sales SALE keeps Sold on the sale line; RETURN restores stock without flipping sale status to Stock",
      },
      {
        type: "improvement",
        description:
          "Select multiple pending or failed Official Sales staging rows and delete them in one step",
      },
      {
        type: "improvement",
        description:
          "Official Sales Delete asks for confirmation in a dialog and sits as a clear button next to Process",
      },
    ],
  },

  {
    version: "0.15.1",
    date: "2026-08-04",
    title: "Sales encode polish and reliability",
    highlights: [
      "Attach multiple proof files and review them in a preview window",
      "Type the transaction number from your invoice when encoding a sale",
      "Model price fills from the latest price list — and stays at 0 when none exists",
      "TO FOLLOW saves reliably; returns show Pending TL and ask for a reason",
      "When you sell from another branch’s stock, the unit moves to the selling branch",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Sale Proof supports multiple photos or PDFs on one transaction",
      },
      {
        type: "feature",
        description:
          "Model price falls back to the most recent master price list when today’s period is missing, and stays locked at 0 when no list exists",
      },
      {
        type: "improvement",
        description:
          "Sale details opens proofs in a preview window with file list and next/previous — no need to leave the page",
      },
      {
        type: "improvement",
        description:
          "New sales lets you type the transaction number from your invoice",
      },
      {
        type: "improvement",
        description:
          "Sale details uses a clearer layout with return actions at the bottom and proof review from attachments",
      },
      {
        type: "improvement",
        description:
          "Serial number logs show Sales transaction with Inventory: Sold (or Reserved when reserved)",
      },
      {
        type: "fix",
        description:
          "When selling from another branch’s stock, the unit’s location moves to the branch that sold it",
      },
      {
        type: "fix",
        description:
          "Edit serial and completed returns correctly return stock to the original stock source",
      },
      {
        type: "fix",
        description:
          "Edit serial on Sales & ATR only lists stock units for that product model, plus TO FOLLOW",
      },
      {
        type: "fix",
        description:
          "Serial number activity logs open again when viewing sold items",
      },
      {
        type: "fix",
        description:
          "Saving a sale with TO FOLLOW no longer fails",
      },
      {
        type: "fix",
        description:
          "Branch stock source lists area locations with sellable stock, and serials come from that stock",
      },
      {
        type: "fix",
        description:
          "Model price fills from the master price list when you pick a model (including the latest prior period when today has no list)",
      },
      {
        type: "fix",
        description:
          "After a return is requested, Sales list status shows Pending TL instead of staying on TO FOLLOW",
      },
      {
        type: "fix",
        description:
          "Request return works again and asks for a return reason",
      },
      {
        type: "fix",
        description:
          "Sales proof attachments save and open correctly",
      },
    ],
  },

  {
    version: "0.15.0",
    date: "2026-08-04",
    title: "Sales status stays with the sale",
    highlights: [
      "Sales & ATR status stays with the sale — editing inventory no longer flips Sold to Stock",
      "Sales list shows one row per serial with clear status badges (including TO FOLLOW)",
      "Customize Sales & ATR return badge names and colors in Status settings",
      "Encode with TO FOLLOW when a serial is not available yet, then edit the sale later",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Sales encode offers TO FOLLOW when a serial is not available yet; use Edit on the sale row later to set or change the serial",
      },
      {
        type: "feature",
        description:
          "Settings → Status includes a Sales & ATR group to rename and recolor return and ATR badges",
      },
      {
        type: "improvement",
        description:
          "Sale details line table shows Status again (Sold, TO FOLLOW, return steps, and more)",
      },
      {
        type: "improvement",
        description:
          "Sales & ATR lists one row per serial; multi-unit sales share the same ID and transaction number",
      },
      {
        type: "improvement",
        description:
          "Sales return and ATR badges use names and colors from Status settings",
      },
      {
        type: "fix",
        description:
          "Sales & ATR status stays with the sale line and no longer changes when inventory status is edited",
      },
    ],
  },

  {
    version: "0.14.0",
    date: "2026-08-04",
    title: "Service center operations",
    highlights: [
      "New Service menu for service center inventory, sales & returns, orders, deliveries, and pull-outs",
      "Assign service centers in Areas of responsibility so people only see their sites",
      "Stock in, sell, order, accept deliveries, and pull out units on the service center ledger",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Service menu covers service center inventory, sales with returns, orders, deliveries, and pull-outs",
      },
      {
        type: "feature",
        description:
          "Areas of responsibility can assign service centers so Service screens stay scoped to each person",
      },
      {
        type: "feature",
        description:
          "Manual stock-in, sell from stock, order to delivery accept, and pull-outs update service center stock only",
      },
    ],
  },

  {
    version: "0.13.23",
    date: "2026-08-03",
    title: "Smoother sales, clearer roles, and a cleaner dashboard screen",
    highlights: [
      "Help & Support How ISMS works Improved with Workflow Guide — solid step cards, a tidy process tab bar, numbered steps with no sideways scroll, and vertical role timelines",
      "More Dashboard summaries: Planning & alerts for extra ops signals, plus a This month snapshot (orders, sales, in transit) with icons",
      "Module guides on busy pages — short collapsible tips under the header (Inventory, Sales, Orders, Logistics, Roles, Planning, Planogram, AORs, and more)",
      "Sign-in has been optimized to load faster",
      "Browser tabs show friendly page names (for example, Stock units)",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Help & Support How ISMS works: solid step cards and process chips, numbered steps, and vertical role timelines",
      },
      {
        type: "feature",
        description:
          "Compliance home shows Policies, Reports, Announcements, and Competitors when available",
      },
      {
        type: "feature",
        description:
          "New sales shows the transaction number up front and saves it with the sale",
      },
      {
        type: "feature",
        description:
          "Sale details support packages, brand, promo, stock-source branch, and proof upload",
      },
      {
        type: "feature",
        description:
          "Click a serial cell with +N to see every serial on that sale",
      },
      {
        type: "feature",
        description:
          "Role settings can turn ATR request, evaluate, approve, and restore on or off per role",
      },
      {
        type: "feature",
        description:
          "Logistics and settings can grant view-only access separately from manage",
      },
      {
        type: "feature",
        description:
          "Status settings let you choose badge colors; each tab explains which module uses those codes",
      },
      {
        type: "feature",
        description:
          "Busy pages show a collapsible module guide under the header so you can skim how the screen works",
      },
      {
        type: "improvement",
        description:
          "Sales & Returns return actions (request, evaluate, approve, reject, restore) ask for confirmation before running",
      },
      {
        type: "improvement",
        description:
          "Dashboard screen adds Planning & alerts and a This month snapshot alongside inventory and the order pipeline",
      },
      {
        type: "improvement",
        description:
          "Inventory summary shows status counts beside the chart; This month sits beside Order pipeline",
      },
      {
        type: "improvement",
        description:
          "This month snapshot uses icons and clearer rows for orders, sales, and in transit",
      },
      {
        type: "improvement",
        description:
          "Activity cards share rows evenly so the dashboard layout stays tidy for every role",
      },
      {
        type: "improvement",
        description:
          "Removed duplicate Ops snapshot tiles so numbers appear once in the activity cards",
      },
      {
        type: "improvement",
        description:
          "Roles matrix and access drawer are searchable and easier on mobile",
      },
      {
        type: "improvement",
        description:
          "Stock units Series summary starts collapsed; click the header to expand or hide (choice remembered)",
      },
      {
        type: "improvement",
        description:
          "Inventory quick guide covers off planogram and Branch / Model / Serial / DR / Planogram / Aging / Status columns",
      },
    
      {
        type: "improvement",
        description:
          "Sales & Returns list uses clear status badges and consistent serial / amount formatting",
      },
      {
        type: "improvement",
        description:
          "Series summary includes a searchable View series dialog with sticky totals",
      },
      {
        type: "improvement",
        description:
          "Planning and Suggested orders use clearer action buttons and soft status badges on draft orders",
      },
      {
        type: "improvement",
        description:
          "Sign-in loading is quieter; report page titles match the sidebar",
      },
      {
        type: "fix",
        description:
          "Stock status donut hover shows the slice you point at, not a conflicting total tip",
      },
      {
        type: "fix",
        description:
          "Inventory and off-planogram views are more stable under heavy lists",
      },
      {
        type: "fix",
        description:
          "Restore stock on returns works for one or many serials, and shows a clear message if a sale has no serials left to restore",
      },
      {
        type: "fix",
        description:
          "Serial activity log no longer fails when an old sold serial is missing",
      },
      {
        type: "fix",
        description:
          "Transfers confirm dialog no longer flashes an error when listing serials",
      },
      {
        type: "fix",
        description:
          "Confirmation dialogs stay readable without browser accessibility console spam",
      },
    ],
  },

  {
    version: "0.13.11",
    date: "2026-07-31",
    title: "New sales encode and package details",
    highlights: [
      "Record a new sale from Sales with a clear header, details table, and Save / Back",
      "Add package details by quantity — each unit gets its own model, serial, and amount",
      "Multi-line sales update each serial’s stock status; use New transaction instead of the old inline form",
    ],
    changes: [
      {
        type: "feature",
        description:
          "New sales page with header, details table, and Save / Back",
      },
      {
        type: "feature",
        description:
          "Package detail modal expands quantity into separate model / serial / amount rows",
      },
      {
        type: "improvement",
        description:
          "Sales list keeps returns workflow; New transaction opens the full encode page",
      },
      {
        type: "fix",
        description:
          "Dialogs no longer show accessibility warnings in the browser console",
      },
    ],
  },
  {
    version: "0.13.9",
    date: "2026-07-30",
    title: "Branch schedule UX uses company ordering policy & Inventory serial details",
    highlights: [
      "Branch delivery schedule shows company locked weekdays and clearer global vs branch hierarchy",
      "Selecting a frequency code suggests delivery and ordering days (editable after)",
      "Disabling a branch schedule clears the saved BranchDeliverySchedule row",
      "BRANCH and MODEL on Inventory Stock units are plain text (no planogram links)",
      "Clicking a row, Branch, Model, or Serial opens serial details and history",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Branch create/edit schedule card surfaces company locked days, disables those weekdays on pickers, and links to Settings → Ordering policy when permitted",
      },
      {
        type: "feature",
        description:
          "Frequency code selection autofills delivery/order days from cadence + global locks (suggest-schedule-days helper)",
      },
      {
        type: "fix",
        description:
          "Updating a branch with schedule disabled deletes BranchDeliverySchedule so stale orderDays no longer gate create",
      },
      {
        type: "fix",
        description:
          "Inventory stock units BRANCH/MODEL no longer link to planogram; row click opens serial details",
      },
    ],
  },
  {
    version: "0.13.7",
    date: "2026-07-30",
    title: "PH regions/provinces seed + PSG branch",
    highlights: [
      "Seed Regions and Provinces for every tenant from the PH REGION→PROVINCE master list",
      "New db:seed:branches loads ~1k PSG ISMS branches (areas, status, Devant/Hisense quotas)",
      "Branches Import can create missing sap_codes and accepts PSG ISMS columns / sheet",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Idempotent geo seed (Region / Province) for all tenants on core, minimal, full, and branches profiles",
      },
      {
        type: "feature",
        description:
          "PSG workbook parser + upsert: BranchArea, Branch by sap_code, current-month quotas (Hisense BL+WL summed); pnpm run db:seed:branches",
      },
      {
        type: "improvement",
        description:
          "Branches Import creates unknown BRANCH CODEs, previews create vs update counts, accepts ISMS/PSG single-sheet uploads",
      },
    ],
  },
  {
    version: "0.13.6",
    date: "2026-07-30",
    title: "Orders split, Sales encode polish, Inventory Excel view",
    highlights: [
      "Orders split into Manual / Special / Auto replenish with per-type view, create, and approve permissions",
      "Sales encode: PS auto-branch, TL can create sales with branch picker, transactionNo on the table",
      "Stock units: series QTY/VALUE summary, DR# / DR date / aging, status filter, PS column scoping",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Orders nav group with /orders/manual, /orders/special, /orders/auto-replenish; permissions orders.manual|special|auto_replenish × view|create|approve (legacy orders.* still accepted)",
      }, 
      {
        type: "improvement",
        description:
          "Sales encode: PS resolves AOR branch automatically; TL seed includes sales.create and keeps multi-branch picker; table shows transactionNo",
      },
      {
        type: "feature",
        description:
          "Inventory Stock units: series peso summary (QTY/VALUE), DR#/DR date/aging from deliveries, status filter, PS hides branch column/search",
      },
    ],
  },
  {
    version: "0.13.5",
    date: "2026-07-30",
    title: "Reports export form shown immediately",
    highlights: [
      "Processed Orders and Daily Stock reports show the CSV export form on load — no Load branches step",
      "Branch dropdown still loads in the background and defaults to All branches",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Reports: auto-load branches on mount and display Processed from/to, Branch, and Download CSV without a gate button",
      },
    ],
  },
  {
    version: "0.13.4",
    date: "2026-07-30",
    title: "Competitor brand and model masters",
    highlights: [
      "Competitor observations use dedicated CompetitorBrand / CompetitorModel masters (not inventory Brand/SKU)",
      "Master data: Competitor brands page with nested models (name + active status)",
      "Existing observation brand/model links migrated into the new tables with name snapshots",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Tenant-scoped CompetitorBrand and CompetitorModel lookups under Sales master data",
      },
      {
        type: "improvement",
        description:
          "Observation form and table pick competitor brands/models only; promotion stays free text",
      },
      {
        type: "fix",
        description:
          "Detached competitor observations from inventory Brand / ProductModel foreign keys",
      },
    ],
  },
  {
    version: "0.13.3",
    date: "2026-07-28",
    title: "AOR sync, Sales nav, Competitors master",
    highlights: [
      "AOR assign form hydrates existing branch/dealer/warehouse selections and syncs add/remove on submit",
      "Sales encode (`/sales`) and Sales report (`/reports/sales`) re-enabled in the sidebar",
      "Competitors: master lookup dropdown, AOR-bound branch on write, optional promotion field",
    ],
    changes: [
      {
        type: "fix",
        description:
          "AOR assign pre-selects the user’s current AORs and syncs create/delete instead of append-only re-pick",
      },
      {
        type: "improvement",
        description:
          "Sales and Sales report nav links restored for users with sales.create / reports access",
      },
      {
        type: "feature",
        description:
          "Competitor master data lookup; observations pick competitor + promotion; branch set from exactly one AOR branch",
      },
    ],
  },
  {
    version: "0.13.2",
    date: "2026-07-28",
    title: "SAP Service Layer session status UI",
    highlights: [
      "Session status strip on Service Layer settings: Connected / Idle with masked session id and countdown",
      "Connect and Logout establish or clear the in-process B1 session (separate from Test connection)",
      "Test connection remains a probe (login → logout) and does not leave a cached session",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Service Layer settings show live session status with Connect/Logout against the enabled company DB",
      },
      {
        type: "improvement",
        description:
          "Public session status masks session id (last 4 only); never exposes cookies",
      },
    ],
  },
  {
    version: "0.13.1",
    date: "2026-07-28",
    title: "SAP Service Layer session client",
    highlights: [
      "In-process B1 session cache with TTL and automatic re-login on 401",
      "Shared Service Layer HTTP client ready for future live document transport",
      "Connection test and config updates invalidate stale sessions",
    ],
    changes: [
      {
        type: "feature",
        description:
          "SAP Service Layer client: cookie session reuse, proactive TTL refresh, single retry after Invalid session / 401",
      },
      {
        type: "improvement",
        description:
          "Service Layer connection test uses login/logout via the shared client; sessions cleared on config mutate/disable/delete",
      },
    ],
  },
  {
    version: "0.13.0",
    date: "2026-07-23",
    title: "Branch quotas, Official Sales, and order dealer cascade",
    highlights: [
      "Alternate fulfillment picks other branches; Branch Quotas enforce monthly brand limits on create",
      "Official Sales under Reports — upload Excel/CSV, stage rows, process SALE/RETURN on serials",
      "Create order: pick dealer first, then that dealer’s active branches; package type qty on price list cards",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Alternate warehouses on branches now multi-select other active branches (not warehouse records)",
      },
      {
        type: "improvement",
        description:
          "Dealer dropdowns for branches, AORs, and orders only list active dealers",
      },
      {
        type: "feature",
        description:
          "Branch Quotas settings (Sheet CRUD) with monthly quota enforcement when creating branch orders",
      },
      {
        type: "feature",
        description:
          "Official Sales report: Excel/CSV staging table, clear temp, process STK→SLD sale or SLD/RSV→STK return",
      },
      {
        type: "feature",
        description:
          "Create branch order loads dealers and branches automatically; branch list filters by selected dealer",
      },
      {
        type: "feature",
        description:
          "Package types include quantity; price list cards show name · qty on the package badge",
      },
    ],
  },
  {
    version: "0.12.1",
    date: "2026-07-12",
    title: "New Settings modules, searchable lists, and clearer access",
    highlights: [
      "Look for the green NEW labels in the sidebar on Dealers, Service centers, Departments, Warehouses, and more",
      "Dealers, Service centers, Price lists, SAP, and Audit Logs — easier to find and control who can use them",
      "Type-to-search on dropdowns; Settings stays open by default; quicker sign-in and page guides",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Green NEW badges in the menu mark Dealers, Service centers, Departments, Warehouses, SAP, Audit Logs, Roles, Branches, Planogram, Master data, AORs, Announcements, Competitors, and P-Count",
      },
      {
        type: "feature",
        description:
          "Dealers — manage dealer records from Settings; Search + Add opens a right-side form",
      },
      {
        type: "feature",
        description:
          "Service centers — manage service centers from Settings; Search + Add opens a right-side form",
      },
      {
        type: "feature",
        description:
          "Price lists — its own Master data area with add and history in side panels, plus model cards with period history",
      },
      {
        type: "feature",
        description:
          "You can grant access separately for Departments, Dealers, Service centers, Warehouses, SAP integration, and Audit Logs",
      },
      {
        type: "feature",
        description:
          "Audit Logs (system and serial number logs) in the sidebar when you have Audit Logs access",
      },
      {
        type: "feature",
        description:
          "Most dropdowns let you type to find an option (branches, warehouses, roles, filters, and more)",
      },
      {
        type: "feature",
        description:
          "When adding a permission, search modules by name and scroll the list smoothly",
      },
      {
        type: "feature",
        description:
          "Quick guides on many pages can open once on first visit; use the ? button anytime to reopen them",
      },
      {
        type: "feature",
        description:
          "Search boxes in tables suggest matching rows from what is already on the page",
      },
      {
        type: "improvement",
        description:
          "Settings in the left menu starts expanded so Dealers, Service centers, Warehouses, and the rest are easier to reach",
      },
      {
        type: "improvement",
        description:
          "On Models and Brands/Categories, Search + Add also opens a right-side form panel",
      },
      {
        type: "improvement",
        description:
          "When adding or editing a user, show or hide the password with the eye icon (same as sign-in)",
      },
      {
        type: "improvement",
        description:
          "Sign-in keep a loading screen until the dashboard opens",
      },
      {
        type: "improvement",
        description:
          "Small polish: closer page titles, clearer close and Done actions, and dropdowns that look ready to use",
      },
      {
        type: "fix",
        description:
          "Audit Logs (including serial number logs) shows correctly again when you have Audit Logs access",
      },
    ],
  },
  {
    version: "0.12.0",
    date: "2026-07-11",
    title: "Announcements, Competitors, P-Count, and Settings upgrades",
    highlights: [
      "New: Announcements (with dashboard banner) and Competitors for market price notes",
      "P-Count stock count history and Reports → P-Count; friendlier Roles and bulk AOR assign",
      "Settings polish for Branches, Planogram, Master data, and AORs; header shows version · date",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Announcements — create and manage posts, with an active banner on the dashboard",
      },
      {
        type: "feature",
        description:
          "Competitors — record and review market price observations",
      },
      {
        type: "feature",
        description:
          "P-Count — keep stock-count history when you close a count; open Reports → P-Count for a summary",
      },
      {
        type: "feature",
        description:
          "Roles — easier setup with cards and grouped permissions; advanced matrix still available if you need it",
      },
      {
        type: "feature",
        description:
          "AORs — assign many branches or dealers at once; table grouped by user; searchable pickers",
      },
      {
        type: "feature",
        description:
          "Settings areas for Branches, Planogram, and Master data are easier to work with day to day",
      },
      {
        type: "improvement",
        description:
          "Header shows the current version and date next to What’s new; New badges and sidebar polish",
      },
      {
        type: "fix",
        description:
          "Removed a duplicate P-Count link under Inventory",
      },
    ],
  },
  {
    version: "0.11.40",
    date: "2026-06-02",
    title: "Faster updates on more Settings tables",
    highlights: [
      "Warehouses, status settings, and master data update in the table as soon as you save",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Create and edit on warehouses, status codes, and master data now show in the table right away",
      },
    ],
  },
  {
    version: "0.11.39",
    date: "2026-06-02",
    title: "Page quick guides",
    highlights: [
      "Page titles can show a ? button that opens a short guided walkthrough",
      "Branch orders includes guidance on order types and review steps",
    ],
    changes: [
      {
        type: "feature",
        description:
          "You can open a short tutorial from the page header ? button",
      },
      {
        type: "improvement",
        description:
          "Branch orders guide covers order types, review steps, and a link to Help",
      },
    ],
  },
  {
    version: "0.11.38",
    date: "2026-06-02",
    title: "Clearer order review actions",
    highlights: [
      "A loading screen appears while approve or reject is saving",
      "Review stays disabled with a short tip when it is not your turn to approve",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Approving or rejecting an order shows a loading screen until it finishes",
      },
      {
        type: "improvement",
        description:
          "Review is disabled with a tip when you are not the designated approver",
      },
      {
        type: "fix",
        description:
          "The “not your turn” tip no longer leaves a wide empty gap",
      },
    ],
  },
  {
    version: "0.11.37",
    date: "2026-06-02",
    title: "Help portal and loading bar polish",
    highlights: [
      "Top loading bar spans the full width without a dark shadow under the header",
      "Help page: sticky quick actions, essential links, and a larger FAQ",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Top loading bar no longer shows a dark glow under the header",
      },
      {
        type: "improvement",
        description:
          "Help & Support focuses on quick actions, clearer headers, and more FAQ topics",
      },
    ],
  },
  {
    version: "0.11.36",
    date: "2026-06-02",
    title: "Richer Help & Support content",
    highlights: [
      "Help & Support uses a two-column layout with quick actions on the right",
      "Added a system overview and more workflow guides across major modules",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Help portal adds module navigation tips, more workflow guides, and grouped quick-action links",
      },
    ],
  },
  {
    version: "0.11.35",
    date: "2026-06-02",
    title: "Cleaner top loading bar",
    highlights: [
      "Removed the dark strip that appeared under the header while pages loaded",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Top loading indicator no longer casts a dark shadow under the navigation",
      },
    ],
  },
  {
    version: "0.11.34",
    date: "2026-06-02",
    title: "Simpler Help & Support layout",
    highlights: [
      "Help portal is a single scrolling page instead of tabs",
      "Jump links and clearer sections make answers easier to find",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Help & Support uses anchored sections for quick actions, guides, FAQ, and contact",
      },
    ],
  },
  {
    version: "0.11.33",
    date: "2026-06-02",
    title: "Help & Support portal",
    highlights: [
      "User menu includes Help & Support for an in-app support page",
      "FAQ, workflow guides, quick links, and contact options in one place",
    ],
    changes: [
      {
        type: "feature",
        description:
          "New Help & Support page with overview, workflows, FAQ, and contact",
      },
      {
        type: "improvement",
        description:
          "Help & Support is available from the header and sidebar user menus",
      },
    ],
  },
  {
    version: "0.11.32",
    date: "2026-06-02",
    title: "Row selection on remaining tables",
    highlights: [
      "Permissions, roles matrix, planning gaps, planogram, and stock-count detail tables support row checkboxes",
      "Major tables now share the same index and select-all behavior",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Finished rolling out consistent row selection across remaining feature and detail tables",
      },
    ],
  },
  {
    version: "0.11.31",
    date: "2026-06-02",
    title: "Selection on ops and policy tables",
    highlights: [
      "Deliveries, transfers, and pull-outs tables include index and checkboxes",
      "Policy version history supports select-all",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Row selection extended to operations tables and policy version history",
      },
    ],
  },
  {
    version: "0.11.30",
    date: "2026-06-02",
    title: "Selection on more app tables",
    highlights: [
      "Policies, dashboard users, stock-count sessions, and SAP config tables support checkboxes",
      "Select-all works the same way across these lists",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Shared row selection pattern expanded to more modules for bulk actions later",
      },
    ],
  },
  {
    version: "0.11.29",
    date: "2026-06-02",
    title: "Selection on Settings and admin tables",
    highlights: [
      "Settings tables include index and checkbox columns with select-all",
      "Toolbars show how many rows are selected and let you clear the selection",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Branches, departments, warehouses, users, planning, and other admin tables support row selection",
      },
    ],
  },
  {
    version: "0.11.28",
    date: "2026-06-02",
    title: "Selection on operational tables",
    highlights: [
      "Orders, sales, logistics, and inventory tables include an index and checkboxes",
      "You can see how many rows are selected and clear the selection",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Operational tables use a consistent index-plus-checkbox selection pattern",
      },
    ],
  },
  {
    version: "0.11.27",
    date: "2026-06-02",
    title: "In-app confirms for order actions",
    highlights: [
      "Approve and Reject use an in-app confirmation instead of the browser’s built-in prompt",
      "Reject still requires a comment; buttons stay locked while saving",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Order approve and reject use a styled confirmation dialog inside the app",
      },
    ],
  },
  {
    version: "0.11.26",
    date: "2026-06-02",
    title: "Safer order approve and reject",
    highlights: [
      "Approve and Reject ask you to confirm before submitting",
      "Reject requires a comment; comment field has more room so it is not clipped",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Order review asks for confirmation, requires a reject comment, and gives the comment field more space",
      },
    ],
  },
  {
    version: "0.11.25",
    date: "2026-06-02",
    title: "Roomier order review layout",
    highlights: [
      "Order lines get more width for easier scanning",
      "Details and comments scroll on their own so the comment field is not cut off",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Order review gives lines more space and scrolls the details pane separately",
      },
    ],
  },
  {
    version: "0.11.24",
    date: "2026-06-02",
    title: "Scrollable order lines table",
    highlights: [
      "Order lines show as a table with index, SKU, and quantity",
      "Lines scroll inside the panel while the rest of the review stays fixed",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Order review shows lines in a scrollable table for large orders",
      },
    ],
  },
  {
    version: "0.11.23",
    date: "2026-06-02",
    title: "Order status badges and line summary",
    highlights: [
      "Order review shows status as a color-coded badge",
      "Lines preview lists the top entries with totals for lines and quantity",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Order review adds a status badge, indexed line preview, and totals summary",
      },
    ],
  },
  {
    version: "0.11.22",
    date: "2026-06-02",
    title: "Two-column order review",
    highlights: [
      "Order lines sit in a right-side panel while details stay on the left",
      "Only the lines panel scrolls; Approve and Reject stay at the bottom",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Order review uses a two-column layout with fixed actions at the footer",
      },
    ],
  },
  {
    version: "0.11.21",
    date: "2026-06-02",
    title: "Live SAP connection test feedback",
    highlights: [
      "SAP Test connection shows a live progress feed with elapsed time and current step",
      "You get context when a test may take longer (network, security handshake, or SAP sign-in)",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "SAP connection test shows step-by-step status and how long it has been running",
      },
    ],
  },
  {
    version: "0.11.20",
    date: "2026-06-02",
    title: "Loading screen for SAP testing",
    highlights: [
      "A shared loading screen covers in-progress actions",
      "SAP Test connection shows that screen while credentials are checked",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "SAP Test connection uses a full loading screen instead of only a button spinner",
      },
    ],
  },
  {
    version: "0.11.19",
    date: "2026-06-02",
    title: "Consistent page header divider",
    highlights: [
      "Pages share the same divider line under the title area",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Page headers use a consistent bottom divider across the app",
      },
    ],
  },
  {
    version: "0.11.18",
    date: "2026-06-02",
    title: "More side breathing room",
    highlights: [
      "Slightly wider left and right padding so full-width pages feel less cramped",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "App pages gain a bit more horizontal padding on all screen sizes",
      },
    ],
  },
  {
    version: "0.11.17",
    date: "2026-06-02",
    title: "Full-width app layout",
    highlights: [
      "Pages can use the full screen width on wide monitors",
      "SAP integration and the dashboard expand across large screens",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "App content is no longer capped at a narrow max width",
      },
    ],
  },
  {
    version: "0.11.16",
    date: "2026-06-02",
    title: "Edit and delete SAP DB configs",
    highlights: [
      "Each SAP company database row supports Edit and Delete",
      "The form switches between Add and Update with a clear cancel path",
    ],
    changes: [
      {
        type: "feature",
        description:
          "SAP Service Layer settings let you update or delete saved company database configs",
      },
    ],
  },
  {
    version: "0.11.15",
    date: "2026-06-02",
    title: "Instant SAP DB table updates",
    highlights: [
      "The SAP DB table updates as soon as you add a config or toggle active/inactive",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "SAP Service Layer form shows table changes right away after save or status toggle",
      },
    ],
  },
  {
    version: "0.11.14",
    date: "2026-06-02",
    title: "Clearer loading spinners",
    highlights: [
      "Shared spinner-and-label loading states across the app",
      "SAP Service Layer shows separate loading for test, save, and status update",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Consistent loading indicator used on SAP Service Layer actions",
      },
    ],
  },
  {
    version: "0.11.13",
    date: "2026-06-02",
    title: "SAP self-signed certificate fallback",
    highlights: [
      "Test connection can retry when an on-prem SAP server uses a self-signed certificate",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "SAP connection test automatically retries for common on-prem certificate setups",
      },
    ],
  },
  {
    version: "0.11.12",
    date: "2026-06-02",
    title: "Unified SAP setup and connection test",
    highlights: [
      "Service Layer form and SAP DB table sit in one section",
      "Test connection checks login against SAP; inactive configs show in red",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "SAP integration shows config and database list together with clearer inactive status",
      },
      {
        type: "feature",
        description:
          "SAP Service Layer Test connection verifies credentials against SAP",
      },
    ],
  },
  {
    version: "0.11.11",
    date: "2026-06-02",
    title: "Multiple SAP company databases",
    highlights: [
      "Service Layer settings support more than one SAP company database per organization",
      "A table lists saved entries with Active / Inactive actions",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Manage multiple SAP Service Layer company databases and turn them on or off",
      },
    ],
  },
  {
    version: "0.11.10",
    date: "2026-06-02",
    title: "Faster updates on more Settings pages",
    highlights: [
      "Departments, branches, and AORs update in the table as soon as you save",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Create, edit, and delete on departments, branches, and AORs show in the table right away",
      },
    ],
  },
  {
    version: "0.11.9",
    date: "2026-06-02",
    title: "Faster user table updates",
    highlights: [
      "Users table updates as soon as you create, edit, or delete someone",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Users Settings shows row changes immediately after save",
      },
    ],
  },
  {
    version: "0.11.8",
    date: "2026-06-02",
    title: "Fewer duplicate section tabs",
    highlights: [
      "Inventory, Logistics, and Reports no longer show extra pill tabs when the same links are already in the top nav",
      "Master data and SAP integration keep in-page tabs where they are still useful",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Section pages skip redundant tabs when navigation already covers those destinations",
      },
    ],
  },
  {
    version: "0.11.7",
    date: "2026-06-02",
    title: "Shared data tables and clearer menus",
    highlights: [
      "Tables across the app share a consistent card-style layout",
      "Top navigation links show a hand cursor on hover",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Shared table layout used on planning and other list pages",
      },
      {
        type: "improvement",
        description:
          "Header menus and links feel clickable with a pointer cursor",
      },
    ],
  },
  {
    version: "0.11.6",
    date: "2026-06-02",
    title: "Master data tables and clickable buttons",
    highlights: [
      "Brands and models tables use the same card-style layout, including SRP on models",
      "Buttons show a hand cursor on hover across the app",
      "Models list no longer breaks when price amounts are shown",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Models list displays prices correctly without a display error",
      },
      {
        type: "improvement",
        description:
          "Master data brands and models tables use a clearer card layout",
      },
      {
        type: "improvement",
        description:
          "Buttons look and feel clickable with a pointer cursor",
      },
    ],
  },
  {
    version: "0.11.5",
    date: "2026-06-02",
    title: "Clearer tabs and secondary buttons",
    highlights: [
      "Active section tabs use a solid teal fill so the selection is obvious",
      "Outline and secondary buttons have clearer borders so they read as clickable",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Active tabs stand out; inactive tabs show a hover state",
      },
      {
        type: "improvement",
        description:
          "Secondary and outline buttons have stronger borders and hover states",
      },
    ],
  },
  {
    version: "0.11.4",
    date: "2026-06-02",
    title: "Section tabs across major areas",
    highlights: [
      "Pill-style tabs for SAP integration, Logistics, Reports, Master data, and Inventory",
      "Each tab can show a short intro for that section",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Shared section tabs and intro copy for major module areas",
      },
      {
        type: "improvement",
        description:
          "Logistics, reports, master data, and inventory use the same tab chrome",
      },
    ],
  },
  {
    version: "0.11.3",
    date: "2026-06-02",
    title: "Encrypted SAP credentials",
    highlights: [
      "Service Layer URL, company database, username, and password are stored encrypted",
      "Audit logs keep fingerprints only — credentials stay out of log details",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "All SAP Service Layer credential fields are encrypted at rest; older plain values re-encrypt when you save",
      },
    ],
  },
  {
    version: "0.11.2",
    date: "2026-06-02",
    title: "SAP Service Layer settings",
    highlights: [
      "Settings → SAP integration → Service Layer to configure URL, company database, and credentials",
      "Credentials are stored encrypted per organization",
    ],
    changes: [
      {
        type: "feature",
        description:
          "SAP Service Layer setup form with encrypted password storage",
      },
      {
        type: "improvement",
        description:
          "SAP integration splits into Integration queue and Service Layer tabs",
      },
    ],
  },
  {
    version: "0.11.1",
    date: "2026-06-02",
    title: "Smarter delivery due dates on approval",
    highlights: [
      "At final approve, delivery due dates that fall outside the branch schedule move to the next scheduled day",
      "Review warns before approve; the audit trail keeps requested vs final due date",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Final order approval can auto-reschedule delivery due dates to the branch’s next delivery day",
      },
      {
        type: "improvement",
        description:
          "Documentation updated for shipped Phase 2–3 items",
      },
    ],
  },
  {
    version: "0.11.0",
    date: "2026-06-02",
    title: "Physical stock count and SAP foundation",
    highlights: [
      "Physical inventory counts: sessions from branch stock, scan, variance review, and SAP adjustment handoff",
      "SAP outbound queue foundation with references on orders, deliveries, and pull-outs",
      "Stock count and SAP integration screens with a full audit trail",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Stock count sessions, lines, and variance workflow for physical inventory audits",
      },
      {
        type: "feature",
        description:
          "SAP integration queue and first outbound job hooks for approved orders and related docs",
      },
      {
        type: "feature",
        description:
          "Approving an order can queue a SAP job; a mock path can set document refs and create deliveries",
      },
      {
        type: "improvement",
        description:
          "SAP integration docs list what is live versus still planned",
      },
    ],
  },
  {
    version: "0.10.0",
    date: "2026-06-02",
    title: "Sales, logistics movement, returns, and warehouses",
    highlights: [
      "Sales serial picker (your branches), reserved sales, and sales CSV export",
      "Transfers and pull-outs move inventory through their lifecycle",
      "Branch return workflow with evaluate and approve steps",
      "Settings → Warehouses for warehouse and location setup",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Sales serial picker, reserved sale, and branch return (ATR) workflow",
      },
      {
        type: "feature",
        description:
          "Sales report CSV with transaction, serial, and return status",
      },
      {
        type: "feature",
        description:
          "Logistics transfer and pull-out serial movement, with optional per-serial delivery accept",
      },
      {
        type: "feature",
        description:
          "Warehouses Settings for creating and managing warehouses and locations",
      },
    ],
  },
  {
    version: "0.9.8",
    date: "2026-06-02",
    title: "Planning upload, reject delivery, and process-flow polish",
    highlights: [
      "Planning: Upload forecast CSV is visible on the planning panel",
      "Logistics: reject pending deliveries from deliveries and operations",
      "Orders: due-date warning at approve; auto-replenish links to suggested orders",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Upload forecast CSV button on Settings → Planning",
      },
      {
        type: "feature",
        description:
          "Reject delivery action on Logistics deliveries and Operations",
      },
      {
        type: "improvement",
        description:
          "SP approve warns when the delivery due date is outside the branch window; create order links to suggested orders",
      },
      {
        type: "improvement",
        description:
          "Process-flow and SAP scope documentation updated",
      },
    ],
  },
  {
    version: "0.9.7",
    date: "2026-06-01",
    title: "Processed orders report and sales order numbers",
    highlights: [
      "Processed Order Summary CSV with approved qty, remarks, CBM, and geography",
      "Sales order numbers use SO# yearly-month sequence; approval records processed time and approved qty",
      "Daily stock and transfer CSV reports; supply planning roles added",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Reports for processed orders, daily stock, and transfers as CSV downloads",
      },
      {
        type: "feature",
        description:
          "Orders get SO# numbers, approved quantities per line, SPA remarks, and delivery due date",
      },
      {
        type: "improvement",
        description:
          "New supply planning and SPA roles aligned with the order workflow",
      },
      {
        type: "improvement",
        description:
          "Docs updated for workflow traceability and SAP MVP scope",
      },
    ],
  },
  {
    version: "0.9.6",
    date: "2026-06-01",
    title: "Planning tables with filters and pages",
    highlights: [
      "Allocation gaps paginate and can filter by branch or search by name / SKU",
      "Draft suggested orders support branch filter, search, and pagination",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Planning allocation gaps support paging and branch/SKU filters",
      },
      {
        type: "improvement",
        description:
          "Suggested orders drafts and open gaps each have their own filters and pages",
      },
    ],
  },
  {
    version: "0.9.5",
    date: "2026-06-01",
    title: "Full planning pipeline",
    highlights: [
      "Settings → Planning: branch revenue targets, run allocation, and generate auto-replenish drafts",
      "Planogram import with Series/SRP columns and stock breakdown links",
      "Inventory planogram badges and off-planogram filter",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Forecast targets and allocation gaps based on planogram max versus on-hand stock",
      },
      {
        type: "feature",
        description:
          "Suggested orders can create auto-replenish drafts ready for TL → SP approval",
      },
      {
        type: "fix",
        description:
          "Planning page displays amounts and dates without a display error",
      },
    ],
  },
  {
    version: "0.9.4",
    date: "2026-06-01",
    title: "Planogram demo data and clearer order dialogs",
    highlights: [
      "Demo seed aligns brands, SKUs, and shelf targets with the BRS planogram sample",
      "Order review and create dialogs show workflow hints and remaining shelf capacity",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Demo data includes planogram targets, more SKUs, and an extra sample branch",
      },
      {
        type: "improvement",
        description:
          "Order review shows type, branch, lines, status, and next approver",
      },
      {
        type: "improvement",
        description:
          "Create order shows remaining shelf capacity; auto-replenish marked coming soon",
      },
    ],
  },
  {
    version: "0.9.3",
    date: "2026-06-01",
    title: "Clearer audit log and list badges",
    highlights: [
      "Audit entries show branch names, document numbers, and line summaries",
      "Colored badges for orders, deliveries, transfers, pull-outs, and sales",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Audit log formats order, logistics, and sales events in plain language",
      },
      {
        type: "improvement",
        description:
          "Audit details include branch names and document numbers when available",
      },
      {
        type: "fix",
        description:
          "Inventory status update label displays correctly in the audit log",
      },
      {
        type: "improvement",
        description:
          "Orders and logistics lists share search toolbars and colored status badges",
      },
      {
        type: "fix",
        description:
          "Navigation loading bar no longer covers header dropdown menus",
      },
    ],
  },
  {
    version: "0.9.2",
    date: "2026-06-01",
    title: "Faster navigation between pages",
    highlights: [
      "Quicker switching between Dashboard, Policies, Audit logs, and Settings",
      "A loading skeleton appears while pages fetch data",
      "Fewer repeated sign-in checks on every navigation",
    ],
    changes: [
      {
        type: "fix",
        description:
          "Permissions are not reloaded from the database on every page change",
      },
      {
        type: "improvement",
        description:
          "Session checks are shared within a request so navigation feels snappier",
      },
      {
        type: "improvement",
        description:
          "Header branding and profile data are reused across page loads",
      },
      {
        type: "improvement",
        description:
          "App-wide loading skeleton for smoother tab transitions",
      },
      {
        type: "improvement",
        description:
          "Orders and logistics lists use a unified search toolbar with colored badges",
      },
    ],
  },
  {
    version: "0.9.1",
    date: "2026-06-01",
    title: "Logistics UX polish",
    highlights: [
      "Status badges use plain labels instead of redundant technical codes",
      "Color-coded Accept vs approve buttons; confirm before key logistics actions",
    ],
    changes: [
      {
        type: "improvement",
        description:
          "Logistics and ops status badges show human-readable labels",
      },
      {
        type: "improvement",
        description:
          "Accept and approve actions use distinct colors so intent is clearer",
      },
      {
        type: "improvement",
        description:
          "Confirm before accepting a delivery or approving a transfer",
      },
    ],
  },
  {
    version: "0.9.0",
    date: "2026-06-01",
    title: "Planogram, MIL, and SKU status",
    highlights: [
      "Branch planogram with shelf capacity and MIL day thresholds",
      "SKU status (active / hold / retired) with audit trail",
      "Orders limited to planogram SKUs, with special-order exception",
      "Dashboard alerts for below-capacity and MIL aging",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Settings → Planogram for authorized SKUs, max qty, and MIL days per branch",
      },
      {
        type: "feature",
        description:
          "Master data models let you set SKU status with audit logging",
      },
      {
        type: "feature",
        description:
          "Orders filter models by branch planogram and validate max qty; special orders allow off-planogram SKUs",
      },
      {
        type: "feature",
        description:
          "Dashboard shows below-capacity and MIL threshold counts for your branches",
      },
      {
        type: "improvement",
        description:
          "Demo seed expanded with multi-model planogram and MIL scenarios",
      },
    ],
  },
  {
    version: "0.8.0",
    date: "2026-06-01",
    title: "Inventory ops MVP",
    highlights: [
      "Branches, warehouses, master data, and users scoped to their areas of responsibility",
      "Serialized inventory and branch orders with multi-step approval",
      "Logistics MVP: delivery acceptance, transfers, and pull-outs",
      "Sales stub and dashboard KPIs for pending work",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Settings for Branches, Master data, and AORs with starter roles",
      },
      {
        type: "feature",
        description:
          "Inventory list filtered to your branches with audited status changes",
      },
      {
        type: "feature",
        description:
          "Orders create and approval workflow with optional email notifications",
      },
      {
        type: "feature",
        description:
          "Logistics and sales transaction screens for day-to-day ops",
      },
      {
        type: "feature",
        description:
          "Dashboard KPIs for pending approvals, in-transit, stock, and open returns",
      },
    ],
  },
  {
    version: "0.2.0",
    date: "2026-06-01",
    title: "Full policy document control",
    highlights: [
      "Read-only policy access for employees and auditors",
      "Version history and new revisions on approved policies",
      "Reviewer workflow with comments, email notifications, attachments, and PDF export",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Browse approved policies without edit rights when you have view access",
      },
      {
        type: "feature",
        description:
          "Approved policies get a new draft revision instead of editing in place",
      },
      {
        type: "feature",
        description:
          "Review timeline with optional comments on submit, approve, and revert",
      },
      {
        type: "feature",
        description:
          "Email notifications to reviewers and authors when configured",
      },
      {
        type: "feature",
        description:
          "Attachments (PDF, Word, images) per policy version",
      },
      {
        type: "feature",
        description:
          "Export PDF for policies that are in review or approved",
      },
    ],
  },
  {
    version: "0.1.4",
    date: "2026-06-01",
    title: "Departments, audit log, and policies",
    highlights: [
      "Departments under Settings with defaults on registration",
      "Paginated audit log for compliance review",
      "Policy drafts with submit-for-review and approve",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Settings → Departments — create, edit, and delete with a guard when users are assigned",
      },
      {
        type: "feature",
        description:
          "Settings → Audit log — filter by action and type with pagination",
      },
      {
        type: "feature",
        description:
          "Company branding changes (name, tagline, logo) write audit events",
      },
      {
        type: "feature",
        description:
          "Policies — list, create, edit drafts, submit for review, and approve",
      },
    ],
  },
  {
    version: "0.1.3",
    date: "2026-06-01",
    title: "Branding and What’s new polish",
    highlights: [
      "Upload a company logo in Company Settings (shown in your sidebar)",
      "What’s new in the page header with clearer release notes",
      "Add actions sit beside table search on Users, Roles, and Permissions",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Company logo upload (JPEG, PNG, or WebP) for your organization only",
      },
      {
        type: "feature",
        description:
          "Company branding managed by Tenant Admin; Super Admin can always edit",
      },
      {
        type: "improvement",
        description:
          "What’s new button on every app page header",
      },
      {
        type: "improvement",
        description:
          "Release notes with sticky pagination and color-coded Feature / Improvement / Fix badges",
      },
      {
        type: "improvement",
        description:
          "Add user, role, and permission actions aligned with table search",
      },
    ],
  },
  {
    version: "0.1.2",
    date: "2026-06-01",
    title: "Settings and permissions",
    highlights: [
      "Edit and delete users and roles with search on settings tables",
      "Global permissions catalog for platform operators",
      "Sidebar shows only modules you are allowed to open",
    ],
    changes: [
      {
        type: "feature",
        description:
          "Edit user — name, email, role, and department",
      },
      {
        type: "feature",
        description:
          "Edit and delete roles with user counts; system roles stay protected",
      },
      {
        type: "feature",
        description:
          "Permissions catalog for Super Admin to create and manage permission names",
      },
      {
        type: "feature",
        description:
          "App modules linked to permissions so the sidebar respects access",
      },
      {
        type: "improvement",
        description: "Search on Users and Roles tables",
      },
      {
        type: "improvement",
        description:
          "Sticky roles and permissions matrix with row actions",
      },
      {
        type: "improvement",
        description:
          "Shared delete confirmation for settings tables",
      },
      {
        type: "improvement",
        description:
          "User menu with profile settings and sign out",
      },
      {
        type: "improvement",
        description: "Profile photo upload and removal",
      },
      {
        type: "improvement",
        description: "What’s new link on the login screen",
      },
      {
        type: "fix",
        description:
          "Platform-operator roles hidden from tenant role pickers and protected from deletion",
      },
    ],
  },
  {
    version: "0.1.1",
    date: "2026-06-01",
    title: "What’s new dialog",
    highlights: ["What’s new shows paginated release notes"],
    changes: [
      {
        type: "feature",
        description: "What’s new dialog on login and the auth sidebar",
      },
      {
        type: "improvement",
        description: "Release notes paginate one version at a time",
      },
    ],
  },
  {
    version: "0.1.0",
    date: "2026-06-01",
    title: "Initial release",
    highlights: [
      "Sign-in with roles scoped to each organization",
      "User and role management for dealer organizations",
      "Dashboard shell and Settings foundation",
    ],
    changes: [
      {
        type: "feature",
        description: "Email and password sign-in",
      },
      {
        type: "feature",
        description: "Organization-scoped roles and permissions",
      },
      {
        type: "feature",
        description: "Settings for users, roles, and profile",
      },
    ],
  },
];
