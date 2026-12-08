import * as equipmentReportService from '../services/equipmentReportService.js';

export async function list(req, res) {
  const result = await equipmentReportService.listEquipmentReports({
    actor: req.user,
    filters: req.validated.query
  });
  res.status(200).json(result);
}

export async function create(req, res) {
  const report = await equipmentReportService.createEquipmentReport({
    actorId: req.user.id,
    data: req.validated.body,
    ipAddress: req.ip
  });
  res.status(201).json({ equipmentReport: report });
}

export async function update(req, res) {
  const report = await equipmentReportService.updateEquipmentReport({
    adminId: req.user.id,
    reportId: req.validated.params.id,
    data: req.validated.body,
    ipAddress: req.ip
  });
  res.status(200).json({ equipmentReport: report });
}
