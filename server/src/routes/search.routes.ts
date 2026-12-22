import { Router } from 'express';
import * as XLSX from 'xlsx';
import { prisma } from '../utils/prisma';
import { ok } from '../utils/response';
import { authenticate } from '../middleware/auth.middleware';
import { streamHospitalPdf } from '../services/pdf.service';

const router = Router();
router.use(authenticate);

function fullNameMatch(q: string, first?: string | null, last?: string | null) {
  return `${first ?? ''} ${last ?? ''}`.toLowerCase().includes(q);
}

router.get('/', async (req, res) => {
  const rawQ = String(req.query.q ?? '').trim();
  const q = rawQ.toLowerCase();
  const limitPerGroup = Math.min(8, Math.max(2, Number(req.query.limit ?? 5)));

  if (!rawQ) {
    // Return top featured patients & doctors when palette opens empty
    const [patients, employees] = await Promise.all([
      prisma.patient.findMany({
        where: { deletedAt: null },
        take: 4,
        orderBy: { updatedAt: 'desc' },
        select: { id: true, patientCode: true, firstName: true, lastName: true, phone: true, bloodGroup: true },
      }),
      prisma.employee.findMany({
        where: { deletedAt: null, status: 'ACTIVE' },
        take: 16,
        orderBy: { firstName: 'asc' },
        select: {
          id: true,
          employeeCode: true,
          firstName: true,
          lastName: true,
          designation: true,
          specialization: true,
          department: { select: { name: true } },
        },
      }),
    ]);

    const doctors = employees
      .filter((e) =>
        /doctor|physician|consultant|surgeon|cardiolog|neurolog|pediatr|orthop|gynecol|radiolog|anesthes|intern/i.test(
          `${e.designation ?? ''} ${e.specialization ?? ''} ${e.department?.name ?? ''}`,
        ),
      )
      .slice(0, 4);

    return ok(res, {
      query: rawQ,
      patients,
      doctors,
      appointments: [],
      invoices: [],
      prescriptions: [],
      labOrders: [],
      inventory: [],
    });
  }

  const parts = rawQ.split(/\s+/).filter(Boolean);
  const firstTerm = parts[0] ?? rawQ;

  const [patients, employees, appointments, invoices, prescriptions, labOrders, inventory] = await Promise.all([
    prisma.patient.findMany({
      where: {
        deletedAt: null,
        OR: [
          { firstName: { contains: firstTerm } },
          { lastName: { contains: rawQ } },
          { lastName: { contains: parts[parts.length - 1] ?? rawQ } },
          { patientCode: { contains: rawQ } },
          { phone: { contains: rawQ } },
          { bloodGroup: { contains: rawQ } },
          { email: { contains: rawQ } },
          { city: { contains: rawQ } },
        ],
      },
      take: limitPerGroup * 2,
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        patientCode: true,
        firstName: true,
        lastName: true,
        phone: true,
        bloodGroup: true,
        gender: true,
        city: true,
      },
    }),

    prisma.employee.findMany({
      where: {
        deletedAt: null,
        OR: [
          { firstName: { contains: firstTerm } },
          { lastName: { contains: parts[parts.length - 1] ?? rawQ } },
          { employeeCode: { contains: rawQ } },
          { designation: { contains: rawQ } },
          { specialization: { contains: rawQ } },
          { email: { contains: rawQ } },
          { department: { name: { contains: rawQ } } },
        ],
      },
      take: limitPerGroup * 2,
      orderBy: { firstName: 'asc' },
      select: {
        id: true,
        employeeCode: true,
        firstName: true,
        lastName: true,
        designation: true,
        specialization: true,
        status: true,
        department: { select: { name: true } },
      },
    }),

    prisma.appointment.findMany({
      where: {
        deletedAt: null,
        OR: [
          { status: { contains: rawQ } },
          { reason: { contains: rawQ } },
          { visitType: { contains: rawQ } },
          { patient: { firstName: { contains: firstTerm } } },
          { patient: { lastName: { contains: parts[parts.length - 1] ?? rawQ } } },
          { patient: { patientCode: { contains: rawQ } } },
          { doctor: { firstName: { contains: firstTerm } } },
          { doctor: { lastName: { contains: parts[parts.length - 1] ?? rawQ } } },
        ],
      },
      take: limitPerGroup,
      orderBy: { scheduledAt: 'desc' },
      select: {
        id: true,
        scheduledAt: true,
        status: true,
        visitType: true,
        reason: true,
        patient: { select: { id: true, firstName: true, lastName: true, patientCode: true } },
        doctor: { select: { id: true, firstName: true, lastName: true } },
      },
    }),

    prisma.invoice.findMany({
      where: {
        OR: [
          { invoiceCode: { contains: rawQ } },
          { status: { contains: rawQ } },
          { patient: { firstName: { contains: firstTerm } } },
          { patient: { lastName: { contains: parts[parts.length - 1] ?? rawQ } } },
          { patient: { patientCode: { contains: rawQ } } },
        ],
      },
      take: limitPerGroup,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        invoiceCode: true,
        totalAmount: true,
        paidAmount: true,
        status: true,
        createdAt: true,
        patient: { select: { id: true, firstName: true, lastName: true, patientCode: true } },
      },
    }),

    prisma.prescription.findMany({
      where: {
        deletedAt: null,
        OR: [
          { status: { contains: rawQ } },
          { notes: { contains: rawQ } },
          { patient: { firstName: { contains: firstTerm } } },
          { patient: { lastName: { contains: parts[parts.length - 1] ?? rawQ } } },
          { doctor: { firstName: { contains: firstTerm } } },
          { doctor: { lastName: { contains: parts[parts.length - 1] ?? rawQ } } },
        ],
      },
      take: limitPerGroup,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        status: true,
        createdAt: true,
        notes: true,
        patient: { select: { id: true, firstName: true, lastName: true, patientCode: true } },
        doctor: { select: { firstName: true, lastName: true } },
        items: { take: 2, select: { medicineName: true } },
      },
    }),

    prisma.labOrder.findMany({
      where: {
        OR: [
          { orderCode: { contains: rawQ } },
          { status: { contains: rawQ } },
          { priority: { contains: rawQ } },
          { patient: { firstName: { contains: firstTerm } } },
          { patient: { lastName: { contains: parts[parts.length - 1] ?? rawQ } } },
          { items: { some: { labTest: { name: { contains: rawQ } } } } },
        ],
      },
      take: limitPerGroup,
      orderBy: { orderedAt: 'desc' },
      select: {
        id: true,
        orderCode: true,
        status: true,
        priority: true,
        orderedAt: true,
        patient: { select: { id: true, firstName: true, lastName: true, patientCode: true } },
        items: { take: 2, select: { labTest: { select: { name: true } } } },
      },
    }),

    prisma.medicine.findMany({
      where: {
        deletedAt: null,
        OR: [
          { code: { contains: rawQ } },
          { name: { contains: rawQ } },
          { genericName: { contains: rawQ } },
          { category: { contains: rawQ } },
        ],
      },
      take: limitPerGroup,
      orderBy: { name: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        genericName: true,
        category: true,
        strength: true,
        unitPrice: true,
        reorderLevel: true,
        batches: { select: { quantity: true } },
      },
    }),
  ]);

  const filteredPatients = patients
    .filter(
      (p) =>
        fullNameMatch(q, p.firstName, p.lastName) ||
        (p.patientCode ?? '').toLowerCase().includes(q) ||
        (p.phone ?? '').toLowerCase().includes(q) ||
        (p.bloodGroup ?? '').toLowerCase().includes(q) ||
        (p.city ?? '').toLowerCase().includes(q),
    )
    .slice(0, limitPerGroup);

  const filteredEmployees = employees
    .filter(
      (e) =>
        fullNameMatch(q, e.firstName, e.lastName) ||
        (e.employeeCode ?? '').toLowerCase().includes(q) ||
        (e.designation ?? '').toLowerCase().includes(q) ||
        (e.specialization ?? '').toLowerCase().includes(q) ||
        (e.department?.name ?? '').toLowerCase().includes(q),
    )
    .slice(0, limitPerGroup);

  return ok(res, {
    query: rawQ,
    patients: filteredPatients,
    doctors: filteredEmployees,
    appointments,
    invoices,
    prescriptions,
    labOrders,
    inventory: inventory.map((m) => ({
      id: m.id,
      code: m.code,
      name: m.name,
      genericName: m.genericName,
      category: m.category,
      strength: m.strength,
      unitPrice: m.unitPrice,
      reorderLevel: m.reorderLevel,
      totalQty: m.batches.reduce((sum, b) => sum + b.quantity, 0),
    })),
  });
});

// Generic filtered-table export endpoints for MasterTable (CSV/XLSX/PDF)
router.post('/export/excel', async (req, res) => {
  const filename = String(req.body?.filename ?? 'export').replace(/[^a-z0-9-_]/gi, '-').toLowerCase();
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  const safeRows: Record<string, unknown>[] = rows.slice(0, 5000).map((r: unknown) =>
    r && typeof r === 'object' ? (r as Record<string, unknown>) : { Value: String(r ?? '') },
  );
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(
    safeRows.length > 0 ? safeRows : [{ Message: 'No records matched current filters' }],
  );
  XLSX.utils.book_append_sheet(wb, ws, 'Data');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);
  res.send(buf);
});

router.post('/export/pdf', async (req, res) => {
  const title = String(req.body?.title ?? 'Evercare HMS Report').slice(0, 80);
  const filename = String(req.body?.filename ?? 'export').replace(/[^a-z0-9-_]/gi, '-').toLowerCase();
  const headers: string[] = Array.isArray(req.body?.headers) ? req.body.headers.map((h: unknown) => String(h)) : [];
  const rows: string[][] = Array.isArray(req.body?.rows)
    ? req.body.rows.slice(0, 500).map((r: unknown) => (Array.isArray(r) ? r.map((c) => String(c ?? '')) : []))
    : [];

  streamHospitalPdf(res, filename, title, (doc) => {
    const startX = 42;
    let y = 132;
    const usableW = doc.page.width - startX * 2;
    const colCount = Math.max(1, headers.length);
    const colW = usableW / colCount;

    doc.fontSize(8).font('Helvetica-Bold').fillColor('#232A3F');
    headers.forEach((h, i) => {
      doc.text(h.slice(0, 22), startX + i * colW, y, { width: colW - 4, lineBreak: false, ellipsis: true });
    });
    y += 14;
    doc.moveTo(startX, y).lineTo(startX + usableW, y).strokeColor('#CBD5E1').lineWidth(0.75).stroke();
    y += 6;

    doc.font('Helvetica').fontSize(7.5).fillColor('#334155');
    for (const row of rows) {
      if (y > doc.page.height - 56) {
        doc.addPage();
        y = 48;
      }
      row.forEach((cell, i) => {
        doc.text(String(cell ?? '—').slice(0, 32), startX + i * colW, y, {
          width: colW - 4,
          lineBreak: false,
          ellipsis: true,
        });
      });
      y += 13;
    }

    if (rows.length === 0) {
      doc.fontSize(9).fillColor('#64748B').text('No records matched the selected filters.', startX, y + 8);
    }
  });
});

export default router;
