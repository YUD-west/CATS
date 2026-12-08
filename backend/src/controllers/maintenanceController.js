import * as maintenanceService from '../services/maintenanceService.js';

export async function list(req, res) {
  const result = await maintenanceService.listMaintenanceRecords(req.validated.query);
  res.status(200).json(result);
}

export async function create(req, res) {
  const record = await maintenanceService.createMaintenanceRecord({
    adminId: req.user.id,
    data: req.validated.body,
    ipAddress: req.ip
  });
  res.status(201).json({ maintenanceRecord: record });
}

export async function update(req, res) {
  const record = await maintenanceService.updateMaintenanceRecord({
    adminId: req.user.id,
    maintenanceId: req.validated.params.id,
    data: req.validated.body,
    ipAddress: req.ip
  });
  res.status(200).json({ maintenanceRecord: record });
}
