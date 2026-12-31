import { Router } from "express";
import { z } from "zod";

import { managesSales } from "@portal/shared/enums";

import { done, intParam, intQuery, parseInputAsync, strQuery } from "@/features/academics/lib/http";
import { createStudentSchema } from "@/features/academics/services/people-service";
import { UserRole } from "@/generated/prisma/enums";
import { sendStoredFile } from "@/http/stored-file";
import { parseInput, parseParams } from "@/http/validate";
import { cached } from "@/lib/cache/tagged-cache";
import { CacheTags, CacheTtl, invalidateAdmin, invalidateSales, invalidateUniversity } from "@/lib/cache/tags";
import { dispositionFor, PERSONAL_FILE_CACHE_CONTROL } from "@/lib/storage/stored-uploads";
import { currentUser, requireAdmin, requireRole } from "@/middleware/auth";

import * as admissions from "./services/admission-service";
import * as leads from "./services/lead-service";
import * as reports from "./services/sales-report-service";

/** Leads, admission reviews and the sales dashboard, for the sales team and admins. Mounted at /api/sales. */
export const salesRouter = Router();
salesRouter.use(requireRole(UserRole.ADMIN, UserRole.SALES, UserRole.SALES_LEAD));
// Admission forms hold CNICs and documents: admins only.
salesRouter.use("/admissions", requireAdmin);
/** Running the team: the Sales Lead's job, and admins'. */
const requireManager = requireRole(UserRole.ADMIN, UserRole.SALES_LEAD);

// Leads show their owner's name and link to the admitted student, which change on the Users and Students pages.
const read = <T>(key: string, load: () => Promise<T>) =>
  cached(key, { ttl: CacheTtl.LIVE, tags: [CacheTags.SALES, CacheTags.ADMIN, CacheTags.UNIVERSITY] }, load);
const leadId = (req: Parameters<typeof intParam>[0]) => intParam(req, "id", "lead ID");
const filters = (req: Parameters<typeof intParam>[0]) => parseInput(leads.leadFilterSchema, req.query, "Invalid filters.");

salesRouter.get("/options", async (_req, res) => {
  res.json(await read("sales:options", leads.getOptions));
});

salesRouter.get("/report", async (req, res) => {
  const user = currentUser(req);
  const period = parseInput(reports.periodSchema, req.query, "Pick a valid period.");
  const scope = managesSales(user.role) ? "all" : user.id;
  res.json(
    await read(`sales:report:${scope}:${period.from}:${period.to}`, () => reports.getReport(period, user)),
  );
});

salesRouter.put("/targets", requireManager, async (req, res) => {
  await reports.saveTargets(parseInput(reports.targetsSchema, req.body, "Enter whole numbers from 0 to 1000."));
  invalidateSales();
  done(res, { message: "Targets saved." });
});

// ---- Leads ----------------------------------------------------------------------------

salesRouter.get("/leads", async (req, res) => {
  const params = filters(req);
  res.json(await read(`sales:leads:${JSON.stringify(params)}`, () => leads.listLeads(params)));
});

salesRouter.get("/leads/board", async (req, res) => {
  const params = filters(req);
  res.json(await read(`sales:board:${JSON.stringify(params)}`, () => leads.getBoard(params)));
});

salesRouter.get("/leads/export", async (req, res) => {
  res.json({ leads: await leads.exportLeads(filters(req), currentUser(req)) });
});

salesRouter.get("/leads/same-phone", async (req, res) => {
  res.json({ leads: await leads.findByPhone(strQuery(req, "phone") ?? "", intQuery(req, "except")) });
});

salesRouter.get("/leads/:id", async (req, res) => {
  const id = leadId(req);
  res.json(await read(`sales:lead:${id}`, () => leads.getLead(id)));
});

salesRouter.post("/leads", async (req, res) => {
  const lead = await leads.createLead(parseInput(leads.createLeadSchema, req.body), currentUser(req));
  invalidateSales();
  done(res, { lead, message: "Lead added." }, 201);
});

salesRouter.post("/leads/import", async (req, res) => {
  const input = parseInput(leads.importSchema, req.body, "The file could not be read.");
  const result = await leads.importLeads(input, currentUser(req));
  if (!input.dryRun) {
    invalidateSales();
  }
  done(res, result);
});

salesRouter.put("/leads/:id", async (req, res) => {
  await leads.updateLead(leadId(req), parseInput(leads.updateLeadSchema, req.body), currentUser(req));
  invalidateSales();
  done(res, { message: "Lead updated." });
});

salesRouter.put("/leads/:id/stage", async (req, res) => {
  await leads.changeStage(leadId(req), parseInput(leads.stageSchema, req.body, "That stage can't be set."), currentUser(req));
  invalidateSales();
  // No message: the page names the lead and its new stage.
  done(res, {});
});

salesRouter.post("/leads/:id/activities", async (req, res) => {
  await leads.addActivity(leadId(req), parseInput(leads.activitySchema, req.body), currentUser(req));
  invalidateSales();
  done(res, { message: "Saved." }, 201);
});

salesRouter.put("/leads/:id/owner", requireManager, async (req, res) => {
  await leads.reassignLead(leadId(req), parseInput(leads.ownerSchema, req.body).ownerId, currentUser(req));
  invalidateSales();
  done(res, { message: "Lead reassigned." });
});

salesRouter.delete("/leads/:id", requireAdmin, async (req, res) => {
  await leads.deleteLead(leadId(req));
  invalidateSales();
  done(res, { message: "Lead deleted." });
});

salesRouter.post("/leads/:id/admission-link", async (req, res) => {
  const link = await admissions.createLink(leadId(req), currentUser(req));
  invalidateSales();
  done(res, link, 201);
});

// ---- Admission reviews (admin) ----------------------------------------------------------

salesRouter.get("/admissions", async (_req, res) => {
  res.json({ admissions: await read("sales:admissions", admissions.listAdmissions) });
});

salesRouter.get("/admissions/:id", async (req, res) => {
  res.json(await admissions.getAdmission(leadId(req)));
});

salesRouter.get("/admissions/:id/documents/:documentId", async (req, res) => {
  const { documentId } = parseParams(z.object({ documentId: z.uuid() }), { documentId: req.params.documentId }, "Invalid document.");
  const document = await admissions.getAdmissionDocument(leadId(req), documentId);
  await sendStoredFile(req, res, {
    storageKey: document.storageKey,
    contentType: document.mimeType,
    cacheControl: PERSONAL_FILE_CACHE_CONTROL,
    contentLength: document.size,
    contentDisposition: dispositionFor(document.fileName, req.query.download === "1"),
  });
});

salesRouter.post("/admissions/:id/return", async (req, res) => {
  await admissions.returnForm(leadId(req), parseInput(admissions.returnSchema, req.body).note, currentUser(req));
  invalidateSales();
  done(res, { message: "Form sent back." });
});

salesRouter.post("/admissions/:id/approve", async (req, res) => {
  const input = await parseInputAsync(createStudentSchema, req.body);
  const result = await admissions.approveForm(leadId(req), input, currentUser(req));
  invalidateSales();
  invalidateUniversity();
  invalidateAdmin();
  done(res, { ...result, message: "Student admitted." }, 201);
});
